/**
 * Webview 消息投递：统一 postMessage 的失败处理，避免异步拒绝无人接收。
 * 复用约定：多个 provider 共用同一封装，消息类型仍由各调用方按 HostToWebviewMessage 构造；
 * 关键约束：投递失败只记日志不影响主流程，日志前缀由调用方给出以便定位来源面板。
 */
import type { HostToWebviewMessage } from '@shared/types/messages'
import { logger } from './logger'
import type * as vscode from 'vscode'

/** 向 Webview 投递消息：失败时记入日志，不向调用方抛出 */
export function postWebviewMessage(webview: vscode.Webview, message: HostToWebviewMessage, label: string): void {
    webview.postMessage(message).then(
        () => undefined,
        (error: unknown) => {
            const reason = error instanceof Error ? error.message : String(error)
            logger.warn(`${label}投递失败：${reason}`)
        },
    )
}
