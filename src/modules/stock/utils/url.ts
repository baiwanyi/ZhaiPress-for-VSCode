/**
 * 在线图库外链校验：上游响应与本地缓存共用同一套主机白名单和字符串收窄口径。
 * 复用约定：只放行 https、默认端口与精确匹配的地址，避免手改缓存或上游异常数据把请求引向内网；
 * 关键约束：摄影者主页允许 unsplash.com 的子域，图片与接口地址只接受精确主机。
 */

/** 图片 CDN 主机：缓存里的下载地址只允许指向这里 */
export const IMAGE_HOST = 'images.unsplash.com'
/** 接口主机：下载计数端点只允许指向这里 */
export const API_HOST = 'api.unsplash.com'
/** 署名页主机：摄影者主页只允许 unsplash.com 及其子域 */
export const SITE_HOST = 'unsplash.com'

/** 取字符串字段：类型不符返回空串 */
export function readString(source: Record<string, unknown>, key: string): string {
    const value = source[key]
    return typeof value === 'string' ? value : ''
}

/** 校验外链：只放行 https、默认端口且主机精确匹配的地址 */
export function readSafeUrl(value: unknown, host: string): string | null {
    if (typeof value !== 'string' || value.length === 0) {
        return null
    }
    try {
        const url = new URL(value)
        const isHostAllowed =
            host === SITE_HOST ? url.hostname === SITE_HOST || url.hostname.endsWith(`.${SITE_HOST}`) : url.hostname === host
        return url.protocol === 'https:' && url.port === '' && isHostAllowed ? value : null
    } catch {
        return null
    }
}
