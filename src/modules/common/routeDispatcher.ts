/**
 * 前缀路由分发：按方法名匹配已注入的路由处理器，未命中时统一抛出协议错误。
 * 复用约定：各调用方以闭包封装自己的回调差异（URI 转换、进度回投、后置同步），本模块只做匹配与遍历；
 * 关键约束：路由未就绪由调用方在闭包内显式报错，不静默返回空结果，避免前端误判为业务数据为空。
 */

/** 一条前缀路由：matches 判定方法归属，handle 执行实际分发 */
export interface PrefixRoute {
    matches(method: string): boolean
    handle(method: string, payload: unknown): Promise<unknown>
}

/** 按声明顺序匹配路由：首个命中的处理器胜出，全部未命中时抛出未知方法错误 */
export async function dispatchByPrefix(
    method: string,
    payload: unknown,
    routes: readonly PrefixRoute[],
): Promise<unknown> {
    for (const route of routes) {
        if (route.matches(method)) {
            return route.handle(method, payload)
        }
    }
    throw new Error(`未知的协议方法：${method}`)
}
