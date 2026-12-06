/**
 * 仪表盘路由分派：按页内路由渲染概览首页、作品列表与详情、公众号图文列表与指定账号图文页、微博写作列表、回收站。
 * 复用 ../core/routing 的路由工厂构造子页面回调，子页面只接收导航回调，不自行读写 hash。
 * 关键约束：`#/wechat` 直接落到图文列表（不再先进账号列表），未选账号也可新建本地草稿并编辑；
 * 作品详情以 dirPath 作 key，切换作品即重挂载，
 * 分批渲染计数与滚动位置随之重置；未登记的路由名一律回概览首页。
 */
import type { DashboardRoute } from '../core/routing'
import type { JSX } from 'react'
import { createPressProjectRoute, createPressRoute } from '../core/routing'
import { Dashboard } from '../dashboard'
import { DashboardPress } from '../press/DashboardPress'
import { DashboardPressProject } from '../press/DashboardPressProject'
import { DashboardTrash } from '../trash/DashboardTrash'
import { DashboardWechat } from '../wechat/DashboardWechat'
import { DashboardWeibo } from '../weibo/DashboardWeibo'

interface DashboardRouteSwitchProps {
    route: DashboardRoute
    onNavigate: (route: DashboardRoute) => void
}

export function DashboardRouteSwitch({ route, onNavigate }: DashboardRouteSwitchProps): JSX.Element {
    switch (route.name) {
        case 'pressProject':
            return (
                <DashboardPressProject
                    key={route.dirPath}
                    dirPath={route.dirPath}
                    onBack={() => onNavigate(createPressRoute())}
                />
            )
        case 'trash':
            return <DashboardTrash />
        case 'press':
            return <DashboardPress onOpenProject={(dirPath) => onNavigate(createPressProjectRoute(dirPath))} />
        case 'wechat':
            // 公众号管理直达图文列表：未选账号也可建本地草稿，账号管理在工作流分区
            return <DashboardWechat key="wechat" />
        case 'weibo':
            return <DashboardWeibo />
        default:
            return <Dashboard onNavigate={onNavigate} />
    }
}
