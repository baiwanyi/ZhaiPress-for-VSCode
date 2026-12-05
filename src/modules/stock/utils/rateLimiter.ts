/**
 * Unsplash 限流状态机：冷却窗口、小时窗口、最小间隔与服务端剩余额度集中管理。
 * 复用约定：只返回错误描述，不依赖 StockApiError，避免与客户端形成循环依赖；
 * 关键约束：guard 内同步原子占位后再等待，确保并发请求不会挤在同一时刻发出。
 */
import { getZhaiConfig } from '@modules/common/config'
import { RATE_WINDOW_MS } from '../constants'

/** 当前限流快照：页面页头与状态回执共用 */
export interface StockRateSnapshot {
    remaining: number | null
    cooldownUntil: string | null
}

/** 闸门未通过时的错误描述，由客户端转成带错误码的协议异常 */
export interface RateLimitViolation {
    code: 'rate-limited'
    message: string
}

/** 睡一段时间：最小间隔与退避共用 */
async function sleep(ms: number): Promise<void> {
    await new Promise<void>((resolve) => {
        setTimeout(resolve, ms)
    })
}

/** 冷却截止时刻转 ISO：非法值回落 null，避免状态接口抛 RangeError */
function toCooldownIso(timestamp: number): string | null {
    return Number.isFinite(timestamp) && timestamp > 0 && timestamp <= 8_640_000_000_000_000
        ? new Date(timestamp).toISOString()
        : null
}

export class RateLimiter {
    /** 最近一小时内的请求时刻 */
    private readonly stamps: number[] = []
    /** 冷却截止时刻（毫秒），0 表示未冷却 */
    private cooldownUntil = 0
    /** 服务端剩余额度 */
    private remaining: number | null = null
    /** 下一个可用请求时刻：guard 内同步占位 */
    private nextSlotAt = 0

    /** 当前限流快照：服务端剩余未知时用本地窗口估算兜底 */
    public getSnapshot(): StockRateSnapshot {
        const now = Date.now()
        this.trimWindow(now)
        const limit = getZhaiConfig().stockHourlyLimit
        const localRemaining = limit > 0 ? Math.max(0, limit - this.stamps.length) : null
        const remaining =
            this.remaining !== null && localRemaining !== null
                ? Math.min(this.remaining, localRemaining)
                : (this.remaining ?? localRemaining)
        return { remaining, cooldownUntil: toCooldownIso(this.cooldownUntil) }
    }

    /** 重置全部本地限流状态 */
    public reset(): void {
        this.stamps.length = 0
        this.cooldownUntil = 0
        this.remaining = null
        this.nextSlotAt = 0
    }

    /** 三道闸门：冷却 → 小时窗口 → 最小间隔；未通过时返回错误描述 */
    public async guard(): Promise<RateLimitViolation | null> {
        const now = Date.now()
        if (this.cooldownUntil > now) {
            const waitMinutes = Math.max(1, Math.ceil((this.cooldownUntil - now) / 60000))
            return {
                code: 'rate-limited',
                message: `Unsplash 接口限流中，请约 ${String(waitMinutes)} 分钟后再试`,
            }
        }
        this.trimWindow(now)
        const limit = getZhaiConfig().stockHourlyLimit
        if (limit > 0 && this.stamps.length >= limit) {
            const earliest = this.stamps[0] ?? now
            const waitMinutes = Math.max(1, Math.ceil((earliest + RATE_WINDOW_MS - now) / 60000))
            return {
                code: 'rate-limited',
                message: `本小时调用已达上限（${String(limit)} 次），请约 ${String(waitMinutes)} 分钟后再试或调高 zhai.stock.hourlyLimit`,
            }
        }
        const minInterval = Math.max(0, getZhaiConfig().stockMinIntervalMs)
        const slot = Math.max(now, this.nextSlotAt)
        this.nextSlotAt = slot + minInterval
        if (slot > now) {
            await sleep(slot - now)
        }
        return null
    }

    /** 记一次实际发出的请求，重试同样占用配额 */
    public noteRequest(): void {
        this.trimWindow(Date.now())
        this.stamps.push(Date.now())
    }

    /** 429 后进入冷却 */
    public markRateLimited(waitSeconds: number): void {
        this.cooldownUntil = Date.now() + waitSeconds * 1000
    }

    /** 服务端剩余额度：响应头未带时保留旧值 */
    public setRemaining(value: number | null): void {
        if (value !== null) {
            this.remaining = value
        }
    }

    /** 清理窗口内过期的时刻 */
    private trimWindow(now: number): void {
        while (this.stamps.length > 0 && now - (this.stamps[0] ?? now) > RATE_WINDOW_MS) {
            this.stamps.shift()
        }
    }
}
