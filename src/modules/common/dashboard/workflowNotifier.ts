/**
 * 工作流通知接口：把仪表盘对工作流面板的命令与状态同步收敛为一组语义化方法。
 * 复用约定：provider 只依赖本接口，具体实现由扩展入口基于 WorkflowRouter 与宿主命令构造；
 * 关键约束：打开文档后必须立即同步归属，不等编辑器事件，避免与后续请求抢时序。
 */

/** 仪表盘对工作流侧的全部通知能力 */
export interface WorkflowNotifier {
    /** 打开文档后同步当前归属 */
    syncFromEditor(): void
    /** 选定作品目录 */
    selectProject(dirPath: string): void
    /** 清除当前作品选定 */
    clearProject(): void
    /** 打开工作流页并跳转模块与分区 */
    open(module: string, section?: string): Promise<void>
    /** 只选定模块、不聚焦面板 */
    selectModule(module: string): Promise<void>
}
