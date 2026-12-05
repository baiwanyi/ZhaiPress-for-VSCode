/**
 * 面板动作处理器：宿主命令白名单执行、固定页面打开、工作流跳转、微博面板与文档、公众号封面预览。
 * 复用约定：外部页面只接受登记标识，工作流动作经通知器转发，微博能力取依赖集合中的注入项；
 * 关键约束：封面路径只接受存储根内的 jpg/png 且文件真实存在，越界与格式不符一律略过，界面回落占位图。
 */
import * as path from 'node:path'
import * as vscode from 'vscode'
import { openWeiboPanel } from '@modules/weibo'
import { createWeiboDoc, listWeiboDocs, openWeiboDoc } from '@modules/weibo/app/weiboDocumentService'
import type { WechatCoverPreviewResult } from '@shared/types/wechat'
import { isWechatCoverPreviewRequest } from '@shared/types/wechat'
import type { OpenWeiboDocResult } from '@shared/types/weiboDoc'
import { isOpenWeiboDocRequest } from '@shared/types/weiboDoc'
import type { OpenWorkflowResult } from '@shared/types/workflow'
import { isOpenWorkflowRequest } from '@shared/types/workflow'
import type { HandlerContext } from './handlerContext'
import { WECHAT_MP_URL } from '../../wechat/endpoints'
import { resolveStorageRoot } from '../config'
import { openInSimpleBrowser } from '../simpleBrowser'
import { resolveSafeStorageUri } from '../storagePath'
import { WEBVIEW_ALLOWED_COMMANDS } from '../webviewCommands'

/** 封面允许的扩展名：与素材上传口径一致 */
const WECHAT_COVER_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg'])

/** 面板动作处理器 */
export class PanelHandlers {
    public constructor(private readonly ctx: HandlerContext) {}

    /** 执行白名单宿主命令 */
    public async executeCommand(payload: unknown): Promise<{ executed: boolean }> {
        const command = typeof payload === 'string' ? payload : ''
        if (!WEBVIEW_ALLOWED_COMMANDS.has(command)) {
            throw new Error(`未授权的宿主命令：${command}`)
        }
        await vscode.commands.executeCommand(command)
        return { executed: true }
    }

    /** 打开固定页面：URL 由宿主按标识解析，不接受任意地址 */
    public async openExternalPage(payload: unknown): Promise<{ opened: boolean }> {
        if (payload === 'wechatMp') {
            return { opened: await openInSimpleBrowser(WECHAT_MP_URL) }
        }
        throw new Error('host/openExternal 参数不正确：仅支持固定页面标识')
    }

    /** 跳转工作流页并指定模块与分区 */
    public async openWorkflow(payload: unknown): Promise<OpenWorkflowResult> {
        if (!isOpenWorkflowRequest(payload)) {
            throw new Error('workflow/open 参数非法：module 须为模块键，section 须为小写字母数字与连字符')
        }
        await this.ctx.deps.workflowNotifier.open(payload.module, payload.section)
        return { opened: true }
    }

    /** 只选定模块、不聚焦面板 */
    public async selectWorkflowModule(payload: unknown): Promise<{ selected: boolean }> {
        if (!isOpenWorkflowRequest(payload)) {
            throw new Error('workflow/selectModule 参数非法：module 须为非空模块键')
        }
        await this.ctx.deps.workflowNotifier.selectModule(payload.module)
        return { selected: true }
    }

    /** 打开微博编辑区面板 */
    public async openWeibo(): Promise<{ opened: boolean }> {
        const { extensionUri, weiboSecrets, weiboCacheRoot, weiboPostActions, uploadRoutes, weiboEnhance, mediaRoutes, stockRoutes } = this.ctx.deps
        await openWeiboPanel(
            extensionUri,
            weiboSecrets ?? undefined,
            weiboCacheRoot ?? undefined,
            weiboPostActions ?? undefined,
            uploadRoutes ?? undefined,
            weiboEnhance ?? undefined,
            mediaRoutes ?? undefined,
            stockRoutes ?? undefined,
        )
        return { opened: true }
    }

    /** 列举微博写作文档 */
    public listWeiboDocs(): Promise<unknown> {
        return listWeiboDocs()
    }

    /** 新建微博写作文档 */
    public createWeiboDoc(): Promise<unknown> {
        return createWeiboDoc()
    }

    /** 打开微博写作文档 */
    public async openWeiboDoc(payload: unknown): Promise<OpenWeiboDocResult> {
        if (!isOpenWeiboDocRequest(payload)) {
            throw new Error('weiboDoc/open 参数非法：path 须为非空字符串')
        }
        await openWeiboDoc(payload.path)
        return { opened: true }
    }

    /** 本地封面转 Webview 地址：越界、格式不符与不存在一律略过 */
    public async previewWechatCovers(payload: unknown): Promise<WechatCoverPreviewResult> {
        if (!isWechatCoverPreviewRequest(payload)) {
            throw new Error('wechat/cover/preview 参数非法：paths 须为 1~20 个非空路径')
        }
        const root = resolveStorageRoot()
        const uris: Record<string, string> = {}
        for (const item of payload.paths) {
            if (!WECHAT_COVER_EXTENSIONS.has(path.extname(item).toLowerCase())) {
                continue
            }
            let uri: vscode.Uri
            try {
                uri = resolveSafeStorageUri(root, item, '封面图')
            } catch {
                continue
            }
            try {
                await vscode.workspace.fs.stat(uri)
            } catch {
                continue
            }
            uris[item] = this.ctx.toWebviewUri(uri)
        }
        return { uris }
    }
}
