/**
 * 命令注册：zhai.* 命令面板与菜单入口（common.md 第 7.1 节命令清单）。
 * 复用约定：操作反馈统一经 ToastService 走 Webview 的 sonner，无视图时自动回退原生提示；
 * 选区保存复用 noteService 的外部内容落盘入口与 activeDocument 的富文本选区读取；资源管理器入口按传入 Uri 读整篇文档。
 * 约束：全部 Disposable 必须挂载到 context.subscriptions，保证停用后资源释放（AC-10）；
 * 索引只有「重建」一个入口：全量重建本身就是覆盖写 + 清理孤儿记录，清空类命令不再单独提供；
 * 内容落默认笔记本，正文为空不写入，重名由笔记模块顺延而非覆盖。
 */
import * as vscode from 'vscode'
import { getActiveDocument, readRichSelection } from '@modules/editor/activeDocument'
import { openPromptImageDir } from '@modules/imagegen/promptImageService'
import { createAndOpenNote, createNoteFromContent } from '@modules/note/noteService'
import { DEFAULT_NOTE_TITLE } from '@shared/markdown/format/note'
import { logger } from './logger'
import type { IndexService } from './indexer/indexService'
import type { ToastService } from './toastService'

export function registerCommands(
    context: vscode.ExtensionContext,
    indexService: IndexService,
    toast: ToastService,
): void {
    const register = (command: string, handler: (...args: unknown[]) => unknown): void => {
        context.subscriptions.push(vscode.commands.registerCommand(command, handler))
    }

    register('zhai.note.new', () => {
        void createAndOpenNote(indexService)
    })

    register('zhai.note.saveSelection', async (resource?: unknown) => {
        let content = ''
        if (resource instanceof vscode.Uri) {
            const document = await vscode.workspace.openTextDocument(resource)
            content = document.getText()
        } else {
            const active = getActiveDocument()
            if (active?.kind === 'rich') {
                const snapshot = readRichSelection(active.uri)
                if (snapshot !== null && !snapshot.isEmpty) {
                    content = snapshot.quote
                }
            } else {
                const editor = vscode.window.activeTextEditor
                if (editor !== undefined && !editor.selection.isEmpty) {
                    content = editor.document.getText(editor.selection)
                }
            }
            if (content.trim().length === 0) {
                toast.notifyOrShow('warning', '宅写作：请先在编辑器中选中要保存的文本')
                return
            }
        }
        try {
            const created = await createNoteFromContent(indexService, {
                title: DEFAULT_NOTE_TITLE,
                markdown: content,
            })
            toast.notifyOrShow('success', `宅写作：已保存到笔记「${created.title}」`)
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            toast.notifyOrShow('error', `宅写作：保存笔记失败，${message}`)
        }
    })

    register('zhai.rebuildIndex', () => {
        void indexService.fullRebuild()
    })

    register('zhai.openDashboard', () => {
        void vscode.commands.executeCommand('zhai.dashboard.focus')
    })

    register('zhai.showIndexStatus', () => {
        const status = indexService.getStatus()
        toast.notifyOrShow(
            'info',
            `宅写作 索引状态：已索引 ${status.indexedCount} 个文件，上次构建 ${status.lastBuiltAt ?? '从未'}`,
        )
    })

    register('zhai.exportDiagnostics', () => {
        logger.show()
    })

    register('zhai.openSettings', () => {
        void vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${context.extension.id}`)
    })

    // 提示词预览图由用户自行下载后放入图库目录，面板空态里提供入口
    register('zhai.prompt.openImageDir', () => {
        void openPromptImageDir()
    })
}
