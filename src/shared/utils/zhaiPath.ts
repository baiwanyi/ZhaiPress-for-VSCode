/**
 * 存储根资源引用：把文档里的 `@zhai/` 与 `@images/` 别名还原成可加载地址。
 * 复用约定：webview 侧（react-markdown）拼 asWebviewUri 基址，扩展宿主侧共用同一份前缀判定与路径清理；
 * 展示折算见 zhaiDisplayPath.ts，正文令牌解析见 zhaiToken.ts，三者各自只负责一个环节。
 * 关键约束：只识别 `@zhai/`（存储根相对）与 `@images/`（images 下相对）两种前缀，其余写法原样返回；
 * 前缀后的 `..`、空段、反斜杠与盘符一律拒绝，避免越出存储根读到任意文件；
 * 基址末尾斜杠可有可无，拼接结果只保留单个分隔符；`?query` / `#hash` 原样保留；
 * 资源引用恒用正斜杠，展示路径恒用反斜杠，两套写法只在各自的出口出现，不可互相喂入。
 */
import { STORAGE_BASE_META, STORAGE_ROOT_META } from '@shared/constants/storageMeta'

/** 存储根引用前缀：文档里写作 `@zhai/{存储根相对路径}` */
export const ZHAI_PATH_PREFIX = '@zhai/'
/** 图片引用前缀：`@images/{images 下相对路径}` 等价于 `@zhai/images/{相对路径}` */
export const IMAGES_PATH_PREFIX = '@images/'
/** 图片目录在存储根下的固定前缀 */
const IMAGES_DIR_PREFIX = 'images/'

export { STORAGE_BASE_META, STORAGE_ROOT_META }

/** 是否存储根引用：大小写敏感，避免把普通依赖路径误判成资源引用 */
export function isZhaiPath(value: string): boolean {
    return value.startsWith(ZHAI_PATH_PREFIX)
}

/** 是否图片别名引用 */
export function isImagesPath(value: string): boolean {
    return value.startsWith(IMAGES_PATH_PREFIX)
}

/** 取前缀后的路径段并逐段校验：空段、`.`、`..`、反斜杠与盘符一律拒绝 */
function parseRelativePath(value: string, prefix: string): string | null {
    const cut = value.search(/[?#]/u)
    const pathPart = cut === -1 ? value.slice(prefix.length) : value.slice(prefix.length, cut)
    const segments = pathPart.split('/')
    for (const segment of segments) {
        if (segment === '' || segment === '.' || segment === '..') {
            return null
        }
        if (segment.includes('\\') || segment.includes(':')) {
            return null
        }
    }
    return segments.join('/')
}

/**
 * 取前缀后的存储根相对路径（不含查询串与锚点）。
 * 非存储根引用、空路径与含越界段的路径都返回 null，由调用方保持原样。
 */
export function readZhaiRelativePath(value: string): string | null {
    if (!isZhaiPath(value)) {
        return null
    }
    return parseRelativePath(value, ZHAI_PATH_PREFIX)
}

/** 取图片别名后的存储根相对路径：补回 images/ 前缀，形态非法时返回 null */
export function readImagesRelativePath(value: string): string | null {
    if (!isImagesPath(value)) {
        return null
    }
    const relative = parseRelativePath(value, IMAGES_PATH_PREFIX)
    return relative === null ? null : `${IMAGES_DIR_PREFIX}${relative}`
}

/** 统一读取任一别名的存储根相对路径：images 下的引用走图片别名，其余走存储根别名 */
export function readStorageRelativePath(value: string): string | null {
    return isImagesPath(value) ? readImagesRelativePath(value) : readZhaiRelativePath(value)
}

/** 把存储根相对路径写成正文引用：images 下用 @images/，其余用 @zhai/ */
export function toStorageRefPath(relative: string): string {
    return relative.startsWith(IMAGES_DIR_PREFIX)
        ? `${IMAGES_PATH_PREFIX}${relative.slice(IMAGES_DIR_PREFIX.length)}`
        : `${ZHAI_PATH_PREFIX}${relative}`
}

/** 拼接基址与相对路径：基址末尾多写或少写斜杠都收敛成一个分隔符 */
export function joinStorageBase(base: string, relative: string): string {
    const head = base.replace(/\/+$/u, '')
    const tail = relative.replace(/^\/+/u, '')
    if (head === '') {
        return tail
    }
    if (tail === '') {
        return head
    }
    return `${head}/${tail}`
}

/**
 * 解析图片地址：命中 `@zhai/` 或 `@images/` 前缀时拼到基址，其余原样返回。
 * 基址为空（宿主未注入）时同样原样返回，避免产出一个只有相对段的坏链接。
 */
export function resolveZhaiSrc(src: string, base: string): string {
    if (base === '') {
        return src
    }
    const relative = readStorageRelativePath(src)
    if (relative === null) {
        return src
    }
    const cut = src.search(/[?#]/u)
    const suffix = cut === -1 ? '' : src.slice(cut)
    return `${joinStorageBase(base, relative)}${suffix}`
}
