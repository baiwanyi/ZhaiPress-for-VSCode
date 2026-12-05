/**
 * 微博文档服务：在存储根 weibo/ 目录下列举、创建并打开 Markdown 文档。
 * 复用 common/config 的存储根解析、common/storagePath 的路径构造与片段校验、
 * markdown/format/note 的文件名合法化、editor/openDocument 的统一打开入口。
 * 关键约束：仅接受 weibo/ 下的单段 md，路径先经片段校验再拼装 Uri，避免越出存储根；
 * 新建标题按「未命名微博 N」顺延，同名不覆盖；正文完整随列表下发，由前端本地过滤。
 */
import * as vscode from 'vscode'
import { resolveStorageRoot } from '@modules/common/config'
import { logger } from '@modules/common/logger'
import { buildStorageUri, isPathExisting, toSafeSegments } from '@modules/common/storagePath'
import { openStorageDocument } from '@modules/editor/openDocument'
import { toNoteFileName } from '@shared/markdown/format/note'
import type { CreatedWeiboDoc, ListWeiboDocsResult, WeiboDocItem } from '@shared/types/weiboDoc'

/** 微博文档在存储根下的一级目录名 */
const WEIBO_DIR = 'weibo'

/** 新建文档的默认标题前缀 */
const DEFAULT_TITLE = '未命名微博'

/** 连续重名时的最大顺延次数 */
const MAX_CREATE_ATTEMPTS = 200

/** 把相对路径收窄为 weibo/ 下的单段 md 文档 Uri */
function toWeiboDocUri(relativePath: string): vscode.Uri {
    const segments = toSafeSegments(relativePath, '微博文档')
    const [directory, fileName] = segments
    if (segments.length !== 2 || directory !== WEIBO_DIR || fileName === undefined || !fileName.endsWith('.md')) {
        throw new Error(`微博文档路径非法：${relativePath}`)
    }
    return buildStorageUri(resolveStorageRoot(), segments)
}

/** 列举 weibo/ 下的全部 md 文档：正文一次读全，按修改时间倒序 */
export async function listWeiboDocs(): Promise<ListWeiboDocsResult> {
    const root = resolveStorageRoot()
    const directory = buildStorageUri(root, [WEIBO_DIR])
    if (!(await isPathExisting(directory))) {
        return { items: [] }
    }
    const entries = await vscode.workspace.fs.readDirectory(directory)
    const decoder = new TextDecoder()
    const items: WeiboDocItem[] = []
    for (const [name, fileType] of entries) {
        if ((fileType & vscode.FileType.File) === 0 || !name.endsWith('.md')) {
            continue
        }
        const uri = buildStorageUri(root, [WEIBO_DIR, name])
        const [content, stat] = await Promise.all([
            vscode.workspace.fs.readFile(uri),
            vscode.workspace.fs.stat(uri),
        ])
        items.push({
            path: `${WEIBO_DIR}/${name}`,
            title: name.slice(0, -3),
            markdown: decoder.decode(content),
            mtime: stat.mtime,
        })
    }
    return { items: items.sort((left, right) => right.mtime - left.mtime) }
}

/** 新建空文档并打开：标题从 1 起顺延，落盘后交给统一入口在编辑器展示 */
export async function createWeiboDoc(): Promise<CreatedWeiboDoc> {
    const root = resolveStorageRoot()
    const directory = buildStorageUri(root, [WEIBO_DIR])
    for (let index = 1; index <= MAX_CREATE_ATTEMPTS; index += 1) {
        const title = `${DEFAULT_TITLE} ${String(index)}`
        const fileName = toNoteFileName(title)
        const target = buildStorageUri(root, [WEIBO_DIR, fileName])
        if (await isPathExisting(target)) {
            continue
        }
        await vscode.workspace.fs.createDirectory(directory)
        await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(`# ${title}\n`))
        await openStorageDocument(target)
        logger.info(`已创建微博文档：${WEIBO_DIR}/${fileName}`)
        return { path: `${WEIBO_DIR}/${fileName}`, title }
    }
    throw new Error(`创建微博文档失败：连续 ${String(MAX_CREATE_ATTEMPTS)} 个序号均已存在`)
}

/** 打开已有微博文档：路径校验通过后交给统一打开入口 */
export async function openWeiboDoc(relativePath: string): Promise<void> {
    await openStorageDocument(toWeiboDocUri(relativePath))
}
