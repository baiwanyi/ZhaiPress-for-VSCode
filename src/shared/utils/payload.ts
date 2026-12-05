/**
 * 宿主协议入参收窄：各模块协议方法共用同一份对象判定，避免每个服务各写一遍。
 * 复用约定：只判断「非 null 对象」，字段级校验仍由各模块自行负责；
 * 关键约束：非对象入参一律抛带方法名的错误，便于定位是哪个协议方法收到了脏载荷。
 */

/** 收窄协议载荷：非对象或 null 一律拒绝，合法时返回普通对象字典 */
export function readMethodPayload(payload: unknown, method: string): Record<string, unknown> {
    if (typeof payload !== 'object' || payload === null) {
        throw new Error(`${method} 缺少参数`)
    }
    return payload as Record<string, unknown>
}
