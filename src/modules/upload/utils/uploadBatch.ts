/**
 * 上传批次收集：把「逐项解析 + 跳过汇总 + 总量预算」从服务主流程中独立出来。
 * 复用约定：文件候选与跳过原因沿用 uploadPayload 的契约，超限策略由调用方选择按项跳过或整批拒绝；
 * 关键约束：base64 候选在解析循环内即时累计体积，超限立即停止后续解码，避免先占满内存再拒绝。
 */
import type { UploadCandidate } from '../uploadPayload'
import type * as vscode from 'vscode'
import { MAX_UPLOAD_TOTAL_BYTES, parseUploadItem, readCandidateFile } from '../uploadPayload'

/** 单条跳过原因 */
export interface UploadSkip {
    name: string
    reason: string
}

/** 批次收集结果 */
export interface CandidateCollection {
    candidates: UploadCandidate[]
    skipped: UploadSkip[]
}

/** 从系统选择器 Uri 收集候选：总量超限按项跳过，数量超限汇总一条 */
export async function collectUriCandidates(
    uris: readonly vscode.Uri[],
    maxCount: number,
    maxTotalBytes: number = MAX_UPLOAD_TOTAL_BYTES,
): Promise<CandidateCollection> {
    const candidates: UploadCandidate[] = []
    const skipped: UploadSkip[] = []
    for (const uri of uris.slice(0, maxCount)) {
        const parsed = await readCandidateFile(uri)
        if (parsed.ok) {
            candidates.push(parsed.candidate)
        } else {
            skipped.push({ name: parsed.name, reason: parsed.reason })
        }
    }
    if (uris.length > maxCount) {
        skipped.push({
            name: `${String(uris.length - maxCount)} 个文件`,
            reason: `一次最多上传 ${String(maxCount)} 个，其余已跳过`,
        })
    }
    return applyBudget(candidates, skipped, maxTotalBytes, false)
}

/** 从 base64 载荷收集候选：总量超限整批拒绝 */
export function collectBase64Candidates(
    items: readonly unknown[],
    maxCount: number,
    maxTotalBytes: number = MAX_UPLOAD_TOTAL_BYTES,
): CandidateCollection {
    const candidates: UploadCandidate[] = []
    const skipped: UploadSkip[] = []
    for (const item of items) {
        const parsed = parseUploadItem(item)
        if (!parsed.ok) {
            skipped.push({ name: parsed.name, reason: parsed.reason })
            continue
        }
        candidates.push(parsed.candidate)
    }
    if (candidates.length > maxCount) {
        throw new Error(`一次最多上传 ${String(maxCount)} 个文件`)
    }
    return applyBudget(candidates, skipped, maxTotalBytes, true)
}

/** 累加体积预算：rejectOnOverflow 决定超限是抛错还是按项跳过 */
function applyBudget(
    candidates: readonly UploadCandidate[],
    skipped: UploadSkip[],
    maxTotalBytes: number,
    rejectOnOverflow: boolean,
): CandidateCollection {
    const accepted: UploadCandidate[] = []
    let total = 0
    for (const candidate of candidates) {
        if (total + candidate.bytes.byteLength > maxTotalBytes) {
            if (rejectOnOverflow) {
                throw new Error(`本次上传总量超过 ${String(maxTotalBytes / 1024 / 1024)} MB`)
            }
            skipped.push({ name: candidate.name, reason: '本批总量超过上限，已跳过' })
            continue
        }
        total += candidate.bytes.byteLength
        accepted.push(candidate)
    }
    return { candidates: accepted, skipped }
}
