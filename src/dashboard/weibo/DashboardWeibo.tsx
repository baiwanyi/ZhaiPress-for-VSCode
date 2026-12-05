/**
 * 微博写作页（#/weibo）：页头提供搜索、添加与微博面板入口，正文以卡片完整呈现。
 * 复用 AppPage 骨架、weibo/hooks 的数据与动作、weibo 目录下的页头、卡片与状态分派组件。
 * 关键约束：页面只做数据装配与布局，过滤口径收在 weibo/utils；列表一次下发，搜索仅在前端过滤；
 * 打开既有微博面板仍走 weibo/open 协议，不改写仪表盘路由，也不在此页维护编辑器选中态。
 */
import { useMemo } from 'react'
import { AppContent, AppHeader, AppPage } from '@webview/components/AppPage'
import { useWeiboDocActions } from './hooks/useWeiboDocActions'
import { useWeiboDocs } from './hooks/useWeiboDocs'
import { useWeiboQuery } from './hooks/useWeiboQuery'
import { filterWeiboDocs } from './utils'
import { WeiboCard } from './WeiboCard'
import { WeiboHeaderActions } from './WeiboHeaderActions'
import { WeiboListState } from './WeiboListState'
import type { JSX } from 'react'

export function DashboardWeibo(): JSX.Element {
    const docs = useWeiboDocs()
    const query = useWeiboQuery()
    const actions = useWeiboDocActions(docs.reload)
    const visible = useMemo(() => filterWeiboDocs(docs.items, query.query), [docs.items, query.query])
    const isFiltered = query.query.trim().length > 0

    return (
        <AppPage>
            <AppHeader>
                <WeiboHeaderActions
                    isBusy={actions.isCreating}
                    search={query}
                    onCreate={() => void actions.create()}
                    onOpenWeiboPage={() => void actions.openWeiboPage()}
                />
            </AppHeader>
            <AppContent isScrollable className="gap-3">
                {docs.status !== 'ready' || visible.length === 0 ? (
                    <WeiboListState
                        status={docs.status}
                        error={docs.error}
                        isFiltered={isFiltered}
                        onResetFilters={query.clear}
                        onRetry={() => void docs.reload()}
                    />
                ) : (
                    visible.map((item) => (
                        <WeiboCard key={item.path} item={item} onOpen={() => void actions.open(item.path)} />
                    ))
                )}
            </AppContent>
        </AppPage>
    )
}
