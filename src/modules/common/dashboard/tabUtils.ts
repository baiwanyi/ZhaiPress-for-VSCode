/**
 * 标签页匹配工具：把索引库相对路径折算为存储根下的绝对 Uri，再找出指向这些文件的标签页。
 * 复用约定：路径一律走 buildStorageUri 构造，文件系统路径统一小写比较以兼容 Windows 盘符差异；
 * 关键约束：只匹配普通文本、富文本与差异视图三类标签，差异视图按修改后的文件归属判定。
 */
import * as vscode from 'vscode'
import { buildStorageUri } from '../storagePath'

/** 按索引路径集合找出打开的标签页：差异视图以 modified 一侧的路径为准 */
export function findTabsForPaths(indexPaths: readonly string[], root: vscode.Uri): vscode.Tab[] {
    const targets = new Set(
        indexPaths.map((indexPath) => buildStorageUri(root, indexPath.split('/')).fsPath.toLowerCase()),
    )
    return vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => {
        const input = tab.input
        if (input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom) {
            return targets.has(input.uri.fsPath.toLowerCase())
        }
        if (input instanceof vscode.TabInputTextDiff) {
            return targets.has(input.modified.fsPath.toLowerCase())
        }
        return false
    })
}
