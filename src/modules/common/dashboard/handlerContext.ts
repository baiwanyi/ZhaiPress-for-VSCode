/**
 * 领域处理器上下文：承载一次请求所需的依赖与回投能力。
 * 复用约定：所有领域处理器共享同一上下文类型，provider 在分发请求时按当前 view 构造；
 * 关键约束：post 与 toWebviewUri 均绑定当前面板，禁止跨请求缓存，避免广播投到已销毁的 view。
 */
import type { HostToWebviewMessage } from '@shared/types/messages'
import type { NoteActiveState } from '@shared/types/note'
import type { PressActiveState } from '@shared/types/press'
import type { DashboardDependencies } from './dependencies'
import type * as vscode from 'vscode'

/** 领域处理器共享上下文 */
export interface HandlerContext {
    deps: DashboardDependencies
    post(message: HostToWebviewMessage): void
    toWebviewUri(uri: vscode.Uri): string
    notifyPressWorkspaceChanged(dirPath: string): void
    buildActiveNote(): NoteActiveState
    buildActivePressProject(): PressActiveState
}
