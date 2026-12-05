/**
 * 媒体模块的存储根路径折算：把绝对路径转成索引库使用的正斜杠相对路径。
 * 复用约定：root 由调用方显式传入，不隐式读取全局配置，便于单测与一次请求内统一口径；
 * 关键约束：越界路径（父目录、盘符）一律返回 null，调用方按外部文档处理。
 */
import * as path from 'node:path'
import type * as vscode from 'vscode'

/** 绝对路径转存储根相对路径：不在根内或路径非法时返回 null */
export function toRootRelativePath(root: vscode.Uri, absolutePath: string): string | null {
    const rootPath = path.resolve(root.fsPath)
    const relative = path.relative(rootPath, path.resolve(absolutePath))
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        return null
    }
    return relative.split(path.sep).join('/')
}
