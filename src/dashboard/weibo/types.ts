/**
 * 微博写作页的前端视图类型：列表加载状态与搜索框受控状态。
 * 复用约定：文档快照类型直接取 @shared/types/weiboDoc，本文件只定义页面内部状态口径。
 * 关键约束：状态为三值互斥，错误文案由数据层转换后下发，页面不自行拼接。
 */

/** 微博文档列表状态 */
export type WeiboDocsStatus = 'loading' | 'ready' | 'error'

/** 微博列表搜索框状态 */
export interface WeiboSearchState {
    query: string
    changeQuery: (value: string) => void
    clear: () => void
}
