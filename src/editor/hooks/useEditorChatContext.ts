/**
 * 文档级 AI / 剪贴板动作：把选区或整篇文档交给宿主写入对话上下文，或把 Markdown 原文送入剪贴板。
 * 复用约定：行号换算、引用生成、去重与条数上限都在宿主侧，本 hook 只负责请求与提示；复制走 shared 的 clipboard 封装。
 * 关键约束：请求前必须先 flush——防抖未结束时宿主快照还是旧的，行号与复制内容都会指向改动前的位置；
 * 只有宿主回的业务错误（HostRequestError）可以原样展示，内部异常（序列化失败、超时）给固定文案。
 */
import { useCallback } from 'react'
import type { EditorChatContextRequest, EditorChatContextResult } from '@shared/types/editor'
import { request } from '@shared/utils/bridge'
import { copyWithToast } from '@shared/utils/clipboard'
import { toHostErrorText } from '@shared/utils/errorText'
import { toastSuccess, toastError, toastWarning } from '@webview/components/Toast'

/** 失败兜底：宿主回的 reason 缺失或为空串时，提示条不能没有文字 */
const MESSAGE_ADD_CHAT_FAILED = '未能添加到 AI 对话'
/** 复制全文失败文案：宿主读取 TextDocument 或剪贴板写入失败都走这里 */
const MESSAGE_COPY_FAILED = '复制全文失败，请检查剪贴板权限'

export interface UseEditorChatContextResult {
    /** 加入对话：blockIndex 为选区起点块，endBlockIndex 缺省表示只引用单块 */
    addToChat: (quote: string, blockIndex: number, endBlockIndex?: number) => Promise<void>
    /** 整篇加入对话：不依赖选区，整篇上限与去重由宿主判断 */
    addDocumentToChat: () => Promise<void>
    /** 添加到 CodeBuddy 对话：宿主把当前文档作为上下文引用交给 CodeBuddy 扩展 */
    sendToCodeBuddy: () => Promise<void>
    /** 复制全文：从宿主取 Markdown 原文后写入剪贴板 */
    copyDocument: () => Promise<void>
}

export function useEditorChatContext(flush: () => Promise<boolean>): UseEditorChatContextResult {
    /**
     * 加入宅对话：块菜单只传当前块；选区工具条会带上终点块序号，把选中的多行整段纳入引用。
     * 这里只负责请求与提示——行号换算、引用生成、去重与条数上限都在宿主侧判断，避免两处各算一套。
     */
    const addToChat = useCallback(
        async (quote: string, blockIndex: number, endBlockIndex?: number): Promise<void> => {
            try {
                // 先把防抖窗口里的输入回写进 TextDocument：宿主要按最新快照的块偏移换算行号
                await flush()
                // 未给终点块时只引用单块：块菜单入口不传，选区入口按选中行给出的起止块传
                const payload: EditorChatContextRequest =
                    endBlockIndex === undefined ? { quote, blockIndex } : { quote, blockIndex, endBlockIndex }
                const result = await request<EditorChatContextResult>('editor/chat/context', payload)
                if (result.added) {
                    toastSuccess(result.label === undefined ? '已添加到 AI 对话' : `已添加到 AI 对话：${result.label}`)
                    return
                }
                // 宿主可能回空字符串：空文案的提示条等于没提示
                toastWarning(
                    result.reason !== undefined && result.reason.length > 0 ? result.reason : MESSAGE_ADD_CHAT_FAILED,
                )
            } catch (reason) {
                // 只有宿主回的业务错误可以原样展示，内部异常（序列化失败、超时）一律给固定文案
                toastError(toHostErrorText(reason, MESSAGE_ADD_CHAT_FAILED))
            }
        },
        [flush],
    )

    /** 整篇加入对话：先 flush 再发请求，宿主按整篇上限校验并给出可执行建议 */
    const addDocumentToChat = useCallback(async (): Promise<void> => {
        try {
            await flush()
            const result = await request<EditorChatContextResult>('editor/chat/document')
            if (result.added) {
                toastSuccess(result.label === undefined ? '已将整篇文档添加到 AI 对话' : `已添加到 AI 对话：${result.label}`)
                return
            }
            toastWarning(
                result.reason !== undefined && result.reason.length > 0 ? result.reason : MESSAGE_ADD_CHAT_FAILED,
            )
        } catch (reason) {
            toastError(toHostErrorText(reason, MESSAGE_ADD_CHAT_FAILED))
        }
    }, [flush])

    /** 添加到 CodeBuddy：先 flush 再交给宿主，宿主把文档作为上下文引用加入而非提交消息 */
    const sendToCodeBuddy = useCallback(async (): Promise<void> => {
        try {
            await flush()
            const { sent: isSent } = await request<{ sent: boolean }>('editor/sendToCodeBuddy')
            if (isSent) {
                toastSuccess('已将文档添加到 CodeBuddy 对话上下文')
                return
            }
            toastWarning('CodeBuddy 对话不可用，请确认已安装并登录 CodeBuddy 扩展')
        } catch (reason) {
            toastError(toHostErrorText(reason, '未能添加到 CodeBuddy 对话'))
        }
    }, [flush])

    /** 复制全文：正文以宿主 TextDocument 为准，flush 后再取，避免复制到防抖前的旧内容 */
    const copyDocument = useCallback(async (): Promise<void> => {
        try {
            await flush()
            const { text } = await request<{ text: string }>('editor/copyDocument')
            await copyWithToast(text, '已复制全文')
        } catch (reason) {
            toastError(toHostErrorText(reason, MESSAGE_COPY_FAILED))
        }
    }, [flush])

    return { addToChat, addDocumentToChat, sendToCodeBuddy, copyDocument }
}
