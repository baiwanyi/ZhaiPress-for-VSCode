/**
 * 仪表盘 Webview 面板（宿主侧）：加载 React 构建产物，装配领域处理器与协议路由，管理面板生命周期与主动广播。
 * 协议：仅接受带 reqId 的 request 消息（shared/types/messages），响应按 reqId 匹配回传；
 * 领域能力按职责拆到 ./dashboard 下的处理器，本层只做依赖注入、上下文构造与消息收发；
 * 关键约束：活跃编辑器、索引状态与待办监听须随面板销毁释放，避免重开面板叠加监听与重复广播；
 * 注入的路由未就绪时由领域层显式报错，不静默返回空结果；设备绑定监听随 provider 销毁释放。
 */
import * as vscode from 'vscode'
import type { CloudbaseRoutes } from '@modules/cloudbase/cloudbaseRoutes'
import type { TrashStore } from '@modules/common/trash/trashStore'
import { getActiveDocument, onDidChangeActiveDocument } from '@modules/editor/activeDocument'
import type { MediaRoutes } from '@modules/media/mediaRoutes'
import type { PressCoverStore } from '@modules/media/pressCoverStore'
import type { NotebookStore } from '@modules/note/notebookStore'
import type { PinStore } from '@modules/note/pinStore'
import { ImportError, PressImportService } from '@modules/press/importService'
import type { StockRoutes } from '@modules/stock/stockRoutes'
import type { TodoRoutes } from '@modules/todo/todoRoutes'
import type { UploadRoutes } from '@modules/upload/uploadRoutes'
import type { WechatRoutes } from '@modules/wechat/wechatRoutes'
import type { WeiboEnhancePrompt, WeiboPostActions } from '@modules/weibo'
import type { HostToWebviewMessage } from '@shared/types/messages'
import { isRequestMessage } from '@shared/types/messages'
import type { WechatStateEvent } from '@shared/types/wechat'
import { isWechatNewsDocPath } from '@shared/types/wechat'
import { isObjectLike } from '@shared/utils/typeGuards'
import { readActiveDocumentScope } from './activeDocumentScope'
import { resolvePromptRoot, resolveStorageRoot } from './config'
import { DashboardProtocolRouter } from './dashboard/dashboardProtocolRouter'
import { NoteHandlers } from './dashboard/noteHandlers'
import { PanelHandlers } from './dashboard/panelHandlers'
import { PressHandlers } from './dashboard/pressHandlers'
import { logger } from './logger'
import { buildWebviewHtml } from './webviewHtml'
import { postWebviewMessage } from './webviewPost'
import type { DashboardDependencies } from './dashboard/dependencies'
import type { HandlerContext } from './dashboard/handlerContext'
import type { WorkflowNotifier } from './dashboard/workflowNotifier'
import type { IndexService, IndexStatus } from './indexer/indexService'
import type Database from 'better-sqlite3'

export class DashboardViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
    public static readonly viewId = 'zhai.dashboard'

    /** 共享依赖集合：注入入口更新本对象，领域处理器按请求读取当前值 */
    private readonly deps: DashboardDependencies
    /** 协议路由器：持有三个领域处理器 */
    private readonly router: DashboardProtocolRouter
    /** 当前面板实例：仅在挂载期间有效，用于请求之外的主动广播 */
    private view: vscode.WebviewView | null = null
    /** 活跃编辑器监听 */
    private activeDocumentListener: vscode.Disposable | null = null
    /** 索引状态监听 */
    private indexStatusListener: vscode.Disposable | null = null
    /** 待办目录变更监听 */
    private todoListener: vscode.Disposable | null = null
    /** 设备绑定变化监听 */
    private readonly bindingListener: vscode.Disposable
    /** 作品结构变更监听：由扩展入口注入 */
    private pressWorkspaceListener: ((dirPath: string) => void) | null = null

    public constructor(
        extensionUri: vscode.Uri,
        db: Database.Database,
        indexService: IndexService,
        pins: PinStore,
        notebookStore: NotebookStore,
        trashStore: TrashStore,
        indexStatus: vscode.Event<IndexStatus>,
        workflowNotifier: WorkflowNotifier,
        onBindingChanged: vscode.Event<void>,
    ) {
        this.deps = {
            extensionUri,
            db,
            indexService,
            pins,
            notebookStore,
            trashStore,
            workflowNotifier,
            indexStatus,
            mediaRoutes: null,
            stockRoutes: null,
            uploadRoutes: null,
            todoRoutes: null,
            cloudbaseRoutes: null,
            wechatRoutes: null,
            coverStore: null,
            weiboSecrets: null,
            weiboCacheRoot: null,
            weiboPostActions: null,
            weiboEnhance: null,
            aiScopeJanitor: null,
            importService: new PressImportService(indexService),
        }
        const ctx = this.buildContext()
        const note = new NoteHandlers(ctx)
        const press = new PressHandlers(ctx)
        const panel = new PanelHandlers(ctx)
        this.router = new DashboardProtocolRouter(note, press, panel)
        this.bindingListener = onBindingChanged(() => {
            if (this.view !== null) {
                this.post(this.view, { type: 'state', channel: 'cloudbase', payload: { kind: 'binding-changed' } })
            }
        })
    }

    /** 注入封面选择仓储 */
    public attachPressCoverStore(store: PressCoverStore): void {
        this.deps.coverStore = store
    }

    /** 注入 SecretStorage 与缓存根 */
    public attachWeiboSecrets(secrets: vscode.SecretStorage, cacheRoot: vscode.Uri): void {
        this.deps.weiboSecrets = secrets
        this.deps.weiboCacheRoot = cacheRoot
    }

    /** 注入微博卡片动作 */
    public attachWeiboPostActions(actions: WeiboPostActions): void {
        this.deps.weiboPostActions = actions
    }

    /** 注入待办路由 */
    public attachTodoRoutes(routes: TodoRoutes): void {
        this.deps.todoRoutes = routes
    }

    /** 注入会话作用域清理 */
    public attachAiScopeJanitor(janitor: { adoptScope(scope: string): number }): void {
        this.deps.aiScopeJanitor = janitor
    }

    /** 注入公众号路由 */
    public attachWechatRoutes(routes: WechatRoutes): void {
        this.deps.wechatRoutes = routes
    }

    /** 注入云开发设备路由 */
    public attachCloudbaseRoutes(routes: CloudbaseRoutes): void {
        this.deps.cloudbaseRoutes = routes
    }

    /** 注入媒体库路由 */
    public attachMediaRoutes(routes: MediaRoutes): void {
        this.deps.mediaRoutes = routes
    }

    /** 注入在线图库路由 */
    public attachStockRoutes(routes: StockRoutes): void {
        this.deps.stockRoutes = routes
    }

    /** 注入上传路由 */
    public attachUploadRoutes(routes: UploadRoutes): void {
        this.deps.uploadRoutes = routes
    }

    /** 注入微博发表框的 AI 改写能力 */
    public attachWeiboEnhance(enhance: WeiboEnhancePrompt): void {
        this.deps.weiboEnhance = enhance
    }

    /** 注入作品结构变更监听 */
    public attachPressWorkspaceListener(listener: (dirPath: string) => void): void {
        this.pressWorkspaceListener = listener
    }

    public resolveWebviewView(webviewView: vscode.WebviewView): void {
        // 存储根加入资源白名单：作品封面落盘后需要经 asWebviewUri 供列表缩略图加载
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                vscode.Uri.joinPath(this.deps.extensionUri, 'dist', 'webview'),
                resolveStorageRoot(),
                // 提示词预览图可能落在词库目录设置指定的位置，须在此放行，否则 asWebviewUri 出的地址会被拒
                resolvePromptRoot(),
                // 兜底仓库内的词库目录：视图可能在配置就绪前创建，此时 resolvePromptRoot 取到默认值，
                // 而随后的资源请求按真实配置求值，两者对不上会让预览图一律 401；扩展目录内的这份词库无秘密
                vscode.Uri.joinPath(this.deps.extensionUri, 'resources', 'prompt'),
            ],
        }
        void this.renderHtml(webviewView)
        webviewView.webview.onDidReceiveMessage(
            (message: unknown) => void this.handleMessage(webviewView, message),
            this,
        )
        this.watchActiveDocument(webviewView)
        this.watchIndexStatus(webviewView)
        this.watchTodoChanges(webviewView)
        this.view = webviewView
        webviewView.onDidDispose(() => {
            if (this.view !== webviewView) {
                return
            }
            this.view = null
            this.stopWatchingActiveDocument()
            this.stopWatchingIndexStatus()
            this.stopWatchingTodoChanges()
        }, this)
    }

    /** 广播公众号状态：面板未挂载时直接丢弃 */
    public broadcastWechatState(payload: WechatStateEvent): void {
        if (this.view !== null) {
            this.post(this.view, { type: 'state', channel: 'wechat', payload })
        }
    }

    /** 重播活跃笔记：由调用方给出重命名后的相对路径 */
    public broadcastActiveNote(activePath: string): void {
        if (this.view !== null) {
            this.post(this.view, { type: 'state', channel: 'note', payload: { activePath, hasEditor: true } })
        }
    }

    /** 构造一次请求共享的处理器上下文：post 与 URI 转换都绑定当前面板 */
    private buildContext(): HandlerContext {
        return {
            deps: this.deps,
            post: (message): void => {
                if (this.view !== null) {
                    this.post(this.view, message)
                }
            },
            toWebviewUri: (uri) => (this.view === null ? '' : this.view.webview.asWebviewUri(uri).toString()),
            notifyPressWorkspaceChanged: (dirPath) => this.pressWorkspaceListener?.(dirPath),
            buildActiveNote: () => this.buildActiveNote(),
            buildActivePressProject: () => this.buildActivePressProject(),
        }
    }

    private async renderHtml(webviewView: vscode.WebviewView): Promise<void> {
        try {
            webviewView.webview.html = await buildWebviewHtml(
                webviewView.webview,
                this.deps.extensionUri,
                'dashboard/index.html',
            )
        } catch (error) {
            webviewView.webview.html =
                '<html><body><h3>宅写作</h3><p>Webview 资源缺失，请先执行 pnpm run compile</p></body></html>'
            logger.error('Webview 资源加载失败', error)
        }
    }

    private async handleMessage(view: vscode.WebviewView, message: unknown): Promise<void> {
        if (!isRequestMessage(message)) {
            const kind = isObjectLike(message) && typeof message.type === 'string' ? message.type : 'unknown'
            logger.warn(`Webview 收到非协议消息，已忽略：type=${kind}`)
            return
        }
        const { reqId, method, payload } = message
        try {
            const result = await this.router.dispatch(this.buildContext(), view, method, payload)
            this.post(view, { type: 'response', reqId, ok: true, payload: result })
        } catch (error) {
            const text = error instanceof Error ? error.message : String(error)
            // 导入类错误带业务原因码，前端据此分发提示文案；其余仍以协议方法名兜底
            const code = error instanceof ImportError ? error.code : method
            logger.error(`Webview 请求处理失败：${method}`, error)
            this.post(view, { type: 'response', reqId, ok: false, error: { code, message: text } })
        }
    }

    /** 监听活跃文档变化并广播笔记与作品快照 */
    private watchActiveDocument(view: vscode.WebviewView): void {
        this.stopWatchingActiveDocument()
        // 订阅统一事实源而不是 onDidChangeActiveTextEditor：切到富文本 tab 时后者不触发
        this.activeDocumentListener = onDidChangeActiveDocument(() => {
            this.post(view, { type: 'state', channel: 'note', payload: this.buildActiveNote() })
            this.post(view, { type: 'state', channel: 'press', payload: this.buildActivePressProject() })
        })
    }

    /** 释放活跃编辑器监听 */
    private stopWatchingActiveDocument(): void {
        this.activeDocumentListener?.dispose()
        this.activeDocumentListener = null
    }

    /** 监听索引状态并转发给 Webview */
    private watchIndexStatus(view: vscode.WebviewView): void {
        this.stopWatchingIndexStatus()
        this.indexStatusListener = this.deps.indexStatus((status) => {
            this.post(view, { type: 'state', channel: 'index', payload: status })
        })
    }

    /** 释放索引状态监听 */
    private stopWatchingIndexStatus(): void {
        this.indexStatusListener?.dispose()
        this.indexStatusListener = null
    }

    /** 监听待办变更并转发给 Webview */
    private watchTodoChanges(view: vscode.WebviewView): void {
        this.stopWatchingTodoChanges()
        const routes = this.deps.todoRoutes
        if (routes === null) {
            return
        }
        this.todoListener = routes.onDidChange(() => {
            this.post(view, { type: 'state', channel: 'todo', payload: { kind: 'changed' } })
        })
    }

    /** 释放待办变更监听 */
    private stopWatchingTodoChanges(): void {
        this.todoListener?.dispose()
        this.todoListener = null
    }

    /** 组装活跃笔记快照 */
    private buildActiveNote(): { activePath: string | null; hasEditor: boolean } {
        const scope = readActiveDocumentScope(this.deps.db, this.deps.indexService)
        if (scope.indexedPath !== null) {
            return { activePath: scope.indexedPath, hasEditor: true }
        }
        return {
            activePath: scope.relativePath !== null && isWechatNewsDocPath(scope.relativePath) ? scope.relativePath : null,
            hasEditor: scope.hasEditor,
        }
    }

    /** 组装活跃作品快照 */
    private buildActivePressProject(): { activeProjectDirPath: string | null } {
        const scope = readActiveDocumentScope(this.deps.db, this.deps.indexService, () => this.readActiveDocumentUri())
        return { activeProjectDirPath: scope.projectDirPath }
    }

    /** 取当前文档：优先活动编辑器，焦点被 webview 抢走时回落活动标签页 */
    private readActiveDocumentUri(): vscode.Uri | null {
        const active = getActiveDocument()
        if (active !== null) {
            return active.uri
        }
        const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input
        if (input instanceof vscode.TabInputText) {
            return input.uri
        }
        if (input instanceof vscode.TabInputTextDiff) {
            return input.modified
        }
        if (input instanceof vscode.TabInputCustom) {
            return input.uri
        }
        return null
    }

    private post(view: vscode.WebviewView, message: HostToWebviewMessage): void {
        postWebviewMessage(view.webview, message, 'Webview 消息')
    }

    /** 释放设备绑定监听 */
    public dispose(): void {
        this.bindingListener.dispose()
    }
}
