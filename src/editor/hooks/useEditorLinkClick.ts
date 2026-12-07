/**
 * 正文链接点击：本地 Markdown 相对路径单击直达，http(s)/mailto 仍按 Ctrl/Cmd + 点击打开。
 * 复用约定：http(s)/mailto 走 editor/openLink，工作区内 Markdown 相对路径走 editor/openLocalMarkdown；
 * 两类地址都只经 bridge 上送，宿主再做协议白名单或工作区根解析校验。
 * 关键约束：表格单元格里的链接用坐标反查 mark 会落空，按点击目标的 DOM 向上找 a[href] 并确认位于编辑区内；
 * 前端先按同一套规则预检，非白名单且非本地 md 直接提示，不发无谓请求；
 * 打开失败必须说出来，不能静默吞掉；监听挂在 document 捕获阶段，卸载必须摘除。
 */
import { useEffect } from 'react'
import { request } from '@shared/utils/bridge'
import { isLocalMarkdownHref, isOpenableUrl } from '@shared/utils/url'
import { toastError } from '@webview/components/Toast'
import type { Editor } from '@tiptap/react'

/** 非白名单协议的提示：宿主同样会拒绝，这里提前说清楚，避免点了没反应 */
const MESSAGE_UNSUPPORTED_LINK = '仅支持 http(s)、mailto 链接或工作区内的 Markdown 文档'

/** 打开失败兜底：系统打开器拒绝或本地文档缺失时不解释原因，只告诉用户没打开 */
const MESSAGE_OPEN_FAILED = '链接未能打开'

export function useEditorLinkClick(editor: Editor | null): void {
    useEffect(() => {
        if (editor === null) {
            return
        }
        const handleClick = (event: Event): void => {
            if (!(event instanceof globalThis.MouseEvent)) {
                return
            }
            const isModified = event.ctrlKey || event.metaKey
            const target = event.target
            if (!(target instanceof HTMLElement)) {
                return
            }
            const anchor = target.closest('a[href]')
            if (anchor === null || !editor.view.dom.contains(anchor)) {
                return
            }
            const href = anchor.getAttribute('href')
            if (href === null || href.length === 0) {
                return
            }
            if (isLocalMarkdownHref(href)) {
                // 工作区内的 md 跳转到当前编辑器组，单击即达，不必按修饰键
                void request('editor/openLocalMarkdown', { href }).catch((): void => {
                    toastError(MESSAGE_OPEN_FAILED)
                })
                return
            }
            // 外部链接仍要求修饰键，避免编辑时误触跳出编辑器
            if (!isModified) {
                return
            }
            if (!isOpenableUrl(href)) {
                toastError(MESSAGE_UNSUPPORTED_LINK)
                return
            }
            void request('editor/openLink', { url: href }).catch((): void => {
                toastError(MESSAGE_OPEN_FAILED)
            })
        }
        document.addEventListener('click', handleClick, true)
        return (): void => {
            document.removeEventListener('click', handleClick, true)
        }
    }, [editor])
}
