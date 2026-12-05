/**
 * 微博文档本地过滤：按标题与正文匹配关键词，列表一次下发后不再向宿主发搜索请求。
 * 复用约定：入参与返回值均取 @shared/types/weiboDoc 的文档快照，保持前后端口径一致。
 * 关键约束：关键词按空白收拢并忽略大小写，空关键词原样返回入参数组，不制造新副本。
 */
import type { WeiboDocItem } from '@shared/types/weiboDoc'

/** 按标题或正文过滤微博文档 */
export function filterWeiboDocs(items: WeiboDocItem[], query: string): WeiboDocItem[] {
    const keyword = query.trim().toLowerCase()
    if (keyword.length === 0) {
        return items
    }
    return items.filter(
        (item) => item.title.toLowerCase().includes(keyword) || item.markdown.toLowerCase().includes(keyword),
    )
}
