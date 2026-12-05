/**
 * 云开发 .env 配置用例：覆盖环境 ID 与服务端 API Key 的读取，以及写回时保留其它键。
 * 复用约定：直接用 node:fs 在临时目录构造真实 .env，不依赖 vscode 桩的内存文件系统。
 * 关键约束：envId 与凭据都只从 .env 取；写回只覆盖指定键，不丢其它配置。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as vscode from 'vscode'
import { readCloudbaseEnv, readCloudbaseEnvId, readPairingCredential, writeCloudbaseEnv } from '@modules/cloudbase/envConfig'

/** 临时扩展目录：每个用例独立，避免相互污染 */
let extensionRoot: string
let envPath: string
let extensionUri: vscode.Uri

beforeEach(() => {
    extensionRoot = mkdtempSync(path.join(tmpdir(), 'zhai-env-'))
    envPath = path.join(extensionRoot, '.env')
    extensionUri = vscode.Uri.file(extensionRoot)
})

afterEach(() => {
    rmSync(extensionRoot, { recursive: true, force: true })
})

describe('云开发 .env 读取', () => {
    it('从 CLOUDBASE_ENV_ID 读取环境 ID 并去掉首尾空白', () => {
        writeFileSync(envPath, 'CLOUDBASE_ENV_ID=  my-env-123  \n', 'utf8')
        expect(readCloudbaseEnvId(extensionUri)).toBe('my-env-123')
    })

    it('未配置 CLOUDBASE_ENV_ID 时返回空串', () => {
        writeFileSync(envPath, 'CLOUDBASE_APIKEY=key\n', 'utf8')
        expect(readCloudbaseEnvId(extensionUri)).toBe('')
    })

    it('读取服务端 API Key 并去掉首尾空白', () => {
        writeFileSync(envPath, 'CLOUDBASE_APIKEY=  secret-key  \n', 'utf8')
        expect(readPairingCredential({ extensionUri } as vscode.ExtensionContext)).toBe('secret-key')
    })

    it('读取时兼容 export 前缀', () => {
        writeFileSync(envPath, 'export CLOUDBASE_ENV_ID=env-from-export\n', 'utf8')
        expect(readCloudbaseEnvId(extensionUri)).toBe('env-from-export')
    })
})

describe('云开发 .env 写回', () => {
    it('只改指定键，保留其它配置', () => {
        writeFileSync(envPath, 'CLOUDBASE_ENV_ID=old\nOTHER=value\n', 'utf8')
        const values = readCloudbaseEnv(envPath)
        values.set('CLOUDBASE_ENV_ID', 'new')
        writeCloudbaseEnv(envPath, values)
        expect(readFileSync(envPath, 'utf8')).toContain('CLOUDBASE_ENV_ID=new')
        expect(readFileSync(envPath, 'utf8')).toContain('OTHER=value')
    })

    it('新增不存在的键', () => {
        const values = readCloudbaseEnv(envPath)
        values.set('CLOUDBASE_ENV_ID', 'fresh')
        writeCloudbaseEnv(envPath, values)
        expect(readCloudbaseEnvId(extensionUri)).toBe('fresh')
    })
})
