// @vitest-environment jsdom
/**
 * useContentFollow 的微博文档跟随用例：打开 weibo/ 文档时切到微博写作页，
 * 同一次停留不重复导航，离开后重新打开同一篇仍会跟随；非微博文档不触发该导航。
 * 复用约定：renderHook + vi.fn 观察 navigate 调用，纯 hook 测试不挂仪表盘页面与宿主协议。
 * 关键约束：归属回落规则让微博页不因切换笔记文档被弹走，这里只断言微博跟随自身的行为。
 */
import { renderHook, type RenderHookResult } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ContentFollowOptions } from '../src/dashboard/hooks/useContentFollow'
import { useContentFollow } from '../src/dashboard/hooks/useContentFollow'

/** 默认入参：概览首页、无活跃文档，调用方按用例覆盖 */
function createOptions(overrides: Partial<ContentFollowOptions> = {}): ContentFollowOptions {
    return {
        scope: undefined,
        activeDocumentPath: null,
        projectDirPath: null,
        route: { name: 'home' },
        navigate: vi.fn(),
        ...overrides,
    }
}

/** 用给定入参渲染 hook，返回 rerender 以模拟编辑区切换文档 */
function renderFollow(options: ContentFollowOptions): RenderHookResult<void, ContentFollowOptions> {
    return renderHook((props: ContentFollowOptions) => useContentFollow(props), { initialProps: options })
}

describe('useContentFollow 微博文档跟随', () => {
    it('打开微博文档时导航到微博写作页', () => {
        const navigate = vi.fn()
        renderFollow(
            createOptions({ scope: 'weibo', activeDocumentPath: 'weibo/未命名微博 1.md', navigate }),
        )
        expect(navigate).toHaveBeenCalledWith({ name: 'weibo' })
    })

    it('已在微博写作页时不重复导航', () => {
        const navigate = vi.fn()
        const options = createOptions({ scope: 'weibo', activeDocumentPath: 'weibo/未命名微博 1.md', navigate })
        const { rerender } = renderFollow(options)
        expect(navigate).toHaveBeenCalledTimes(1)
        rerender({ ...options, route: { name: 'weibo' } })
        expect(navigate).toHaveBeenCalledTimes(1)
    })

    it('离开微博文档后重新打开同一篇会再次跟随', () => {
        const navigate = vi.fn()
        const options = createOptions({ scope: 'weibo', activeDocumentPath: 'weibo/未命名微博 1.md', navigate })
        const { rerender } = renderFollow(options)
        expect(navigate).toHaveBeenCalledTimes(1)
        rerender(
            createOptions({ scope: 'note', activeDocumentPath: 'notes/随手记.md', route: { name: 'weibo' }, navigate }),
        )
        expect(navigate).toHaveBeenCalledTimes(1)
        rerender(options)
        expect(navigate).toHaveBeenCalledTimes(2)
    })

    it('非微博文档不导航到微博写作页', () => {
        const navigate = vi.fn()
        renderFollow(createOptions({ scope: 'note', activeDocumentPath: 'notes/随手记.md', navigate }))
        expect(navigate).not.toHaveBeenCalled()
    })
})
