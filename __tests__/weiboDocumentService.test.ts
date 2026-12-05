/**
 * 微博文档服务契约：列表必须返回与 weiboDoc/list 协议一致的 items 包裹结构。
 * 复用约定：读源码文本做结构断言，与 dashboardRouting 的既有静态检查同一手法，不启动 VS Code 宿主。
 * 关键约束：前端按 result.items 取列表，宿主若直接返回数组会让取值为 undefined 并在渲染期崩溃。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** 读取源文件文本：路径相对仓库根，测试在工作区根运行 */
function readSource(relativePath: string): string {
    return readFileSync(relativePath, 'utf8')
}

describe('微博文档服务契约', () => {
    it('列表返回类型与空返回都遵循 items 包裹结构', () => {
        const source = readSource('src/modules/weibo/app/weiboDocumentService.ts')
        expect(source).toContain('Promise<ListWeiboDocsResult>')
        expect(source).toContain('return { items: [] }')
        expect(source).toContain('return { items: items.sort(')
    })
})
