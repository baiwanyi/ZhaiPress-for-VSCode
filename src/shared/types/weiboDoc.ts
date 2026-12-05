/**
 * 微博文档协议：仪表盘微博写作页与宿主之间的列表、创建与打开请求契约。
 * 复用约定：方法名集中在本文件并经 HostMethodName 自动纳入消息白名单，宿主 dashboardProvider 按此收窄入参。
 * 关键约束：path 为相对存储根的路径且须位于 weibo/ 单段目录，宿主侧二次校验后才允许触及文件系统；
 * markdown 为完整正文并随列表一次下发，前端只做本地过滤，不另发搜索请求。
 */
import { isNonEmptyString } from '@shared/utils/typeGuards'

/** 微博文档协议方法名：与宿主 dashboardProvider 的分发分支一一对应 */
export const WEIBO_DOC_METHODS = {
    /** 列举 weibo/ 下的全部 md 文档及完整正文 */
    list: 'weiboDoc/list',
    /** 新建文档并打开编辑器 */
    create: 'weiboDoc/create',
    /** 打开已有文档 */
    open: 'weiboDoc/open',
} as const

/** 微博文档协议方法名联合：由常量表推导 */
export type WeiboDocMethodName = (typeof WEIBO_DOC_METHODS)[keyof typeof WEIBO_DOC_METHODS]

/** 单条微博文档快照：正文随列表一次下发，供卡片完整渲染 */
export interface WeiboDocItem {
    /** 相对存储根路径，形如 weibo/未命名微博 1.md */
    path: string
    /** 文件名去扩展名 */
    title: string
    /** 完整 Markdown 正文 */
    markdown: string
    /** 修改时间（毫秒），列表按此倒序 */
    mtime: number
}

/** weiboDoc/list 响应 */
export interface ListWeiboDocsResult {
    items: WeiboDocItem[]
}

/** weiboDoc/create 响应 */
export interface CreatedWeiboDoc {
    path: string
    title: string
}

/** weiboDoc/open 请求 */
export interface OpenWeiboDocRequest {
    path: string
}

/** weiboDoc/open 响应 */
export interface OpenWeiboDocResult {
    opened: boolean
}

/** 判断是否为合法的打开请求：只校验形状，目录归属由宿主按 weibo/ 单段二次校验 */
export function isOpenWeiboDocRequest(payload: unknown): payload is OpenWeiboDocRequest {
    if (typeof payload !== 'object' || payload === null) {
        return false
    }
    const candidate = payload as { path?: unknown }
    return isNonEmptyString(candidate.path)
}
