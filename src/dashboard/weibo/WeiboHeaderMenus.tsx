/**
 * 微博页头部菜单：搜索与打开既有微博面板。
 * 复用 @components/ui/input-group 的搜索框组合、@webview/components/AppPage 的 AppMenu 菜单槽位、
 * @webview/components/Button 的图标按钮；品牌图标取 layout 下的共用组件；搜索词由页面下发，本组件不持有状态。
 * 关键约束：清空搜索后把焦点交回输入框，便于连续输入；
 * 微博面板入口仍走既有 weibo/open 协议，与仪表盘页内路由互不影响。
 */
import { Search, X } from 'lucide-react'
import { useRef, type JSX } from 'react'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@components/ui/input-group'
import { AppMenu } from '@webview/components/AppPage'
import { Button } from '@webview/components/Button'
import type { WeiboSearchState } from './types'
import { WeiboIcon } from '../layout/WeiboIcon'

/** 搜索框文案：占位与可读名共用，避免两处措辞漂移 */
const SEARCH_LABEL = '搜索微博'

/** 关键词长度上限：本地过滤不接受误粘贴的超长文本 */
const SEARCH_QUERY_MAX_LENGTH = 100

interface WeiboHeaderMenusProps {
    search: WeiboSearchState
    onOpenWeiboPage: () => void
}

export function WeiboHeaderMenus({ search, onOpenWeiboPage }: WeiboHeaderMenusProps): JSX.Element {
    /** 输入框引用：清空后把焦点交回这里，键盘触发时按钮会一直持着焦点 */
    const inputRef = useRef<HTMLInputElement>(null)

    return (
        <AppMenu className="min-h-8">
            <InputGroup className="flex-1 rounded-full">
                <InputGroupAddon align="inline-start">
                    <Search />
                </InputGroupAddon>
                <InputGroupInput
                    ref={inputRef}
                    value={search.query}
                    placeholder={SEARCH_LABEL}
                    aria-label={SEARCH_LABEL}
                    maxLength={SEARCH_QUERY_MAX_LENGTH}
                    onChange={(event) => search.changeQuery(event.target.value)}
                />
                {search.query.length > 0 ? (
                    <InputGroupAddon align="inline-end">
                        <InputGroupButton
                            size="icon-xs"
                            aria-label="清空搜索"
                            onMouseDown={(event) => {
                                event.preventDefault()
                            }}
                            onClick={() => {
                                search.clear()
                                inputRef.current?.focus()
                            }}
                        >
                            <X />
                        </InputGroupButton>
                    </InputGroupAddon>
                ) : null}
            </InputGroup>
            <Button
                size="icon"
                variant="outline"
                tooltip="打开微博页面"
                aria-label="打开微博页面"
                onClick={onOpenWeiboPage}
            >
                <WeiboIcon />
            </Button>
        </AppMenu>
    )
}
