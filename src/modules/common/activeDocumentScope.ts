/**
 * 活跃文档归属快照：把「当前文档 → 存储根相对路径 → 索引回查 → 模块与作品归属」串成一次计算。
 * 复用约定：索引查询统一走 findIndexedFile，作品判定统一走 hasProjectFiles，两个消费方按字段各取所需；
 * 关键约束：相对路径解析依赖调用方给出的 Uri 解析器，严格活跃编辑器与标签页回落两种口径由调用方决定；
 * 索引未收录时 indexedPath 为 null，调用方可按业务自行兜底（如公众号批次文档按路径跟随）。
 */
import { PRESS_MODULE_DIR } from '@modules/common/projectPath'
import { getActiveDocument } from '@modules/editor/activeDocument'
import { hasProjectFiles } from '@modules/press/projectRepository'
import { findIndexedFile } from './db/indexRepository'
import type { IndexService } from './indexer/indexService'
import type Database from 'better-sqlite3'
import type * as vscode from 'vscode'

/** 活跃文档归属快照 */
export interface ActiveDocumentScope {
    /** 存储根相对路径，无 Uri 时为 null */
    relativePath: string | null
    /** 索引库登记的路径，未收录时为 null */
    indexedPath: string | null
    /** 是否存在活跃文档 */
    hasEditor: boolean
    /** 相对路径的一级目录 */
    moduleKey: string | null
    /** 当前文档所属且在索引中登记的作品目录 */
    projectDirPath: string | null
}

/**
 * 读取活跃文档归属：Uri 由调用方解析，索引查询与作品判定只做一次。
 * 关键约束：作品目录仅认一级目录 press 且二级段非空，并须在索引库登记，避免把面板带到不存在的详情页。
 */
export function readActiveDocumentScope(
    db: Database.Database,
    indexService: IndexService,
    resolveUri: () => vscode.Uri | null = () => getActiveDocument()?.uri ?? null,
): ActiveDocumentScope {
    const uri = resolveUri()
    if (uri === null) {
        return { relativePath: null, indexedPath: null, hasEditor: false, moduleKey: null, projectDirPath: null }
    }
    const relativePath = indexService.toRelativePath(uri)
    const indexed = findIndexedFile(db, relativePath)
    const [moduleKey, projectName] = relativePath.split('/')
    const dirPath = moduleKey === PRESS_MODULE_DIR && projectName !== undefined && projectName !== ''
        ? `${PRESS_MODULE_DIR}/${projectName}`
        : null
    return {
        relativePath,
        indexedPath: indexed?.path ?? null,
        hasEditor: true,
        moduleKey: moduleKey ?? null,
        projectDirPath: dirPath === null || !hasProjectFiles(db, dirPath) ? null : dirPath,
    }
}
