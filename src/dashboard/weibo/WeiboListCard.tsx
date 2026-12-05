/**
 * 微博文档卡片：标题、修改时间与完整 Markdown 正文。
 * 复用 @components/ui/card 的外壳、@shared/markdown/render/web/Markdown 的渲染入口
 * 与 shared/utils/format 的时间口径，文档快照类型取 shared/types/weiboDoc。
 * 关键约束：正文以完整 Markdown 原文渲染，不在卡片内截断；点击卡片在编辑器打开原文件，
 * 正文编辑不在卡片内进行；原始 HTML 由 Markdown 组件统一拒绝，不额外接 rehype-raw。
 */
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card'
import { Markdown } from '@shared/markdown/render/web/Markdown'
import type { WeiboDocItem } from '@shared/types/weiboDoc'
import { formatDateTime } from '@shared/utils/format'
import type { JSX } from 'react'

interface WeiboListCardProps {
    item: WeiboDocItem
    onOpen: () => void
}

export function WeiboListCard({ item, onOpen }: WeiboListCardProps): JSX.Element {
    return (
        <Card size="sm" className="cursor-pointer" onClick={onOpen}>
            <CardHeader className="min-h-8 items-center px-3">
                <CardTitle className="truncate text-sm font-medium">{item.title}</CardTitle>
                <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDateTime(new Date(item.mtime).toISOString())}
                </span>
            </CardHeader>
            <CardContent className="px-3 text-sm">
                <Markdown content={item.markdown} />
            </CardContent>
        </Card>
    )
}
