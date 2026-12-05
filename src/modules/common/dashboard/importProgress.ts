/**
 * 导入进度消息构造：把导入服务的结果与异常归一为 Webview 协议中的进度载荷。
 * 复用约定：成功与失败两条路径共用同一载荷形状，终态原因码优先取导入错误的业务码；
 * 关键约束：未知异常统一标记为 internal，避免把内部错误对象直接下发前端。
 */
import { ImportError } from '@modules/press/importService'
import type { ImportOutcome } from '@modules/press/importService'
import type { PressImportProgress } from '@shared/types/press'

/** 把导入服务的终态结果转成进度消息：可选原因码仅在存在时写入 */
export function toImportProgress(jobId: string, outcome: ImportOutcome): PressImportProgress {
    return {
        jobId,
        status: outcome.status,
        done: outcome.done,
        total: outcome.total,
        writtenChars: outcome.writtenChars,
        failedChapters: outcome.failedChapters,
        dirPath: outcome.dirPath,
        ...(outcome.code === undefined ? {} : { code: outcome.code }),
        message: outcome.message,
    }
}

/** 把导入任务的异常转成失败进度：业务错误保留原因码，其余一律归为 internal */
export function toImportFailureProgress(jobId: string, error: unknown): PressImportProgress {
    const message = error instanceof Error ? error.message : String(error)
    return {
        jobId,
        status: 'failed',
        done: 0,
        total: 0,
        writtenChars: 0,
        failedChapters: 0,
        dirPath: '',
        code: error instanceof ImportError ? error.code : 'internal',
        message,
    }
}
