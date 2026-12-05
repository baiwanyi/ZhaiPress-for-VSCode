/**
 * 微博写作页（#/weibo）：页头操作区提供返回与添加微博，搜索与微博面板入口由页头组件承载，正文以卡片完整呈现。
 * 复用 AppPage 骨架、weibo/hooks 的数据与动作、weibo 目录下的页头、卡片与状态分派组件。
 * 关键约束：添加按钮在在途时禁用，避免重复提交；页面只做数据装配与布局，过滤口径收在 weibo/utils；列表一次下发，搜索仅在前端过滤；
 * 打开既有微博面板仍走 weibo/open 协议，不改写仪表盘路由，也不在此页维护编辑器选中态。
 */
import { Plus } from 'lucide-react'
import { useMemo } from 'react'
import { AppAction, AppContent, AppHeader, AppPage, AppTitle } from '@webview/components/AppPage'
import { Button } from '@webview/components/Button'
import { useWeiboDocActions } from './hooks/useWeiboDocActions'
import { useWeiboDocs } from './hooks/useWeiboDocs'
import { useWeiboQuery } from './hooks/useWeiboQuery'
import { filterWeiboDocs } from './utils'
import { WeiboHeaderMenus } from './WeiboHeaderMenus'
import { WeiboListCard } from './WeiboListCard'
import { WeiboListState } from './WeiboListState'
import type { JSX } from 'react'
import { DashboardBackAction } from '../layout/DashboardBackAction'

export function DashboardWeibo(): JSX.Element {
    const docs = useWeiboDocs()
    const query = useWeiboQuery()
    const actions = useWeiboDocActions(docs.reload)
    const visible = useMemo(() => filterWeiboDocs(docs.items, query.query), [docs.items, query.query])
    const isFiltered = query.query.trim().length > 0

    return (
        <AppPage>
            <AppHeader align="start">
                <AppTitle>微博</AppTitle>
                <DashboardBackAction kind="home" />
                <AppAction>
                    <Button
                        size="icon"
                        disabled={actions.isCreating}
                        tooltip="添加微博"
                        aria-label="添加微博"
                        onClick={() => void actions.create()}
                    >
                        <Plus />
                    </Button>
                </AppAction>
                <WeiboHeaderMenus search={query} onOpenWeiboPage={() => void actions.openWeiboPage()} />
            </AppHeader>
            <AppContent isScrollable className="gap-3 py-1">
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
                        <WeiboListCard key={item.path} item={item} onOpen={() => void actions.open(item.path)} />
                    ))
                )}
            </AppContent>
        </AppPage>
    )
}
