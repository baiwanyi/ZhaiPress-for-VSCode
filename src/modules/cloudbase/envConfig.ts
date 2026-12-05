/**
 * 云开发 .env 配置：统一读取项目根 .env 中的环境 ID 与服务端 API Key。
 * 复用约定：读写逻辑集中在本模块，启用命令写入、设备鉴权与信息客户端读取共用同一份口径；
 * 路径以扩展目录为基准（开发态即项目根），与既有凭据读写保持一致。
 * 关键约束：envId 只从 .env 读取，不再写入 VSCode 设置；.env 含密钥，任何键值都不进日志与 Webview。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import * as vscode from 'vscode'

/** 解析 .env 路径：取扩展目录（开发态即项目根）下的 .env */
export function resolveCloudbaseEnvPath(extensionUri: vscode.Uri): string {
    return path.join(extensionUri.fsPath, '.env')
}

/** 读取 .env 键值：只认 KEY=VALUE 与 export KEY=VALUE 两种形态 */
export function readCloudbaseEnv(envPath: string): Map<string, string> {
    const values = new Map<string, string>()
    if (!existsSync(envPath)) return values
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/u)) {
        const matched = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/u.exec(line.trim())
        const key = matched?.[1]
        const value = matched?.[2]
        if (key !== undefined && value !== undefined) values.set(key, value)
    }
    return values
}

/** 写回 .env：只改指定键，不覆盖其它配置 */
export function writeCloudbaseEnv(envPath: string, values: Map<string, string>): void {
    const lines = existsSync(envPath)
        ? readFileSync(envPath, 'utf8').split(/\r?\n/u)
        : ['# CloudBase deployment configuration']
    const keys = new Set(values.keys())
    const output: string[] = []
    const seen = new Set<string>()
    for (const line of lines) {
        const matched = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=/u.exec(line.trim())
        const key = matched?.[1]
        if (key !== undefined && keys.has(key)) {
            if (!seen.has(key)) {
                output.push(`${key}=${values.get(key) ?? ''}`)
                seen.add(key)
            }
            continue
        }
        output.push(line)
    }
    for (const [key, value] of values) {
        if (!seen.has(key)) output.push(`${key}=${value}`)
    }
    writeFileSync(envPath, `${output.join('\n').replace(/\n{3,}/gu, '\n\n')}\n`, 'utf8')
}

/** 读取环境 ID：未配置时返回空串，由调用方决定静默跳过还是给出提示 */
export function readCloudbaseEnvId(extensionUri: vscode.Uri): string {
    return readCloudbaseEnv(resolveCloudbaseEnvPath(extensionUri)).get('CLOUDBASE_ENV_ID')?.trim() ?? ''
}

/** 读取服务端 API Key：用作配对码 HTTP 签发的调用凭据 */
export function readPairingCredential(context: vscode.ExtensionContext): string | null {
    const value = readCloudbaseEnv(resolveCloudbaseEnvPath(context.extensionUri)).get('CLOUDBASE_APIKEY')
    if (value === undefined || value.trim().length === 0) return null
    return value.trim()
}

/** 监听 .env 变化：创建、修改、删除三态都触发，供设备会话与公众号传输重建 */
export function watchCloudbaseEnv(context: vscode.ExtensionContext, onChange: () => void): vscode.Disposable {
    const envPath = resolveCloudbaseEnvPath(context.extensionUri)
    const watcher = vscode.workspace.createFileSystemWatcher(envPath)
    watcher.onDidCreate(onChange)
    watcher.onDidChange(onChange)
    watcher.onDidDelete(onChange)
    return watcher
}
