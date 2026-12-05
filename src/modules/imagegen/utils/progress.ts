/**
 * 出图进度转发：进度只用于界面提示，回调异常必须与出图主流程隔离。
 * 复用约定：服务层可先用 onBefore 更新在途快照，再统一走同一份异常隔离逻辑；
 * 关键约束：回调抛错只记录日志，不向上传播，避免把已成功的出图判为失败。
 */
import { logger } from '@modules/common/logger'
import type { ImageGenerateProgress } from '@shared/types/imageGenerate'

/** 安全转发进度：可选前置副作用与回调都在异常隔离范围内 */
export function notifyProgressSafely(
    emit: ((progress: ImageGenerateProgress) => void) | undefined,
    progress: ImageGenerateProgress,
    onBefore?: (progress: ImageGenerateProgress) => void,
): void {
    try {
        onBefore?.(progress)
        emit?.(progress)
    } catch {
        logger.warn('出图进度回调异常，已忽略')
    }
}
