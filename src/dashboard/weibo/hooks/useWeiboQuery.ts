/**
 * 微博列表搜索词状态：页头常驻搜索框的受控值，列表在前端按此过滤。
 * 复用 useState 承载单一字符串，状态口径取 ../types 的 WeiboSearchState。
 * 关键约束：关键词保留用户原样输入，清空只复位为空串；变更回调每次输入都更新同一状态。
 */
import { useCallback, useState } from 'react'
import type { WeiboSearchState } from '../types'

export function useWeiboQuery(): WeiboSearchState {
    const [query, setQuery] = useState('')
    const changeQuery = useCallback((value: string): void => setQuery(value), [])
    const clear = useCallback((): void => setQuery(''), [])
    return { query, changeQuery, clear }
}
