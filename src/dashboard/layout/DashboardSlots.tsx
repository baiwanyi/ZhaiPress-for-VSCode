/**
 * 仪表盘概览区：纵向排列的卡片式槽位，首位展示云开发信息，次位为待办事项模块。
 * 复用约定：云开发信息卡片经宿主请求读取新增 cloudbase-info 云函数，待办模块继续使用既有数据层；
 * 配置状态取 useCloudbaseConfigured，与工作流侧共用同一份宿主事实。
 * 关键约束：槽位一律全宽——待办模块含清单标签、条目列表与输入区，半宽下无法使用；
 * 未配置云开发环境时整块云开发卡片不渲染，配置未确认前也不渲染，避免闪出后收起。
 */
'use client'

import { useCloudbaseConfigured } from '@webview/hooks/useCloudbaseConfigured'
import type { JSX } from 'react'
import { DashboardCloudBaseInfo } from '../cloudbase/DashboardCloudBaseInfo'
import { DashboardTodo } from '../todo/DashboardTodo'

export function DashboardSlots(): JSX.Element {
    const isConfigured = useCloudbaseConfigured()
    return (
        <div className="flex flex-col gap-2 py-1">
            {isConfigured === true ? <DashboardCloudBaseInfo /> : null}
            <DashboardTodo />
        </div>
    )
}
