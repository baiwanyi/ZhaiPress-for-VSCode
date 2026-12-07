/**
 * 文档级动作菜单：与标题导航同处 EditorSideTools 容器，提供整篇文档的三个入口。
 * 复用约定：菜单壳用 @components/ui/dropdown-menu，按钮与菜单项图标取 lucide-react，提示统一走 sonner；
 * 整篇加入 AI 对话、发送到 CodeBuddy 与复制全文的请求、flush 与提示都在 useEditorChatContext。
 * 关键约束：定位由外层容器统一接管，本组件只渲染触发器；触发器常态淡化、悬停恢复；
 * modal={false}——本菜单挂在编辑器浮层区域，模态会让正文与其它浮层一起失去点击响应。
 */
import { Bot, Copy, Ellipsis, MessageSquarePlus } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Button } from '@webview/components/Button'
import type { JSX } from 'react'

/** 按钮常态淡化、悬停恢复：与标题导航细线的弱化观感一致 */
const ACTION_BUTTON_CLASS = 'opacity-60 transition-opacity hover:opacity-100'

export interface DocumentActionsProps {
    onAddDocumentToChat: () => void
    onSendToCodeBuddy: () => void
    onCopyDocument: () => void
}

export function DocumentActions({
    onAddDocumentToChat,
    onSendToCodeBuddy,
    onCopyDocument,
}: DocumentActionsProps): JSX.Element {
    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className={ACTION_BUTTON_CLASS}
                    tooltip="文档操作"
                    aria-label="文档操作"
                >
                    <Ellipsis className="size-3.5" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end" className="w-48">
                <DropdownMenuItem onSelect={onAddDocumentToChat}>
                    <MessageSquarePlus />
                    添加到 AI 对话
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onSendToCodeBuddy}>
                    <Bot />
                    添加到 CodeBuddy 对话
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onCopyDocument}>
                    <Copy />
                    复制全文
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
