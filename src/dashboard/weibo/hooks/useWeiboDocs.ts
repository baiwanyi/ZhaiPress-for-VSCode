/**
 * 微博文档列表：进入页面时拉取 weibo/ 目录快照，供卡片完整渲染。
 * 复用 shared/utils/bridge 的请求入口与 shared/utils/errorText 的错误文案，协议取 shared/types/weiboDoc。
 * 关键约束：重拉只接受最后一次发起的回包，避免并发刷新把新快照覆盖成旧值；
 * 列表失败由本层转成错误态交给页面呈现，不弹 toast 打断阅读。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { WEIBO_DOC_METHODS } from '@shared/types/weiboDoc'
import type { ListWeiboDocsResult, WeiboDocItem } from '@shared/types/weiboDoc'
import { request } from '@shared/utils/bridge'
import { toErrorText } from '@shared/utils/errorText'
import type { WeiboDocsStatus } from '../types'

export interface WeiboDocsState {
    items: WeiboDocItem[]
    status: WeiboDocsStatus
    error: string | null
    reload: () => Promise<void>
}

export function useWeiboDocs(): WeiboDocsState {
    const [items, setItems] = useState<WeiboDocItem[]>([])
    const [status, setStatus] = useState<WeiboDocsStatus>('loading')
    const [error, setError] = useState<string | null>(null)
    /** 重拉序号：只接受最后一次发起的回包 */
    const reloadSeqRef = useRef(0)

    const reload = useCallback(async (): Promise<void> => {
        const seq = reloadSeqRef.current + 1
        reloadSeqRef.current = seq
        try {
            const result = await request<ListWeiboDocsResult>(WEIBO_DOC_METHODS.list)
            if (seq !== reloadSeqRef.current) {
                return
            }
            setItems(result.items)
            setStatus('ready')
            setError(null)
        } catch (cause) {
            if (seq !== reloadSeqRef.current) {
                return
            }
            setStatus('error')
            setError(toErrorText(cause))
        }
    }, [])

    useEffect(() => {
        void reload()
    }, [reload])

    return { items, status, error, reload }
}
