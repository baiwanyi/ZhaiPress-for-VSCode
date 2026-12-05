/**
 * config 单元测试：覆盖存储根解析的容错分支与索引缓存目录的解析规则。
 * 重点验证：盘符正斜杠写法被规范为反斜杠（否则 Uri.file 会产出被 workspace.fs 拒绝的相对路径），
 * 盘符统一小写（webview 的 localResourceRoots 逐字符比对，大小写不一致会让预览图请求被判 401）；
 * 未配置时回退到用户主目录下的 .zhai。
 */
import * as os from 'node:os'
import * as path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetWorkspaceState, setConfigValue } from './stubs/vscode'
import { resolveStorageRoot } from '../src/modules/common/config'

/** 按实现对盘符的处理口径小写首字符：非盘符路径原样返回 */
function lowerDrive(targetPath: string): string {
    return targetPath.replace(/^[A-Za-z]:/, (drive) => drive.toLowerCase())
}

beforeEach(() => {
    resetWorkspaceState()
})

describe('resolveStorageRoot', () => {
    it('盘符正斜杠写法规范为反斜杠', () => {
        setConfigValue('storage.rootPath', 'd:/vault')
        expect(resolveStorageRoot().fsPath).toBe('d:\\vault')
    })

    it('盘符反斜杠写法只统一盘符大小写，反斜杠保持', () => {
        setConfigValue('storage.rootPath', 'D:\\vault')
        expect(resolveStorageRoot().fsPath).toBe('d:\\vault')
    })

    it('去除首尾空格后再规范化', () => {
        setConfigValue('storage.rootPath', '  d:/notes/vault  ')
        expect(resolveStorageRoot().fsPath).toBe('d:\\notes\\vault')
    })

    it('非盘符路径（如 UNC）保持原样，不破坏 authority 解析', () => {
        setConfigValue('storage.rootPath', '//server/share')
        expect(resolveStorageRoot().fsPath).toBe('//server/share')
    })

    it('未配置时回退到用户主目录下的 .zhai，盘符同样小写', () => {
        expect(resolveStorageRoot().fsPath).toBe(lowerDrive(path.join(os.homedir(), '.zhai')))
    })
})
