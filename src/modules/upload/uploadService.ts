/**
 * 上传服务：选择文件、接收字节流、列举已上传文件与打开上传目录，是上传页唯一的宿主入口。
 * 复用约定：入参收窄与体积校验在 uploadPayload，命名与目录在 media/mediaNaming，读写与列举在 uploadStorage；
 * 回执与列举同构，图片按会话签发 webview URL 供缩略图渲染，非图片文件 url 为 null。
 * 关键约束：上传只落 {root}/images/uploads/{YYYYMM}/，不写媒体库索引，与 images 下的媒体条目互不影响；
 * 单条失败只跳过该条并回报原因，整批超量直接拒绝，避免半批写盘后才发现超限；
 * 前端只提交字节与展示用文件名，任何路径都由宿主自行拼装。
 */
import * as vscode from 'vscode'
import { resolveStorageRoot } from '@modules/common/config'
import { resolveMarkdownEditor } from '@modules/common/insertTarget'
import { logger } from '@modules/common/logger'
import { buildBlockInsertion, readBlockContext } from '@modules/common/markdownBlock'
import { buildStorageUri, deleteResource, isPathExisting } from '@modules/common/storagePath'
import { getActiveDocument, insertIntoRichDocument } from '@modules/editor/activeDocument'
import { isUploadPath, UPLOAD_DIR } from '@shared/types/upload'
import type {
    UploadFileItem,
    UploadInsertResult,
    UploadListResult,
    UploadRemoveResult,
    UploadResult,
    UploadRevealResult,
} from '@shared/types/upload'
import { isImageExtension } from '@shared/utils/imageExtension'
import { readMethodPayload } from '@shared/utils/payload'
import { toStorageRefPath } from '@shared/utils/zhaiPath'
import { MAX_UPLOAD_COUNT, MAX_UPLOAD_TOTAL_BYTES } from './uploadPayload'
import { listUploadFiles, saveUploadFile } from './uploadStorage'
import { collectBase64Candidates, collectUriCandidates } from './utils/uploadBatch'
import type { UploadCandidate } from './uploadPayload'
import type { StoredUploadFile } from './uploadStorage'

/** 插入请求：路径校验与文案构造的结果，供富文本与 Markdown 两条分支共用 */
interface UploadInsertRequest {
    refPath: string
    label: string
    snippet: string
    isImage: boolean
}

/** 把落盘结果转成协议条目：图片带 URL，非图片为 null */
function toUploadItem(
    root: vscode.Uri,
    file: StoredUploadFile,
    toWebviewUri: (uri: vscode.Uri) => string,
): UploadFileItem {
    return {
        path: file.path,
        name: file.name,
        ext: file.ext,
        byteSize: file.byteSize,
        month: file.month,
        createdAt: file.createdAt,
        url: isImageExtension(file.ext) ? toWebviewUri(buildStorageUri(root, file.path.split('/'))) : null,
    }
}

/** 服务依赖：存储根由外部注入，便于单测传入临时目录 */
export interface UploadServiceDeps {
    resolveRoot: () => vscode.Uri
}

export class UploadService {
    public constructor(private readonly deps: UploadServiceDeps = { resolveRoot: resolveStorageRoot }) {}

    /** 上传本地文件：宿主弹选择器，前端不传任何路径 */
    public async pickUpload(toWebviewUri: (uri: vscode.Uri) => string): Promise<UploadResult> {
        const root = this.deps.resolveRoot()
        const picked = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: true,
            openLabel: '上传',
            defaultUri: root,
        })
        if (picked === undefined || picked.length === 0) {
            return { uploaded: [], skipped: [] }
        }
        const { candidates, skipped } = await collectUriCandidates(picked, MAX_UPLOAD_COUNT, MAX_UPLOAD_TOTAL_BYTES)
        return this.commit(candidates, skipped, toWebviewUri)
    }

    /**
     * 上传字节流（拖拽与粘贴）：逐条解析后交给统一落盘流程。
     * 关键约束：单条非法只跳过该条并回报原因；整批超量直接拒绝，避免半批写盘后才发现超限。
     */
    public async uploadBytes(payload: unknown, toWebviewUri: (uri: vscode.Uri) => string): Promise<UploadResult> {
        const raw = readMethodPayload(payload, 'upload/bytes').items
        const list = Array.isArray(raw) ? raw : []
        if (list.length === 0) {
            throw new Error('缺少待上传的文件')
        }
        const { candidates, skipped } = collectBase64Candidates(list, MAX_UPLOAD_COUNT, MAX_UPLOAD_TOTAL_BYTES)
        return this.commit(candidates, skipped, toWebviewUri)
    }

    /** 列举已上传文件：目录缺失返回空清单，页面据此展示空态 */
    public async list(toWebviewUri: (uri: vscode.Uri) => string): Promise<UploadListResult> {
        const root = this.deps.resolveRoot()
        const files = await listUploadFiles(root)
        return { items: files.map((file) => toUploadItem(root, file, toWebviewUri)) }
    }

    /**
     * 插入到当前 Markdown 光标处：图片写图片语法，其余写链接语法，引用一律走 @images/ 存储根口径。
     * 关键约束：只接受 images/uploads/{YYYYMM}/ 下的单层文件；文件已不在磁盘时抛错，由前端提示刷新；
     * 重复引用只提示不阻止，与媒体插入口径一致；无可用编辑器时不做任何写入。
     */
    public async insert(payload: unknown): Promise<UploadInsertResult> {
        const request = await this.parseInsertRequest(payload)
        const editor = resolveMarkdownEditor()
        if (editor === undefined) {
            return this.insertIntoRich(request)
        }
        if (editor.document.uri.scheme !== 'file') {
            return { inserted: false, reason: 'unsaved' }
        }
        if (editor.document.languageId !== 'markdown') {
            return { inserted: false, reason: 'not-markdown' }
        }
        return this.insertIntoMarkdown(editor, request)
    }

    /** 解析插入目标：路径校验、存在性检查与引用文案构造在此一次完成 */
    private async parseInsertRequest(payload: unknown): Promise<UploadInsertRequest> {
        const target = readMethodPayload(payload, 'upload/insert').path
        if (!isUploadPath(target)) {
            throw new Error('upload/insert 缺少合法的文件路径')
        }
        const uri = buildStorageUri(this.deps.resolveRoot(), target.split('/'))
        if (!(await isPathExisting(uri))) {
            throw new Error('文件已不存在，请刷新列表')
        }
        const fileName = target.split('/').pop() ?? target
        const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase() : ''
        const label = fileName.replace(/[[\]\r\n]+/gu, ' ').trim()
        const refPath = toStorageRefPath(target)
        const isImage = isImageExtension(ext)
        const snippet = isImage ? `![${label}](${refPath})` : `[${label}](${refPath})`
        return { refPath, label, snippet, isImage }
    }

    /** 富文本 tab 没有 TextEditor：图片插节点，其余插纯文本链接，不塞 Markdown 字面量 */
    private insertIntoRich(request: UploadInsertRequest): UploadInsertResult {
        const active = getActiveDocument()
        if (active === null) {
            return { inserted: false, reason: 'no-editor' }
        }
        const isInserted = insertIntoRichDocument(active.uri, {
            image: request.isImage ? { src: request.refPath, alt: request.label } : null,
            text: request.isImage ? null : request.snippet,
        })
        return isInserted ? { inserted: true, refPath: request.refPath } : { inserted: false, reason: 'no-editor' }
    }

    /** Markdown 分支：引用自成一段，插入后把选区落在刚插入的片段上 */
    private async insertIntoMarkdown(
        editor: vscode.TextEditor,
        request: UploadInsertRequest,
    ): Promise<UploadInsertResult> {
        const document = editor.document
        const isDuplicated = document.getText().includes(request.refPath)
        const insertAt = editor.selection.active
        const block = buildBlockInsertion(readBlockContext(document, insertAt), request.snippet)
        const didInsert = await editor.edit((builder) => {
            builder.insert(insertAt, block.text)
        })
        if (!didInsert) {
            return { inserted: false, reason: 'failed', refPath: request.refPath }
        }
        const range = new vscode.Range(
            insertAt.translate(0, block.start),
            insertAt.translate(0, block.start + request.snippet.length),
        )
        await vscode.window.showTextDocument(document, { viewColumn: editor.viewColumn, selection: range })
        return { inserted: true, refPath: request.refPath, duplicated: isDuplicated }
    }

    /**
     * 删除一个已上传文件：路径必须是 images/uploads/{YYYYMM}/ 下的单层文件，越界一律拒绝。
     * 关键约束：文件移入回收站（不可用时降级永久删除），删不掉时抛错由前端提示重试。
     */
    public async remove(payload: unknown): Promise<UploadRemoveResult> {
        const target = readMethodPayload(payload, 'upload/remove').path
        if (!isUploadPath(target)) {
            throw new Error('upload/remove 缺少合法的文件路径')
        }
        const uri = buildStorageUri(this.deps.resolveRoot(), target.split('/'))
        if (!(await isPathExisting(uri))) {
            return { removed: false }
        }
        await deleteResource(uri, false)
        logger.info(`上传文件已删除：${target}`)
        return { removed: true }
    }

    /** 打开上传目录：目录不存在时先建出来，命令不可用只回报 false */
    public async reveal(): Promise<UploadRevealResult> {
        const dir = buildStorageUri(this.deps.resolveRoot(), [UPLOAD_DIR])
        try {
            await vscode.workspace.fs.createDirectory(dir)
            await vscode.commands.executeCommand('revealFileInOS', dir)
            return { opened: true }
        } catch (error) {
            logger.warn(`打开上传目录失败：${dir.fsPath}（${error instanceof Error ? error.message : String(error)}）`)
            return { opened: false }
        }
    }

    /**
     * 上传编排：逐条落盘，单条失败只记回执。
     * 关键约束：不写任何索引——uploads 与媒体库无关，磁盘即清单。
     */
    private async commit(
        candidates: readonly UploadCandidate[],
        skipped: readonly { name: string; reason: string }[],
        toWebviewUri: (uri: vscode.Uri) => string,
    ): Promise<UploadResult> {
        const root = this.deps.resolveRoot()
        const uploaded: UploadFileItem[] = []
        const failures = [...skipped]
        for (const candidate of candidates) {
            try {
                const file = await saveUploadFile(root, candidate)
                uploaded.push(toUploadItem(root, file, toWebviewUri))
            } catch (error) {
                failures.push({
                    name: candidate.name,
                    reason: error instanceof Error ? error.message : '上传失败',
                })
                logger.error(`文件上传失败：${candidate.name}`, error)
            }
        }
        if (uploaded.length > 0) {
            logger.info(`文件上传完成：${String(uploaded.length)} 个`)
        }
        return { uploaded, skipped: failures }
    }
}
