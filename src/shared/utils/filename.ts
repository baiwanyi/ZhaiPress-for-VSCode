/**
 * 文件名片段校验：词库分类、词条、规则名与提示词文件名共用同一套安全口径。
 * 复用约定：控制字符判定与路径保留字符正则只在此定义，调用方只负责各自的错误文案；
 * 关键约束：拒绝上跳片段、路径分隔符、Windows 保留字符与控制字符，避免拼接出词库目录之外的路径。
 */

/** 路径保留字符：覆盖 Windows 禁用字符与正反向斜杠 */
const INVALID_NAME_PATTERN = /[\\/:*?"<>|]/u

/** 是否含控制字符：换行、制表等不可见字符会破坏 md 与文件名解析 */
export function hasControlChar(value: string): boolean {
    return [...value].some((char) => {
        const code = char.charCodeAt(0)
        return code < 0x20 || code === 0x7f
    })
}

/** 文件名片段是否安全：额外禁用片段由调用方传入（如词库标识分隔符 ::） */
export function isSafeFileNamePart(value: string, extraForbidden: readonly string[] = []): boolean {
    if (value === '.' || value === '..' || INVALID_NAME_PATTERN.test(value) || hasControlChar(value)) {
        return false
    }
    return extraForbidden.every((part) => !value.includes(part))
}
