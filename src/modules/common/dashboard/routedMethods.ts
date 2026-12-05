/**
 * 仪表盘前缀路由：按方法前缀把请求交给后置注入的路由，未就绪时直接报错而非静默返回空结果。
 * 复用约定：媒体库、在线图库与上传共用同一 URI 转换回调，公众号路由回投进度并在打开正文类方法后同步工作流事实；
 * 关键约束：todo 与云开发设备路由只传原始载荷，未知前缀一律拒绝，避免 Webview 借前缀访问未登记能力。
 */
import { WECHAT_DOCUMENT_METHODS } from '@modules/wechat/wechatRoutes'
import type { HandlerContext } from './handlerContext'
import type * as vscode from 'vscode'
import { dispatchByPrefix } from '../routeDispatcher'

/** 按方法前缀分发到注入的路由 */
export async function invokeRoutedMethod(
    ctx: HandlerContext,
    view: vscode.WebviewView,
    method: string,
    payload: unknown,
): Promise<unknown> {
    const matchesPrefix = (prefix: string): ((value: string) => boolean) => (value) => value.startsWith(prefix)
    const need = <T>(routes: T | null, label: string): T => {
        if (routes === null) {
            throw new Error(`${label}尚未就绪`)
        }
        return routes
    }
    const withUri = (uri: vscode.Uri): string => ctx.toWebviewUri(uri)
    return dispatchByPrefix(method, payload, [
        {
            matches: matchesPrefix('media/'),
            handle: (name, data) => need(ctx.deps.mediaRoutes, '媒体库服务').handle(name, data, withUri),
        },
        {
            matches: matchesPrefix('stock/'),
            handle: (name, data) => need(ctx.deps.stockRoutes, '在线图库服务').handle(name, data, withUri),
        },
        {
            matches: matchesPrefix('upload/'),
            handle: (name, data) => need(ctx.deps.uploadRoutes, '上传服务').handle(name, data, withUri),
        },
        {
            matches: matchesPrefix('todo/'),
            handle: (name, data) => need(ctx.deps.todoRoutes, '待办服务').handle(name, data),
        },
        {
            matches: matchesPrefix('cloudbase/device/'),
            handle: (name, data) => need(ctx.deps.cloudbaseRoutes, '云开发设备绑定服务').handle(name, data),
        },
        {
            matches: matchesPrefix('wechat/'),
            handle: async (name, data): Promise<unknown> => {
                // 推送阶段经 state 通道回投给本面板：用户能看到「正在渲染 / 上传 / 提交」
                const result = await need(ctx.deps.wechatRoutes, '公众号服务').handle(name, data, (progress) => {
                    ctx.post({ type: 'state', channel: 'wechat', payload: progress })
                })
                // 打开 / 新建即打开 / 导入即打开正文都会切换活跃编辑器：立即同步路由事实
                if (WECHAT_DOCUMENT_METHODS.has(name)) {
                    ctx.deps.workflowNotifier.syncFromEditor()
                }
                return result
            },
        },
    ])
}
