/**
 * 编辑器右侧工具栏：把文档动作按钮组与标题导航固定为一个整体，统一挂在滚动区之外。
 * 复用约定：按钮组与标题导航各自的渲染与交互保持独立，本容器只负责定位与上下排列；
 * 文档动作在上、标题导航在下，两者都相对本容器，不再各自 absolute 定位。
 * 关键约束：定位基准是 .zhai-editor（position: relative）而不是滚动区，否则会随正文滚走；
 * 标题多时展开面板从导航顶部向左展开，不覆盖上方按钮；容器贴右上角且右对齐，不挤压正文。
 */
import { DocumentActions } from './DocumentActions'
import { HeadingNav } from './HeadingNav'
import type { HeadingItem } from '../hooks/useHeadingOutline'
import type { JSX } from 'react'

export interface EditorSideToolsProps {
    items: readonly HeadingItem[]
    onSelect: (item: HeadingItem) => void
    onAddDocumentToChat: () => void
    onSendToCodeBuddy: () => void
    onCopyDocument: () => void
}

export function EditorSideTools({
    items,
    onSelect,
    onAddDocumentToChat,
    onSendToCodeBuddy,
    onCopyDocument,
}: EditorSideToolsProps): JSX.Element {
    return (
        <div className="absolute right-4 top-4 z-10 flex flex-col items-end gap-2">
            <DocumentActions
                onAddDocumentToChat={onAddDocumentToChat}
                onSendToCodeBuddy={onSendToCodeBuddy}
                onCopyDocument={onCopyDocument}
            />
            <HeadingNav items={items} onSelect={onSelect} />
        </div>
    )
}
