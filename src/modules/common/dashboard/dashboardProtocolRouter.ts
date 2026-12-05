/**
 * 仪表盘协议路由：把 Webview 请求方法名映射到各领域处理器与前缀路由。
 * 复用约定：直接方法由领域处理器承接，未登记方法统一走 dispatchByPrefix 的前缀分发；
 * 关键约束：宿主命令先经白名单校验，云开发信息仅接受受控的 force 标志，未知方法一律拒绝。
 */
import { getCloudbaseHealth, getCloudbaseInfo, getCloudbaseStatus } from '@modules/cloudbase/cloudbaseInfoClient'
import { WECHAT_METHODS } from '@shared/types/wechatMethods'
import { WEIBO_DOC_METHODS } from '@shared/types/weiboDoc'
import { isObjectLike } from '@shared/utils/typeGuards'
import { invokeRoutedMethod } from './routedMethods'
import type { HandlerContext } from './handlerContext'
import type { NoteHandlers } from './noteHandlers'
import type { PanelHandlers } from './panelHandlers'
import type { PressHandlers } from './pressHandlers'
import type * as vscode from 'vscode'

/** 仪表盘协议路由器 */
export class DashboardProtocolRouter {
    public constructor(
        private readonly note: NoteHandlers,
        private readonly press: PressHandlers,
        private readonly panel: PanelHandlers,
    ) {}

    /** 按方法名分发请求 */
    public async dispatch(ctx: HandlerContext, view: vscode.WebviewView, method: string, payload: unknown): Promise<unknown> {
        switch (method) {
            case 'cloudbase/health':
                return getCloudbaseHealth()
            case 'cloudbase/info': {
                const isForce = isObjectLike(payload) && payload.force === true
                return getCloudbaseInfo(ctx.deps.extensionUri, isForce)
            }
            case 'cloudbase/status':
                return getCloudbaseStatus()
            case 'dashboard/stats':
                return this.note.buildStats()
            case 'note/create':
                return this.note.createNote(payload)
            case 'note/pin':
                return this.note.setPinned(payload)
            case 'note/delete':
                return this.note.trashNotes(payload)
            case 'note/open':
                return this.note.openNote(payload)
            case 'note/search':
                return this.note.searchNotes(payload)
            case 'note/active':
                return ctx.buildActiveNote()
            case 'notebook/create':
                return this.note.createNotebook(payload)
            case 'notebook/rename':
                return this.note.renameNotebook(payload)
            case 'notebook/delete':
                return this.note.deleteNotebook(payload)
            case 'notebook/pin':
                return this.note.setNotebooksPinned(payload)
            case 'notebook/setSort':
                return this.note.setNotebookSort(payload)
            case 'notebook/setOpen':
                return this.note.setNotebookOpen(payload)
            case 'notebook/notes':
                return this.note.listNotebookNotes(payload)
            case 'trash/list':
                return this.note.listTrash()
            case 'trash/restore':
                return this.note.restoreTrash(payload)
            case 'trash/purge':
                return this.note.purgeTrash(payload)
            case 'trash/clear':
                return this.note.clearTrash(payload)
            case 'press/active':
                return ctx.buildActivePressProject()
            case 'weibo/open':
                return this.panel.openWeibo()
            case WEIBO_DOC_METHODS.list:
                return this.panel.listWeiboDocs()
            case WEIBO_DOC_METHODS.create:
                return this.panel.createWeiboDoc()
            case WEIBO_DOC_METHODS.open:
                return this.panel.openWeiboDoc(payload)
            case 'workflow/open':
                return this.panel.openWorkflow(payload)
            case 'workflow/selectModule':
                return this.panel.selectWorkflowModule(payload)
            case WECHAT_METHODS.coverPreview:
                return this.panel.previewWechatCovers(payload)
            case 'press/projects':
                return this.press.listProjects()
            case 'press/detail':
                return this.press.readDetail(payload)
            case 'press/create':
                return this.press.createProject(payload)
            case 'press/createChapter':
                return this.press.createChapter(payload)
            case 'press/createVolume':
                return this.press.createVolume(payload)
            case 'press/renameVolume':
                return this.press.renameVolume(payload)
            case 'press/deleteVolume':
                return this.press.deleteVolume(payload)
            case 'press/deleteChapter':
                return this.press.deleteChapter(payload)
            case 'press/moveChapter':
                return this.press.moveChapter(payload)
            case 'press/deleteProject':
                return this.press.deleteProject(payload)
            case 'press/open':
                return this.press.openProject(payload)
            case 'press/openChapter':
                return this.press.openChapter(payload)
            case 'press/import/pick':
                return this.press.pickImport()
            case 'press/import/start':
                return this.press.startImport(payload)
            case 'press/import/cancel':
                return this.press.cancelImport(payload)
            case 'press/analyze':
                return this.press.analyzeMaterial(payload)
            case 'press/mergeChapterSummary':
                return this.press.mergeChapterSummary(payload)
            case 'host/command':
                return this.panel.executeCommand(payload)
            case 'host/openExternal':
                return this.panel.openExternalPage(payload)
            default:
                return invokeRoutedMethod(ctx, view, method, payload)
        }
    }
}
