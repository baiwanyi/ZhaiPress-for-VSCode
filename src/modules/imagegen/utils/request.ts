/**
 * 出图请求的归属校验：把「图片类别 + 作品上下文 + 角色/条目标识」折算为落盘归属字段。
 * 复用约定：条目分类与人物卡页共用同一份收窄口径，标识形态由本模块统一校验；
 * 关键约束：角色图只允许角色归属、条目图只允许条目归属、普通图不得携带归属，无作品上下文时只能出普通图。
 */
import type { ImageGenerateKind } from '@shared/types/imageGenerate'
import type { PressLoreKind } from '@shared/types/press'

/** 出图归属字段：与媒体索引的出处字段一一对应 */
export interface ImageOwnership {
    characterId: string | null
    characterName: string | null
    loreKind: PressLoreKind | null
    loreId: string | null
    loreName: string | null
}

/** 条目分类收窄：缺省与非法值一律按 null 处理 */
export function parseLoreKind(value: unknown): PressLoreKind | null {
    return value === 'faction' || value === 'place' || value === 'item' ? value : null
}

/**
 * 归属校验与折算：标识不符合类别要求时整条拒绝，避免把出处写进错误的媒体字段。
 */
export function normalizeOwnership(
    kind: ImageGenerateKind,
    dirPath: string | null,
    raw: {
        characterId: string
        loreId: string
        loreKind: PressLoreKind | null
        characterName: string | null
        loreName: string | null
    },
): ImageOwnership {
    if (dirPath === null && kind !== 'photo') {
        throw new Error('非作品文档下只能生成普通图片')
    }
    const { characterId, loreId, loreKind, characterName, loreName } = raw
    if (kind === 'portrait') {
        if (!/^\d{8}$/u.test(characterId)) {
            throw new Error('角色图缺少合法的角色标识')
        }
        if (loreId.length > 0 || loreKind !== null) {
            throw new Error('角色图不应携带条目归属')
        }
        return { characterId, characterName, loreKind: null, loreId: null, loreName: null }
    }
    if (kind === 'lore') {
        if (!/^\d{8}$/u.test(loreId)) {
            throw new Error('条目图缺少合法的条目标识')
        }
        if (loreKind === null) {
            throw new Error('条目图缺少合法的条目分类')
        }
        if (characterId.length > 0) {
            throw new Error('条目图不应携带角色标识')
        }
        return { characterId: null, characterName: null, loreKind, loreId, loreName }
    }
    if (characterId.length > 0 || loreId.length > 0 || loreKind !== null) {
        throw new Error('普通图片不应携带归属标识')
    }
    return { characterId: null, characterName: null, loreKind: null, loreId: null, loreName: null }
}
