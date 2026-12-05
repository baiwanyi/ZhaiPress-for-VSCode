/**
 * 微博文档动作：新建微博文档、打开写作文件，以及打开既有微博面板。
 * 复用 core/actionRunner 的失败提示基础设施与 shared/types/weiboDoc 的协议常量。
 * 关键约束：新建占用在途态避免重复提交，成功才刷新列表并提示；打开文档与打开微博面板不占在途态；
 * 微博面板仍走既有 weibo/open 方法，保持编辑区独立面板的打开语义不变。
 */
import { useCallback, useState } from 'react'
import type { CreatedWeiboDoc } from '@shared/types/weiboDoc'
import { WEIBO_DOC_METHODS } from '@shared/types/weiboDoc'
import { toastSuccess } from '@webview/components/Toast'
import { callHostRequest } from '../../core/actionRunner'

export interface WeiboDocActionsState {
    isCreating: boolean
    create: () => Promise<CreatedWeiboDoc | null>
    open: (path: string) => Promise<void>
    openWeiboPage: () => Promise<void>
}

export function useWeiboDocActions(onCompleted: () => Promise<void>): WeiboDocActionsState {
    const [isCreating, setIsCreating] = useState(false)

    const create = useCallback(async (): Promise<CreatedWeiboDoc | null> => {
        setIsCreating(true)
        try {
            const created = await callHostRequest<CreatedWeiboDoc>(WEIBO_DOC_METHODS.create)
            if (created === null) {
                return null
            }
            await onCompleted()
            toastSuccess(`已创建微博：${created.title}`)
            return created
        } finally {
            setIsCreating(false)
        }
    }, [onCompleted])

    const open = useCallback(async (path: string): Promise<void> => {
        await callHostRequest(WEIBO_DOC_METHODS.open, { path })
    }, [])

    const openWeiboPage = useCallback(async (): Promise<void> => {
        await callHostRequest('weibo/open')
    }, [])

    return { isCreating, create, open, openWeiboPage }
}
