/**
 * 在线图库搜索编排：关键词远端分页、浏览流与话题流的按页缓存、缩略图本地化。
 * 复用约定：客户端、内存缓存与本地库由外部注入；toStockItems 与 ensureThumb 一并归入本服务，避免拆半；
 * 关键约束：同一「列表键#页码」只回源一次；缓存写失败只记日志，本次结果照常返回。
 */
import { logger } from '@modules/common/logger'
import type {
    StockOrientation,
    StockOrderBy,
    StockPhoto,
    StockPhotoSize,
    StockSearchResult,
} from '@shared/types/stock'
import { pruneThumbs, readFreshThumb, writeThumb } from './cache'
import { StockApiError } from './client'
import {
    findCachedPage,
    findCachedPhoto,
    isStockPageUsable,
    mergeCachedPage,
    readStockListCache,
    toStockListKey,
    updateStockList,
} from './stockListCache'
import type { CachedStockPhoto, StockPhotoCache } from './cache'
import type { StockClient, StockSearchPage } from './client'
import type { StockCachedPage, StockListKeyInput } from './stockListCache'
import type * as vscode from 'vscode'

/** 服务依赖：客户端、缓存、本地库、每页条数读取与存储根 */
export interface StockSearchDeps {
    client: StockClient
    cache: StockPhotoCache
    library: { find: (photoId: string) => { missing: boolean } | null }
    readPerPage: () => number
    resolveRoot: () => vscode.Uri
}

/** 关键词搜索入参 */
export interface StockRemoteSearchInput {
    query: string
    page: number
    orientation: StockOrientation | null
    orderBy: StockOrderBy | null
}

/** 缩略图并发数：再高对首屏没有帮助，只会挤占带宽 */
const THUMB_CONCURRENCY = 4
/** 缩略图请求宽度 */
const THUMB_WIDTH = 400

/** 档位标称宽度：raw / full 保留原图宽度 */
const SIZE_WIDTHS: Readonly<Record<StockPhotoSize['key'], number>> = {
    raw: 0,
    full: 0,
    regular: 1080,
    small: 400,
}

/** 可用尺寸：只列上游真实给出的档，宽高按原图比例折算 */
function toSizes(photo: CachedStockPhoto): StockPhotoSize[] {
    const sizes: StockPhotoSize[] = []
    for (const key of ['raw', 'full', 'regular', 'small'] as const) {
        if (photo.urls[key] === null) {
            continue
        }
        const nominal = SIZE_WIDTHS[key]
        const width = nominal === 0 ? photo.width : Math.min(nominal, photo.width)
        const height = photo.width > 0 && photo.height > 0 && width > 0 ? Math.round((width * photo.height) / photo.width) : 0
        sizes.push({ key, label: key === 'raw' ? '原始' : key === 'full' ? '大图' : key === 'regular' ? '中图' : '小图', width, height })
    }
    return sizes
}

export class StockSearchService {
    /** 同一页的并发回源合并 */
    private readonly pendingPages = new Map<string, Promise<StockCachedPage>>()

    public constructor(private readonly deps: StockSearchDeps) {}

    /** 关键词搜索：结果只进内存缓存，不落盘 */
    public async searchRemote(
        input: StockRemoteSearchInput,
        toWebviewUri: (uri: vscode.Uri) => string,
    ): Promise<StockSearchResult> {
        const result = await this.deps.client.search({
            query: input.query,
            page: input.page,
            orientation: input.orientation,
            topic: null,
            orderBy: input.orderBy,
        })
        for (const photo of result.photos) {
            this.deps.cache.set(photo)
        }
        const items = await this.toStockItems(result.photos, toWebviewUri)
        void pruneThumbs(this.deps.resolveRoot())
        return {
            items,
            page: input.page,
            totalPages: result.totalPages,
            total: result.total,
            hasMore: input.page < result.totalPages && items.length > 0,
            remaining: this.deps.client.getSnapshot().remaining,
            fromCache: false,
            syncedAt: null,
        }
    }

    /** 浏览流与话题流的一页：缓存未过期就本地化，否则只回源这一页 */
    public async browsePage(
        input: StockListKeyInput,
        page: number,
        isForced: boolean,
        toWebviewUri: (uri: vscode.Uri) => string,
    ): Promise<StockSearchResult> {
        const root = this.deps.resolveRoot()
        const key = toStockListKey(input)
        if (!isForced) {
            const cachedFile = await readStockListCache(root)
            const cached = findCachedPage(cachedFile.lists[key], page)
            if (cached !== null && isStockPageUsable(cached, this.deps.readPerPage())) {
                return this.toPageResult(cached, true, toWebviewUri)
            }
        }
        try {
            const fetched = await this.fetchPage(root, key, input, page)
            return this.toPageResult(fetched, false, toWebviewUri)
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            logger.warn(`在线图库取页失败：${key} 第 ${String(page)} 页（${message}）`)
            throw new Error(`${message}（列表：${key} 第 ${String(page)} 页）`, { cause: error })
        }
    }

    /** 补取单张缩略图：搜索结果里 thumbUrl 为 null 时由前端触发 */
    public async thumb(photoId: string, toWebviewUri: (uri: vscode.Uri) => string): Promise<string | null> {
        const photo = await this.resolvePhoto(photoId)
        return this.ensureThumb(photo, toWebviewUri)
    }

    /** 取照片元数据：内存缓存 → 磁盘缓存 → 回源 */
    private async resolvePhoto(photoId: string): Promise<CachedStockPhoto> {
        const cached = this.deps.cache.get(photoId)
        if (cached !== null) {
            return cached
        }
        const stored = findCachedPhoto(await readStockListCache(this.deps.resolveRoot()), photoId)
        if (stored !== null) {
            this.deps.cache.set(stored)
            return stored
        }
        const photo = await this.deps.client.photo(photoId)
        this.deps.cache.set(photo)
        return photo
    }

    /** 元数据 → 协议条目：本地化缩略图并标记是否已下载 */
    private async toStockItems(
        photos: readonly CachedStockPhoto[],
        toWebviewUri: (uri: vscode.Uri) => string,
    ): Promise<StockPhoto[]> {
        const items: StockPhoto[] = []
        for (let index = 0; index < photos.length; index += THUMB_CONCURRENCY) {
            const batch = photos.slice(index, index + THUMB_CONCURRENCY)
            const mapped = await Promise.all(
                batch.map(async (photo): Promise<StockPhoto> => {
                    const row = this.deps.library.find(photo.id)
                    return {
                        id: photo.id,
                        thumbUrl: await this.ensureThumb(photo, toWebviewUri),
                        width: photo.width,
                        height: photo.height,
                        alt: photo.alt,
                        photographer: photo.photographer,
                        photographerUrl: photo.photographerUrl,
                        sizes: toSizes(photo),
                        downloaded: row !== null && !row.missing,
                    }
                }),
            )
            items.push(...mapped)
        }
        return items
    }

    /** 缩略图：命中缓存直接用，未命中下载并写盘；单张失败返回 null */
    private async ensureThumb(
        photo: CachedStockPhoto,
        toWebviewUri: (uri: vscode.Uri) => string,
    ): Promise<string | null> {
        const root = this.deps.resolveRoot()
        const fresh = await readFreshThumb(root, photo.id)
        if (fresh !== null) {
            return toWebviewUri(fresh)
        }
        if (photo.urls.small === null) {
            return null
        }
        try {
            const downloaded = await this.deps.client.download(photo.urls.small, THUMB_WIDTH)
            const written = await writeThumb(root, photo.id, downloaded.bytes)
            return toWebviewUri(written)
        } catch (error) {
            logger.warn(`缩略图获取失败：${photo.id}（${error instanceof Error ? error.message : String(error)}）`)
            return null
        }
    }

    /** 缓存页 → 协议回执 */
    private async toPageResult(
        page: StockCachedPage,
        isFromCache: boolean,
        toWebviewUri: (uri: vscode.Uri) => string,
    ): Promise<StockSearchResult> {
        return {
            items: await this.toStockItems(page.photos, toWebviewUri),
            page: page.page,
            totalPages: page.totalPages,
            total: page.total,
            hasMore: page.hasMore,
            remaining: this.deps.client.getSnapshot().remaining,
            fromCache: isFromCache,
            syncedAt: page.syncedAt,
        }
    }

    /** 取一页并落盘：同一「列表键 + 页码」只跑一次 */
    private async fetchPage(
        root: vscode.Uri,
        key: string,
        input: StockListKeyInput,
        page: number,
    ): Promise<StockCachedPage> {
        const pendingKey = `${key}#${String(page)}`
        const pending = this.pendingPages.get(pendingKey)
        if (pending !== undefined) {
            return pending
        }
        const task = this.fetchPageOnce(root, key, input, page).finally(() => {
            this.pendingPages.delete(pendingKey)
        })
        this.pendingPages.set(pendingKey, task)
        return task
    }

    /** 单页回源：抓一页、进内存缓存、并入磁盘缓存 */
    private async fetchPageOnce(
        root: vscode.Uri,
        key: string,
        input: StockListKeyInput,
        page: number,
    ): Promise<StockCachedPage> {
        const result = await this.requestPage(input, page, false)
        const cachedPage: StockCachedPage = {
            page,
            photos: result.photos,
            syncedAt: new Date().toISOString(),
            perPage: this.deps.readPerPage(),
            hasMore: page < result.totalPages && result.photos.length > 0,
            totalPages: result.totalPages,
            total: result.total,
        }
        for (const photo of result.photos) {
            this.deps.cache.set(photo)
        }
        try {
            await updateStockList(root, key, (current) => mergeCachedPage(current, input, cachedPage))
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            logger.warn(`在线图库列表缓存写入失败：${key} 第 ${String(page)} 页（${message}）`)
        }
        void pruneThumbs(root)
        return cachedPage
    }

    /** 单页请求：话题首页 404 时用 slug 作关键词降级 */
    private async requestPage(input: StockListKeyInput, page: number, isFallback: boolean): Promise<StockSearchPage> {
        try {
            return await this.searchOnce(input, page, isFallback)
        } catch (error) {
            const topic = input.topic
            const canFallback =
                !isFallback && topic !== null && error instanceof StockApiError && error.code === 'not-found'
            if (!canFallback) {
                throw error
            }
            logger.warn(`在线图库话题已不可用，改为关键词搜索：${topic}`)
            return this.searchOnce(input, page, true)
        }
    }

    /** 实际请求：常规走话题流或浏览流，降级时把 slug 拆成关键词 */
    private async searchOnce(input: StockListKeyInput, page: number, isFallback: boolean): Promise<StockSearchPage> {
        const topic = input.topic
        if (isFallback && topic !== null) {
            return this.deps.client.search({
                query: topic.replace(/-/gu, ' '),
                page,
                orientation: null,
                topic: null,
                orderBy: null,
            })
        }
        return this.deps.client.search({
            query: '',
            page,
            orientation: input.orientation,
            topic,
            orderBy: input.orderBy,
        })
    }
}
