/**
 * 微博列表状态分派：加载骨架、读取失败与空态（区分尚无文档和筛选无结果）。
 * 复用 @components/ui 的 item 与 skeleton、@webview/blocks/Empty、@webview/components/Alert 与 Button；
 * 错误文案由 shared/utils/errorText 统一转换，状态口径取 ../types。
 * 关键约束：三态互斥，同一次渲染只呈现其中一种；错误态给出重试入口，筛选无结果给出清除条件入口。
 */
import { FileText } from 'lucide-react'
import { Item, ItemContent, ItemGroup } from '@components/ui/item'
import { Skeleton } from '@components/ui/skeleton'
import { toErrorDetail } from '@shared/utils/errorText'
import { Empty } from '@webview/blocks/Empty'
import { Alert } from '@webview/components/Alert'
import { Button } from '@webview/components/Button'
import type { WeiboDocsStatus } from './types'
import type { JSX } from 'react'

/** 骨架行数：贴近首屏可见条目数，避免加载完成后滚动高度突变 */
const SKELETON_ROW_KEYS = ['row-1', 'row-2', 'row-3']

interface WeiboListStateProps {
    status: WeiboDocsStatus
    error: string | null
    isFiltered: boolean
    onResetFilters: () => void
    onRetry: () => void
}

export function WeiboListState({
    status,
    error,
    isFiltered,
    onResetFilters,
    onRetry,
}: WeiboListStateProps): JSX.Element {
    if (status === 'loading') {
        return (
            <div role="status" aria-busy="true">
                <span className="sr-only">正在加载微博</span>
                <ItemGroup className="has-data-[size=sm]:gap-0">
                    {SKELETON_ROW_KEYS.map((rowKey) => (
                        <Item key={rowKey} size="sm" className="rounded-full py-1.5">
                            <ItemContent>
                                <Skeleton className="h-5 w-1/2" />
                            </ItemContent>
                        </Item>
                    ))}
                </ItemGroup>
            </div>
        )
    }

    if (status === 'error') {
        return (
            <Alert
                title="微博文档读取失败"
                description={toErrorDetail(error)}
                variant="destructive"
                callback={onRetry}
                actionText="重试"
                actionStatus="outline"
            />
        )
    }

    return (
        <Empty
            title={isFiltered ? '筛选无结果' : '暂无微博'}
            description={
                isFiltered ? '当前搜索条件下没有微博，清除后查看全部。' : '点击上方「添加微博」创建第一篇微博。'
            }
            icon={FileText}
            className="border px-3 py-4"
        >
            {isFiltered ? (
                <Button variant="outline" onClick={onResetFilters}>
                    清除条件
                </Button>
            ) : null}
        </Empty>
    )
}
