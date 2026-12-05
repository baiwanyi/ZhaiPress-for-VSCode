/**
 * 作品索引守卫：在操作作品目录前统一校验该作品已在索引库登记。
 * 复用约定：判定口径交给 projectRepository 的 hasProjectFiles，本模块只负责把否定结果转成带动作名的错误；
 * 关键约束：不采信前端传入的路径形态，未登记目录直接拒绝，避免向任意目录写入或搬移文件。
 */
import { hasProjectFiles } from './projectRepository'
import type Database from 'better-sqlite3'

/** 断言作品已在索引库登记：未登记时抛出含具体动作的错误，供 Webview 展示 */
export function assertPressProjectIndexed(db: Database.Database, dirPath: string, action: string): void {
    if (!hasProjectFiles(db, dirPath)) {
        throw new Error(`作品不在索引中，无法${action}：${dirPath}`)
    }
}
