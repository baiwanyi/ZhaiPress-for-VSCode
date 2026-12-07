/**
 * 文档级动作按钮组：与标题导航同处 EditorSideTools 容器，提供「添加到 AI 对话」与「复制全文」两个整篇入口。
 * 复用约定：按钮样式取 @webview/components/Button 的 ghost + icon-sm，图标取 lucide-react，提示统一走 sonner；
 * 整篇加入对话与复制全文的请求、flush 与提示都在 useEditorChatContext，本组件只负责触发。
 * 关键约束：定位由外层容器统一接管，本组件只渲染按钮行；排在标题导航上方，不覆盖其展开面板；
 * 按钮常态淡化到 80% 透明度、悬停恢复 100%，过渡交给 CSS；只暴露文字 tooltip，不挤占正文宽度。
 */
import { Copy, MessageSquarePlus } from 'lucide-react'
import { Button } from '@webview/components/Button'
import type { JSX } from 'react'

/** 按钮常态淡化、悬停恢复：与标题导航细线的弱化观感一致 */
const ACTION_BUTTON_CLASS = 'opacity-60 transition-opacity hover:opacity-100'

export interface DocumentActionsProps {
    onAddDocumentToChat: () => void
    onCopyDocument: () => void
}

export function DocumentActions({ onAddDocumentToChat, onCopyDocument }: DocumentActionsProps): JSX.Element {
    return (
        <div className="flex items-center -mr-2">
            <Button
                variant="ghost"
                size="icon-xs"
                className={ACTION_BUTTON_CLASS}
                tooltip="添加到 AI 对话"
                aria-label="添加到 AI 对话"
                onClick={onAddDocumentToChat}
            >
                <MessageSquarePlus className="size-3.5" />
            </Button>
            <Button
                variant="ghost"
                size="icon-xs"
                className={ACTION_BUTTON_CLASS}
                tooltip="复制全文"
                aria-label="复制全文"
                onClick={onCopyDocument}
            >
                <Copy className="size-3.5" />
            </Button>
        </div>
    )
}
