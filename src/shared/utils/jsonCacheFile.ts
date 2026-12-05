/**
 * JSON 缓存落盘：原子写与串行队列，供多个模块的内存缓存共用一份口径。
 * 复用约定：目标 Uri 由调用方给出，工具只负责 .part 写入、rename 与队列编排，不参与解析或过期策略；
 * 关键约束：单次写入失败只影响本次任务，队列自身吞掉异常保证后续任务仍可执行。
 */
import * as vscode from 'vscode'

/** 原子写 JSON：先写同目录 .part 再覆盖改名，避免中断留下半个文件 */
export async function writeJsonAtomic(target: vscode.Uri, value: unknown): Promise<void> {
    const directory = vscode.Uri.joinPath(target, '..')
    const fileName = target.path.split('/').pop() ?? 'cache.json'
    const temp = vscode.Uri.joinPath(directory, `${fileName}.part`)
    await vscode.workspace.fs.createDirectory(directory)
    await vscode.workspace.fs.writeFile(temp, new TextEncoder().encode(JSON.stringify(value)))
    await vscode.workspace.fs.rename(temp, target, { overwrite: true })
}

/** 创建串行写队列：同一队列内的任务依次执行，前一个失败不影响后一个 */
export function createWriteQueue(): <T>(task: () => Promise<T>) => Promise<T> {
    let queue: Promise<void> = Promise.resolve()
    return <T>(task: () => Promise<T>): Promise<T> => {
        const current = queue.then(task, task)
        queue = current.then(
            () => undefined,
            () => undefined,
        )
        return current
    }
}
