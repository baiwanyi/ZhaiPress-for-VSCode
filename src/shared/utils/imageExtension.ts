/**
 * 图片扩展名白名单：上传预览判定与魔数嗅探共用同一份口径，避免新增格式时两处漂移。
 * 复用约定：均为小写、不带点；非白名单扩展名一律按非图片处理。
 */

/** 可预览的图片扩展名 */
export const IMAGE_EXTENSIONS: readonly string[] = ['png', 'jpg', 'webp', 'gif']

/** 扩展名是否为可预览图片 */
export function isImageExtension(ext: unknown): boolean {
    return typeof ext === 'string' && IMAGE_EXTENSIONS.includes(ext.toLowerCase())
}
