/**
 * 在线图库服务：搜索、缩略图、插入、密钥与状态，是 stock/* 协议的唯一实现入口。
 * 复用约定：HTTP 走 ./client，照片元数据留 ./cache，浏览流列表缓存走 ./stockListCache，
 * 本地库读写走 ./stockLibraryService，密钥存取走 common/secrets（SecretStorage），
 * 路径拼接走 common/storagePath，正文写入与媒体库同一套口径。
 * 关键约束：前端只传 photoId，下载地址与保存目录一律在宿主解析；命中本地库时全程不发网络、不耗配额；
 * 浏览流与话题流以 {存储根}/cache/unsplash.json 为准，但只缓存实际加载过的页：首页进来只抓第 1 页，
 * 滚动续载时才抓下一页，两者共用同一套按页 8 小时过期与回源规则；
 * 同一列表同一页的并发请求合并为一次（定时器、刷新按钮与首屏不会各抓一遍）；
 * 插入可按上游原生档位（raw / full / regular / small）下载，未指定档位时用配置宽度取 raw 入口；
 * 复制与插入共用同一段落盘链，复制不依赖活动编辑器，落盘归属按 general 记账；
 * 目标解析前置——没有可用编辑器时直接返回四态，不做任何下载；
 * 写盘先落 .part 再 rename，失败清掉临时文件；同一时刻只允许一个下载插入任务。
 */
import * as vscode from 'vscode'
import { writeImageToClipboard } from '@modules/common/clipboardImage'
import { getZhaiConfig, resolveStorageRoot } from '@modules/common/config'
import { buildBlockInsertion, readBlockContext } from '@modules/common/markdownBlock'
import type { SecretsService } from '@modules/common/secrets'
import { buildStorageUri, isPathExisting } from '@modules/common/storagePath'
import { insertIntoRichDocument } from '@modules/editor/activeDocument'
import type { MediaScope } from '@shared/types/media'
import {
    isStockFileStem,
    isStockOrderBy,
    isStockOrientation,
    isStockPhotoSizeKey,
    isStockTopicId,
} from '@shared/types/stock'
import type {
    StockCopyResult,
    StockDownloadedResult,
    StockOrderBy,
    StockInsertResult,
    StockKeyClearResult,
    StockKeySaveResult,
    StockPhotoSizeKey,
    StockRemoveResult,
    StockSearchResult,
    StockStatusResult,
    StockThumbResult,
} from '@shared/types/stock'
import { readMethodPayload } from '@shared/utils/payload'
import { MAX_ACCESS_KEY_LENGTH, MIN_ACCESS_KEY_LENGTH } from './constants'
import { StockDownloadService } from './stockDownloadService'
import { toStockRefPath } from './stockNaming'
import { StockSearchService } from './stockSearchService'
import { resolveStockTarget } from './stockTargetService'
import type { StockPhotoCache } from './cache'
import type { StockClient } from './client'
import type { StockDatabase } from './db/connection'
import type { LibraryDownloadResult } from './stockDownloadService'
import type { StockLibraryService } from './stockLibraryService'
import type { StockInsertTarget } from './stockTargetService'

/** 关键词长度上限：超长查询对上游没有收益，按截断处理 */
const MAX_QUERY_LENGTH = 100
/** 页码上限：Unsplash 深翻页会返回 422，超过按边界处理 */
const MAX_PAGE = 100
/** 密钥尾号展示保留位数 */
const SECRET_HINT_TAIL = 4

/** 服务依赖：客户端、缓存、本地库与密钥分别注入，便于单测替换 */
export interface StockServiceDeps {
    client: StockClient
    cache: StockPhotoCache
    library: StockLibraryService
    secrets: SecretsService
    openDatabase: () => StockDatabase
}

/** 关键词：剔除控制字符、去首尾空白，超长截断 */
function readQuery(value: unknown): string {
    if (typeof value !== 'string') {
        return ''
    }
    // 逐码点过滤而不是写控制字符正则：正则里的控制字符既难读，也会被 lint 拦下
    const cleaned = [...value]
        .map((char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char))
        .join('')
    return cleaned.trim().slice(0, MAX_QUERY_LENGTH)
}

/** 页码：非法值按 1 处理，越界夹到上限 */
function readPage(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return 1
    }
    return Math.min(Math.max(Math.floor(value), 1), MAX_PAGE)
}

/** 话题 slug：非法值按「推荐」处理，不做二次清洗——形态校验已由 isStockTopicId 兜住 */
function readTopic(value: unknown): string | null {
    return isStockTopicId(value) ? value : null
}

/** 排序：非法值按「默认」处理——上游各自默认（/photos 为 latest，话题流为 position） */
function readOrderBy(value: unknown): StockOrderBy | null {
    return isStockOrderBy(value) ? value : null
}

/** 密钥掩码：只回尾 4 位，过短时整体打码 */
function maskSecret(secret: string): string {
    if (secret.length <= SECRET_HINT_TAIL * 2) {
        return '****'
    }
    return `****${secret.slice(-SECRET_HINT_TAIL)}`
}

/** 密钥格式：20–64 位字母数字串，空值与怪字符一律拒绝 */
function readAccessKey(payload: unknown): string {
    const value = readMethodPayload(payload, 'stock/key/save').accessKey
    if (typeof value !== 'string') {
        throw new Error('请填写 Unsplash Access Key')
    }
    const trimmed = value.trim()
    if (trimmed.length < MIN_ACCESS_KEY_LENGTH || trimmed.length > MAX_ACCESS_KEY_LENGTH) {
        throw new Error('Access Key 长度不正确，请从 Unsplash 应用后台复制完整密钥')
    }
    if (!/^[A-Za-z0-9_-]+$/u.test(trimmed)) {
        throw new Error('Access Key 含非法字符，请重新复制')
    }
    return trimmed
}

/** alt 文本清洗：去掉方括号与换行，避免破坏 Markdown 语法 */
function sanitizeAlt(value: string): string {
    return value.replace(/[[\]\r\n]+/gu, ' ').trim()
}

/** 拼装片段：描述 + 可选摄影者署名 */
function buildSnippet(alt: string, photographer: string | null, refPath: string): string {
    return `![${buildAltText(alt, photographer)}](${refPath})`
}

/** 图片替代文本：alt 为空时用「图片」，可选追加署名；富文本分支复用同一份文案 */
function buildAltText(alt: string, photographer: string | null): string {
    const credit = getZhaiConfig().stockAppendCredit && photographer !== null ? ` · ${photographer}` : ''
    return sanitizeAlt(`${alt.length === 0 ? '图片' : alt}${credit}`)
}

/** 从相对路径取扩展名：剪贴板按类型写入，取不到时按 jpg 处理 */
function readPathExtension(relPath: string): string {
    const index = relPath.lastIndexOf('.')
    return index < 0 ? 'jpg' : relPath.slice(index + 1).toLowerCase()
}

export class StockService {
    /** 进行中的下载插入：一次只允许一个，避免连点触发重复下载 */
    private activeInsert: string | null = null

    /** 按 photoId 合并在途下载：复制与插入同时命中同一张图时只下一遍、只写一次 .part */
    private readonly pendingDownloads = new Map<string, Promise<LibraryDownloadResult>>()

    /** 下载入库子服务：档位降档、.part 落盘与索引写入由它承担 */
    private readonly downloads: StockDownloadService
    /** 搜索编排子服务：关键词分页、浏览流按页缓存与缩略图本地化 */
    private readonly searchService: StockSearchService

    public constructor(private readonly deps: StockServiceDeps) {
        this.searchService = new StockSearchService({
            client: deps.client,
            cache: deps.cache,
            library: { find: (id: string): ReturnType<typeof deps.library.find> => deps.library.find(id) },
            readPerPage: (): number => getZhaiConfig().stockPerPage,
            resolveRoot: resolveStorageRoot,
        })
        this.downloads = new StockDownloadService({
            client: deps.client,
            cache: deps.cache,
            library: {
                find: (id: string): ReturnType<typeof deps.library.find> => deps.library.find(id),
                save: (record: Parameters<typeof deps.library.save>[0]): void => deps.library.save(record),
            },
            resolveRoot: resolveStorageRoot,
        })
    }

    /** 状态：密钥、配额、冷却、已下载总数与当前插入目标 */
    public async status(): Promise<StockStatusResult> {
        const secret = await this.deps.secrets.get('unsplashAccessKey')
        const snapshot = this.deps.client.getSnapshot()
        const outcome = resolveStockTarget()
        return {
            configured: secret !== undefined && secret.length > 0,
            secretHint: secret === undefined ? null : maskSecret(secret),
            remaining: snapshot.remaining,
            cooldownUntil: snapshot.cooldownUntil,
            downloadedCount: this.deps.library.count(),
            target: outcome.ok
                ? { scope: outcome.target.scope, dirPath: outcome.target.dirPath, label: outcome.target.label }
                : null,
        }
    }

    /**
     * 保存密钥：先落 SecretStorage，再用一次真实请求验证；验证失败回滚到原值。
     * 关键约束：不做格式之外的前置猜测——只有上游认可才算配置成功；
     * 回滚是为了不让一个无效密钥长期占位，否则用户下次进来会以为已配置好。
     */
    public async keySave(payload: unknown): Promise<StockKeySaveResult> {
        const accessKey = readAccessKey(payload)
        const previous = await this.deps.secrets.get('unsplashAccessKey')
        await this.deps.secrets.set('unsplashAccessKey', accessKey)
        try {
            await this.deps.client.search({ query: '', page: 1, orientation: null, topic: null, orderBy: null })
        } catch (error) {
            if (previous === undefined) {
                await this.deps.secrets.remove('unsplashAccessKey')
            } else {
                await this.deps.secrets.set('unsplashAccessKey', previous)
            }
            this.deps.client.reset()
            throw error
        }
        this.deps.client.reset()
        return { configured: true, secretHint: maskSecret(accessKey) }
    }

    /** 清除密钥：同时重置本地限流状态，避免残留冷却阻断下一次配置 */
    public async keyClear(): Promise<StockKeyClearResult> {
        await this.deps.secrets.remove('unsplashAccessKey')
        this.deps.client.reset()
        return { configured: false }
    }

    /**
     * 搜索入口：关键词走远端分页（不落盘），浏览流与话题流按页走 {存储根}/cache/unsplash.json 缓存。
     * @param toWebviewUri 把磁盘 Uri 转成 webview 可访问 URL 的转换器
     */
    public async search(payload: unknown, toWebviewUri: (uri: vscode.Uri) => string): Promise<StockSearchResult> {
        const body = readMethodPayload(payload, 'stock/search')
        // 话题与关键词互斥：话题端点不支持 query，方向筛选也不在其参数表里，一并让位
        const topic = readTopic(body.topic)
        const query = topic === null ? readQuery(body.query) : ''
        const page = readPage(body.page)
        const orientation = topic === null && isStockOrientation(body.orientation) ? body.orientation : null
        // 排序只对浏览流有意义，关键词搜索端点不接受 order_by（client 侧忽略）
        const orderBy = readOrderBy(body.orderBy)
        // 关键词组合无穷，不落盘：只有浏览流与话题流有资格吃缓存、省配额
        if (query.length > 0) {
            return this.searchService.searchRemote({ query, page, orientation, orderBy }, toWebviewUri)
        }
        // refresh 只由「更多 - 刷新」与 8 小时定时器置为 true；只对首页有意义，续载页照常按页缓存
        const isForced = body.refresh === true && page === 1
        return this.searchService.browsePage({ topic, orientation, orderBy }, page, isForced, toWebviewUri)
    }

    /** 补取单张缩略图：搜索结果里 thumbUrl 为 null 时由前端触发 */
    public async thumb(payload: unknown, toWebviewUri: (uri: vscode.Uri) => string): Promise<StockThumbResult> {
        const value = readMethodPayload(payload, 'stock/thumb').id
        if (!isStockFileStem(value)) {
            throw new Error('stock/thumb 缺少合法的图片标识')
        }
        return { thumbUrl: await this.searchService.thumb(value, toWebviewUri) }
    }

    /** 已下载列表：直接转发本地库服务，协议层保持薄 */
    public downloaded(payload: unknown, toWebviewUri: (uri: vscode.Uri) => string): Promise<StockDownloadedResult> {
        return this.deps.library.list(payload, toWebviewUri)
    }

    /** 删除已下载图片：先删文件再删记录，回执只带是否成功 */
    public async remove(payload: unknown): Promise<StockRemoveResult> {
        return this.deps.library.remove(payload)
    }

    /**
     * 插入到当前编辑器光标处。
     * 关键约束：目标解析在最前面——没有可用编辑器时不下载、不扣配额；
     * 命中本地库的记录沿用原路径（月份不随当前时间漂移），未命中才按当前时间新建目录；
     * 下载成功但写入失败时文件保留，回执带原因，用户重试不会再下一遍。
     */
    public async insert(payload: unknown, toWebviewUri: (uri: vscode.Uri) => string): Promise<StockInsertResult> {
        const body = readMethodPayload(payload, 'stock/insert')
        const photoId = body.id
        if (!isStockFileStem(photoId)) {
            throw new Error('stock/insert 缺少合法的图片标识')
        }
        // 尺寸档位可省略：省略时按配置宽度下载 raw 入口，等价于「默认尺寸」
        const size = isStockPhotoSizeKey(body.size) ? body.size : undefined
        const outcome = resolveStockTarget()
        if (!outcome.ok) {
            return { inserted: false, reason: outcome.reason }
        }
        if (this.activeInsert !== null) {
            throw new Error('正在处理上一张图片，请稍候')
        }
        this.activeInsert = photoId
        try {
            return await this.insertOnce(photoId, outcome.target, toWebviewUri, size)
        } finally {
            this.activeInsert = null
        }
    }

    /**
     * 复制图片到系统剪贴板：本地有文件直接复制，没有则按默认尺寸下载落盘后再复制。
     * 关键约束：复制不依赖活动编辑器，落盘归属按 general 记账；下载与写盘复用插入链路。
     */
    public async copy(payload: unknown): Promise<StockCopyResult> {
        const photoId = readMethodPayload(payload, 'stock/copy').id
        if (!isStockFileStem(photoId)) {
            throw new Error('stock/copy 缺少合法的图片标识')
        }
        const root = resolveStorageRoot()
        const local = this.deps.library.find(photoId)
        if (local !== null) {
            const localUri = buildStorageUri(root, local.path.split('/'))
            if (await isPathExisting(localUri)) {
                const outcome = await writeImageToClipboard(localUri.fsPath, local.ext)
                return outcome === 'copied' ? { copied: true } : { copied: false, reason: outcome }
            }
        }
        const target = resolveStockTarget()
        const scope: MediaScope = target.ok ? target.target.scope : 'general'
        const stored = await this.withDownloadTask(photoId, undefined, scope)
        if (!stored.ok) {
            return { copied: false, reason: 'failed' }
        }
        const fileUri = buildStorageUri(root, stored.relPath.split('/'))
        const outcome = await writeImageToClipboard(fileUri.fsPath, readPathExtension(stored.relPath))
        return outcome === 'copied' ? { copied: true } : { copied: false, reason: outcome }
    }

    /** 单次插入：本地复用优先，其次缓存与回源，最后按档位下载落盘并写入正文 */
    private async insertOnce(
        photoId: string,
        target: StockInsertTarget,
        toWebviewUri: (uri: vscode.Uri) => string,
        size: StockPhotoSizeKey | undefined,
    ): Promise<StockInsertResult> {
        const root = resolveStorageRoot()
        const local = this.deps.library.find(photoId)
        // 本地已有文件时不再回源：尺寸档位只决定下载内容，复用本地时一律用已落盘的那一份
        if (local !== null && (await isPathExisting(buildStorageUri(root, local.path.split('/'))))) {
            return this.writeIntoEditor(target, local.path, toWebviewUri, 'local', local.alt, local.photographer)
        }
        const stored = await this.withDownloadTask(photoId, size, target.scope)
        if (!stored.ok) {
            return { inserted: false, reason: 'write', path: stored.relPath }
        }
        return this.writeIntoEditor(
            target,
            stored.relPath,
            toWebviewUri,
            'remote',
            stored.photo.alt,
            stored.photo.photographer,
        )
    }

    /** 同一张图的并发下载共享同一 Promise：避免 .part 互踩与重复 CDN 流量 */
    private withDownloadTask(
        photoId: string,
        size: StockPhotoSizeKey | undefined,
        scope: MediaScope,
    ): Promise<LibraryDownloadResult> {
        const existing = this.pendingDownloads.get(photoId)
        if (existing !== undefined) {
            return existing
        }
        const task = this.downloads.downloadToLibrary(photoId, size, scope)
        this.pendingDownloads.set(photoId, task)
        const clear = (): void => {
            this.pendingDownloads.delete(photoId)
        }
        void task.then(clear, clear)
        return task
    }

    /** 写入正文：插入片段 → 聚焦选区 → 判定本次是否重复引用 */
    private async writeIntoEditor(
        target: StockInsertTarget,
        relPath: string,
        toWebviewUri: (uri: vscode.Uri) => string,
        source: 'local' | 'remote',
        alt: string,
        photographer: string | null,
    ): Promise<StockInsertResult> {
        const refPath = toStockRefPath(relPath)
        const url = toWebviewUri(buildStorageUri(resolveStorageRoot(), relPath.split('/')))
        const editor = target.editor
        // 富文本：插 image 节点，署名已拼进 alt，不需要另插文本片段
        if (editor === undefined) {
            const isInserted = insertIntoRichDocument(target.uri, {
                image: { src: refPath, alt: buildAltText(alt, photographer) },
                text: null,
            })
            if (!isInserted) {
                return { inserted: false, reason: 'no-editor', path: relPath, refPath, source }
            }
            return { inserted: true, path: relPath, refPath, url, source, duplicated: false }
        }
        const snippet = buildSnippet(alt, photographer, refPath)
        const document = editor.document
        const isDuplicated = document.getText().includes(refPath)
        const insertAt = editor.selection.active
        // 引用自成一段：光标夹在行中间时先断开当前行，前后各留一个空行
        const block = buildBlockInsertion(readBlockContext(document, insertAt), snippet)
        const didInsert = await editor.edit((builder) => {
            builder.insert(insertAt, block.text)
        })
        if (!didInsert) {
            return { inserted: false, reason: 'write', path: relPath, refPath, source }
        }
        const range = new vscode.Range(
            insertAt.translate(0, block.start),
            insertAt.translate(0, block.start + snippet.length),
        )
        await vscode.window.showTextDocument(document, { viewColumn: editor.viewColumn, selection: range })
        return { inserted: true, path: relPath, refPath, url, source, duplicated: isDuplicated }
    }
}
