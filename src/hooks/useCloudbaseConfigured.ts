/**
 * 云开发配置状态：向宿主拉取一次 .env 接入事实，供仪表盘与工作流按是否配置云开发环境决定入口显隐。
 * 复用 @shared/utils/bridge 的 request 与 CloudbaseStatusPayload 契约，判定口径与云开发卡片控制器一致。
 * 关键约束：null 表示尚未确认，调用方先收起入口，避免未配置时闪出云开发功能；
 * 请求失败按未配置处理，本 Hook 只读状态、不发起启用或修复动作。
 */
'use client'

import { useEffect, useState } from 'react'
import type { CloudbaseStatusPayload } from '@shared/types/cloudbase'
import { request } from '@shared/utils/bridge'

/** 云开发是否已配置：null 为尚未从宿主确认 */
export function useCloudbaseConfigured(): boolean | null {
    const [isConfigured, setIsConfigured] = useState<boolean | null>(null)

    useEffect(() => {
        let isDisposed = false
        void request<CloudbaseStatusPayload>('cloudbase/status')
            .then((status) => {
                if (!isDisposed) {
                    setIsConfigured(status.envConfigured)
                }
            })
            .catch(() => {
                if (!isDisposed) {
                    setIsConfigured(false)
                }
            })
        return (): void => {
            isDisposed = true
        }
    }, [])

    return isConfigured
}
