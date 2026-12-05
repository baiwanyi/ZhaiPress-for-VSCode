// @vitest-environment jsdom
/**
 * 微博写作页渲染冒烟：在路由 Provider 内渲染页面并等待列表请求收敛，验证页面不空白。
 * 复用 vitest + @testing-library/react，宿主请求用替身返回空列表，不启动 Webview。
 * 关键约束：覆盖空列表、完整路由外壳与有正文卡片三条路径，任何渲染期抛错都会让用例失败。
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { request } from '@shared/utils/bridge'
import { TooltipProvider } from '@webview/components/Tooltip'
import type { ActiveNoteState } from '../src/dashboard/hooks/useActiveNote'
import { DashboardRouteProvider } from '../src/dashboard/core/DashboardRouteProvider'
import { DashboardScreen } from '../src/dashboard/dashboardScreen'
import { DashboardWeibo } from '../src/dashboard/weibo/DashboardWeibo'

vi.mock('@shared/utils/bridge', () => ({
    request: vi.fn().mockResolvedValue({ items: [] }),
    onState: vi.fn(() => (): void => undefined),
}))

vi.mock('../src/dashboard/hooks/useActivePressProject', () => ({
    useActivePressProject: (): { projectDirPath: null; isReady: boolean } => ({ projectDirPath: null, isReady: true }),
}))

vi.mock('../src/dashboard/hooks/useActiveNote', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../src/dashboard/hooks/useActiveNote')>()),
    useActiveNote: (): ActiveNoteState => ({
        activeId: null,
        hasEditor: false,
        isReady: true,
        setActiveId: vi.fn(),
    }),
}))

describe('微博写作页渲染', () => {
    it('空列表时渲染空态而非空白页', async () => {
        const { container } = render(
            <TooltipProvider>
                <DashboardRouteProvider>
                    <DashboardWeibo />
                </DashboardRouteProvider>
            </TooltipProvider>,
        )
        expect(await screen.findByText('暂无微博')).toBeTruthy()
        expect(container.querySelector('[data-slot="app-page"]')).not.toBeNull()
    })

    it('从 #/weibo 直接进入路由外壳时也渲染微博列表', async () => {
        window.location.hash = '#/weibo'
        render(
            <TooltipProvider>
                <DashboardScreen />
            </TooltipProvider>,
        )
        expect(await screen.findByText('暂无微博')).toBeTruthy()
    })

    it('有文档时渲染完整正文卡片而非空白', async () => {
        vi.mocked(request).mockResolvedValueOnce({
            items: [
                {
                    path: 'weibo/未命名微博 1.md',
                    title: '未命名微博 1',
                    markdown: '# 未命名微博 1\n\n正文内容',
                    mtime: Date.now(),
                },
            ],
        })
        render(
            <TooltipProvider>
                <DashboardRouteProvider>
                    <DashboardWeibo />
                </DashboardRouteProvider>
            </TooltipProvider>,
        )
        expect(await screen.findByText('正文内容')).toBeTruthy()
    })
})
