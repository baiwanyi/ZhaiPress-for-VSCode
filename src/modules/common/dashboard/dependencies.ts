/**
 * 仪表盘领域依赖集合：把领域处理器共享的参数收敛为一组具名依赖。
 * 复用约定：各领域处理器从同一份依赖对象取用能力，避免重复传递同组参数；
 * 关键约束：可选路由未就绪由消费方显式报错，不静默返回空结果；SecretStorage 等敏感依赖只经宿主注入，不落盘。
 */
import type { CloudbaseRoutes } from '@modules/cloudbase/cloudbaseRoutes'
import type { TrashStore } from '@modules/common/trash/trashStore'
import type { MediaRoutes } from '@modules/media/mediaRoutes'
import type { PressCoverStore } from '@modules/media/pressCoverStore'
import type { NotebookStore } from '@modules/note/notebookStore'
import type { PinStore } from '@modules/note/pinStore'
import type { PressImportService } from '@modules/press/importService'
import type { StockRoutes } from '@modules/stock/stockRoutes'
import type { TodoRoutes } from '@modules/todo/todoRoutes'
import type { UploadRoutes } from '@modules/upload/uploadRoutes'
import type { WechatRoutes } from '@modules/wechat/wechatRoutes'
import type { WeiboEnhancePrompt, WeiboPostActions } from '@modules/weibo'
import type { IndexService, IndexStatus } from '../indexer/indexService'
import type { WorkflowNotifier } from './workflowNotifier'
import type Database from 'better-sqlite3'
import type * as vscode from 'vscode'

/** 仪表盘领域处理器的共享依赖 */
export interface DashboardDependencies {
    extensionUri: vscode.Uri
    db: Database.Database
    indexService: IndexService
    indexStatus: vscode.Event<IndexStatus>
    pins: PinStore
    notebookStore: NotebookStore
    trashStore: TrashStore
    workflowNotifier: WorkflowNotifier
    mediaRoutes: MediaRoutes | null
    stockRoutes: StockRoutes | null
    uploadRoutes: UploadRoutes | null
    todoRoutes: TodoRoutes | null
    cloudbaseRoutes: CloudbaseRoutes | null
    wechatRoutes: WechatRoutes | null
    coverStore: PressCoverStore | null
    weiboSecrets: vscode.SecretStorage | null
    weiboCacheRoot: vscode.Uri | null
    weiboPostActions: WeiboPostActions | null
    weiboEnhance: WeiboEnhancePrompt | null
    aiScopeJanitor: { adoptScope(scope: string): number } | null
    importService: PressImportService
}
