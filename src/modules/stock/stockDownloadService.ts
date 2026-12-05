/**
 * 在线图库下载入库：按档位回源、体积降档、.part 落盘与写入索引，供插入与复制共用。
 * 复用约定：存储根由外部注入，索引写入委托 StockLibraryService.save，避免服务层直连仓储；
 * 关键约束：写盘失败回传路径由调用方提示，不抛错；下载计数失败不影响已落盘的图。
 */
import * as vscode from 'vscode'
import { getZhaiConfig } from '@modules/common/config'
import { logger } from '@modules/common/logger'
import { buildStorageUri, isPathExisting } from '@modules/common/storagePath'
import type { MediaScope } from '@shared/types/media'
import type { StockPhotoSizeKey } from '@shared/types/stock'
import { FALLBACK_IMAGE_WIDTH } from './constants'
import { findCachedPhoto, readStockListCache } from './stockListCache'
import { buildStockTarget } from './stockNaming'
import type { CachedStockPhoto, StockPhotoCache } from './cache'
import type { StockClient } from './client'
import type { insertStockPhoto } from './repository'

/** 下载结果：ok 为 false 时 relPath 仍给出，便于前端提示具体路径 */
export type LibraryDownloadResult =
    | { ok: true; relPath: string; photo: CachedStockPhoto }
    | { ok: false; relPath: string }

/** 下载档位结果 */
interface DownloadedBytes {
    bytes: Uint8Array
    extension: string
    byteSize: number
}

/** 服务依赖：客户端、内存缓存、本地库与存储根读取器 */
export interface StockDownloadDeps {
    client: StockClient
    cache: StockPhotoCache
    library: {
        find: (photoId: string) => { path: string } | null
        save: (record: Parameters<typeof insertStockPhoto>[1]) => void
    }
    resolveRoot: () => vscode.Uri
}

/** 档位从大到小：超体积时沿此顺序降级 */
const SIZE_ORDER: readonly StockPhotoSizeKey[] = ['raw', 'full', 'regular', 'small']

/** 默认下载入口：raw → full → regular */
function defaultDownloadUrl(photo: CachedStockPhoto): string {
    return photo.urls.raw ?? photo.urls.full ?? photo.urls.regular ?? ''
}

export class StockDownloadService {
    public constructor(private readonly deps: StockDownloadDeps) {}

    /** 下载并落盘一张图：库内已有记录时沿用原路径 */
    public async downloadToLibrary(
        photoId: string,
        size: StockPhotoSizeKey | undefined,
        scope: MediaScope,
    ): Promise<LibraryDownloadResult> {
        const root = this.deps.resolveRoot()
        const local = this.deps.library.find(photoId)
        const photo = await this.resolvePhoto(photoId)
        const downloaded = await this.downloadForSize(photo, size)
        const relPath = local === null ? buildStockTarget(root, photoId, downloaded.extension).relPath : local.path
        const targetUri = buildStorageUri(root, relPath.split('/'))
        if (!(await isPathExisting(targetUri))) {
            const isWritten = await this.writeDownloadedFile(root, targetUri, relPath, photoId, downloaded.bytes)
            if (!isWritten) {
                return { ok: false, relPath }
            }
        }
        this.deps.library.save({
            photoId,
            path: relPath,
            ext: downloaded.extension,
            byteSize: downloaded.byteSize,
            width: photo.width,
            height: photo.height,
            alt: photo.alt,
            photographer: photo.photographer,
            photographerUrl: photo.photographerUrl,
            downloadLocation: photo.downloadLocation,
            scope,
            downloadedAt: new Date().toISOString(),
        })
        if (photo.downloadLocation !== null) {
            void this.deps.client.trackDownload(photo.downloadLocation)
        }
        return { ok: true, relPath, photo }
    }

    /** 先落 .part 再 rename：写盘失败记日志并返回 false */
    private async writeDownloadedFile(
        root: vscode.Uri,
        targetUri: vscode.Uri,
        relPath: string,
        photoId: string,
        bytes: Uint8Array,
    ): Promise<boolean> {
        const parent = relPath.split('/').slice(0, -1)
        try {
            await vscode.workspace.fs.createDirectory(buildStorageUri(root, parent))
            const tempUri = buildStorageUri(root, [...parent, `${photoId}.part`])
            await vscode.workspace.fs.writeFile(tempUri, bytes)
            await vscode.workspace.fs.rename(tempUri, targetUri, { overwrite: false })
            return true
        } catch (error) {
            logger.error(`在线图库写盘失败：${relPath}`, error)
            return false
        }
    }

    /** 按档位下载：给了档位走原生地址，超限时沿更小档位降级 */
    private async downloadForSize(photo: CachedStockPhoto, size: StockPhotoSizeKey | undefined): Promise<DownloadedBytes> {
        if (size === undefined) {
            return this.downloadWithFallback(photo)
        }
        const maxBytes = getZhaiConfig().stockMaxBytes * 1024 * 1024
        for (const key of SIZE_ORDER.slice(SIZE_ORDER.indexOf(size))) {
            const url = photo.urls[key]
            if (url === null) {
                continue
            }
            const result = await this.deps.client.download(url, null)
            if (result.byteSize <= maxBytes) {
                return result
            }
            logger.warn(`所选尺寸超过体积上限，降档重试：${photo.id}（${key} / ${String(result.byteSize)} 字节）`)
        }
        return this.downloadWithFallback(photo)
    }

    /** 取照片元数据：内存缓存 → 磁盘缓存 → 回源 */
    public async resolvePhoto(photoId: string): Promise<CachedStockPhoto> {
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

    /** 默认宽度下载：超限降档一次，仍超限则拒绝 */
    private async downloadWithFallback(photo: CachedStockPhoto): Promise<DownloadedBytes> {
        const config = getZhaiConfig()
        const maxBytes = config.stockMaxBytes * 1024 * 1024
        const first = await this.deps.client.download(defaultDownloadUrl(photo), config.stockImageWidth)
        if (first.byteSize <= maxBytes) {
            return first
        }
        logger.warn(`图片超过体积上限，降档重试：${photo.id}（${String(first.byteSize)} 字节）`)
        const fallback = await this.deps.client.download(defaultDownloadUrl(photo), FALLBACK_IMAGE_WIDTH)
        if (fallback.byteSize > maxBytes) {
            throw new Error(`图片超过 ${String(config.stockMaxBytes)}MB 上限，未下载`)
        }
        return fallback
    }
}
