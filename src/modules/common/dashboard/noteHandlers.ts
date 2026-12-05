/**
 * 笔记领域处理器：统计快照、笔记置顶/打开/删除/新建、笔记本增删改与置顶排序、笔记搜索与下钻、回收站读写。
 * 复用约定：所有入参先经 shared 守卫收窄，路径类操作先经索引库回查再触达文件系统；
 * 关键约束：置顶与偏好只写真实存在的实体，批量删除按条独立处理且不阻断其余条目，
 * 删除后收敛索引与置顶并关闭失效标签；打开与新建后经工作流通知器立即同步归属。
 */
import * as vscode from 'vscode'
import { createNotebook, deleteNotebook, listNotebooks, renameNotebook } from '@modules/note/notebookService'
import {
    assertNoteSaved,
    assertRemovableNote,
    createAndOpenNote,
    isNoteExisting,
    openNoteByPath,
} from '@modules/note/noteService'
import { moveNoteToTrash } from '@modules/note/noteTrash'
import type { DashboardStats } from '@shared/types/dashboard'
import type {
    CreateNoteRequest,
    CreatedNote,
    DeleteNotesResult,
    NoteDeleteFailure,
    OpenNoteResult,
    PinNotesResult,
    SearchNotesResult,
} from '@shared/types/note'
import {
    isCreateNoteRequest,
    isDeleteNotesRequest,
    isOpenNoteRequest,
    isPinNotesRequest,
    isSearchNotesRequest,
} from '@shared/types/note'
import type {
    CreateNotebookResult,
    DeleteNotebookResult,
    ListNotebookNotesResult,
    PinNotebooksResult,
    RenameNotebookResult,
    SetNotebookOpenResult,
    SetNotebookSortResult,
} from '@shared/types/notebook'
import {
    isCreateNotebookRequest,
    isDeleteNotebookRequest,
    isListNotebookNotesRequest,
    isPinNotebooksRequest,
    isRenameNotebookRequest,
    isSetNotebookOpenRequest,
    isSetNotebookSortRequest,
} from '@shared/types/notebook'
import type { TrashClearResult, TrashListResult, TrashPurgeResult, TrashRestoreResult } from '@shared/types/trash'
import { isTrashClearRequest, isTrashPurgeRequest, isTrashRestoreRequest } from '@shared/types/trash'
import { findTabsForPaths } from './tabUtils'
import type { HandlerContext } from './handlerContext'
import { resolveStorageRoot } from '../config'
import {
    UNCLASSIFIED_NOTEBOOK_ID,
    aggregateFileStats,
    listFilesByPaths,
    listNotesByNotebook,
    listRecentFiles,
    listRowsWithPinnedFirst,
    mergePinnedFiles,
    RECENT_LIMIT,
    searchNotes,
    toNotebookId,
} from '../db/statsRepository'
import { logger } from '../logger'
import { buildStorageUri } from '../storagePath'

/** 笔记领域处理器 */
export class NoteHandlers {
    public constructor(private readonly ctx: HandlerContext) {}

    /** 组装统计快照：偏好与置顶只读一次并贯穿扫盘、自愈与标注 */
    public async buildStats(): Promise<DashboardStats> {
        const { db, indexService, pins, notebookStore } = this.ctx.deps
        const status = indexService.getStatus()
        const pinnedPaths = pins.list()
        // 多取置顶项数量：置顶项可能同时命中最近更新，多取的额度用于抵消这部分重复占位
        const recent = listRecentFiles(db, RECENT_LIMIT + pinnedPaths.length)
        const aggregate = aggregateFileStats(db)
        const pinnedIds = notebookStore.listPinned()
        const prefs = notebookStore.readPrefs()
        const scanned = await listNotebooks(aggregate.notebookStats, prefs, pinnedIds)
        const healed = await notebookStore.prune(new Set(scanned.map((notebook) => notebook.id)), prefs, pinnedIds)
        const healedPinned = new Set(healed.pinned)
        return {
            indexedCount: aggregate.indexedCount,
            totalWords: aggregate.totalWords,
            tagCount: aggregate.tagCount,
            moduleStats: aggregate.moduleStats,
            recentFiles: mergePinnedFiles(listFilesByPaths(db, pinnedPaths), recent, RECENT_LIMIT),
            notebooks: scanned.map((notebook) => ({
                ...notebook,
                isPinned: healedPinned.has(notebook.id),
                isDefault: healed.prefs.defaultId === notebook.id,
            })),
            notebookPrefs: healed.prefs,
            lastBuiltAt: status.lastBuiltAt,
            isRebuilding: status.isRebuilding,
        }
    }

    /** 批量设置置顶：路径先经索引库校验，仅写入真实存在的笔记 */
    public async setPinned(payload: unknown): Promise<PinNotesResult> {
        if (!isPinNotesRequest(payload)) {
            throw new Error('note/pin 参数非法：paths 须为字符串数组，isPinned 须为布尔值')
        }
        const { db, pins } = this.ctx.deps
        const known = new Set(listFilesByPaths(db, payload.paths).map((file) => file.path))
        const accepted = payload.paths.filter((path) => known.has(path))
        const pinnedPaths = await pins.setPinned(accepted, payload.isPinned)
        logger.info(`置顶状态更新：${payload.isPinned ? '置顶' : '取消置顶'} ${accepted.length} 项`)
        return { pinnedPaths }
    }

    /** 打开笔记：仅接受索引库登记的笔记路径 */
    public async openNote(payload: unknown): Promise<OpenNoteResult> {
        if (!isOpenNoteRequest(payload)) {
            throw new Error('note/open 参数非法：path 须为非空字符串')
        }
        const [target] = listFilesByPaths(this.ctx.deps.db, [payload.path])
        if (target === undefined) {
            throw new Error(`笔记不在索引中，无法打开：${payload.path}`)
        }
        await openNoteByPath(target.path)
        this.ctx.deps.workflowNotifier.syncFromEditor()
        return { opened: true }
    }

    /** 批量删除笔记：逐条独立处理，单条失败不阻断其余条目 */
    public async trashNotes(payload: unknown): Promise<DeleteNotesResult> {
        if (!isDeleteNotesRequest(payload)) {
            throw new Error('note/delete 参数非法：paths 须为非空字符串数组')
        }
        const { db, trashStore, indexService, pins } = this.ctx.deps
        const targets = [...new Set(payload.paths)]
        const indexed = new Map(listFilesByPaths(db, targets).map((file) => [file.path, file]))
        const trashedPaths: string[] = []
        const failures: NoteDeleteFailure[] = []
        for (const target of targets) {
            const known = indexed.get(target)
            if (known === undefined) {
                failures.push({ path: target, message: `笔记不在索引中，无法删除：${target}` })
                continue
            }
            try {
                const segments = assertRemovableNote(target)
                const uri = buildStorageUri(resolveStorageRoot(), segments)
                if (!(await isNoteExisting(target))) {
                    throw new Error(`笔记文件不存在，可能已被移除：${target}`)
                }
                assertNoteSaved(uri, target)
                const notebookId = toNotebookId(target)
                await moveNoteToTrash(trashStore, {
                    indexPath: target,
                    notebookId,
                    notebookName: notebookId.split('/')[1] ?? notebookId,
                    title: known.title,
                })
                indexService.removeFile(target)
                trashedPaths.push(target)
            } catch (cause) {
                failures.push({ path: target, message: cause instanceof Error ? cause.message : String(cause) })
            }
        }
        if (trashedPaths.length > 0) {
            await pins.setPinned(trashedPaths, false)
            this.closeTabsForPaths(trashedPaths).then(
                () => undefined,
                (error: unknown) => {
                    const reason = error instanceof Error ? error.message : String(error)
                    logger.warn(`关闭笔记标签页失败：${reason}`)
                },
            )
            logger.info(
                `笔记移入回收站完成：成功 ${String(trashedPaths.length)} 项，失败 ${String(failures.length)} 项`,
            )
        }
        return { trashedPaths, failures }
    }

    /** 新建笔记：未指定落点时取默认，仍无默认则落未分类 */
    public async createNote(payload: unknown): Promise<CreatedNote> {
        if (!isCreateNoteRequest(payload)) {
            throw new Error('note/create 参数非法：notebookId 须为合法笔记本 id')
        }
        const { indexService, notebookStore, workflowNotifier } = this.ctx.deps
        const request: CreateNoteRequest = payload ?? {}
        const directory = request.notebookId ?? notebookStore.readPrefs().defaultId ?? UNCLASSIFIED_NOTEBOOK_ID
        const created = await createAndOpenNote(indexService, directory)
        workflowNotifier.syncFromEditor()
        return created
    }

    /** 新建笔记本：无默认落点时设为默认，并自动展开 */
    public async createNotebook(payload: unknown): Promise<CreateNotebookResult> {
        if (!isCreateNotebookRequest(payload)) {
            throw new Error('notebook/create 参数非法：name 须为非空字符串')
        }
        const { notebookStore } = this.ctx.deps
        const notebook = await createNotebook(payload.name)
        const prefs = notebookStore.readPrefs()
        const shouldBecomeDefault = prefs.defaultId === null
        if (shouldBecomeDefault) {
            await notebookStore.setDefault(notebook.id)
        }
        await notebookStore.setOpen([...new Set([...prefs.openIds, notebook.id])])
        logger.info(`笔记本已创建并展开：${notebook.id}`)
        return { notebook: { ...notebook, isDefault: shouldBecomeDefault } }
    }

    /** 重命名笔记本：目录整体改名并重建索引 */
    public async renameNotebook(payload: unknown): Promise<RenameNotebookResult> {
        if (!isRenameNotebookRequest(payload)) {
            throw new Error('notebook/rename 参数非法：id 须为合法笔记本 id，name 须为非空字符串')
        }
        const { indexService, pins, notebookStore } = this.ctx.deps
        return renameNotebook({ indexer: indexService, pins, prefStore: notebookStore }, payload.id, payload.name)
    }

    /** 删除笔记本：目录内笔记逐条移入回收站后移除空目录 */
    public async deleteNotebook(payload: unknown): Promise<DeleteNotebookResult> {
        if (!isDeleteNotebookRequest(payload)) {
            throw new Error('notebook/delete 参数非法：id 须为合法笔记本 id')
        }
        const { indexService, pins, notebookStore, trashStore } = this.ctx.deps
        const result = await deleteNotebook(
            {
                indexer: indexService,
                pins,
                prefStore: notebookStore,
                trash: { moveNoteToTrash: (entry) => moveNoteToTrash(trashStore, entry) },
            },
            payload.id,
        )
        if (result.deleted && notebookStore.readPrefs().defaultId === null) {
            await notebookStore.setDefault(UNCLASSIFIED_NOTEBOOK_ID)
        }
        return result
    }

    /** 批量设置笔记本置顶：只接受真实存在的目录 */
    public async setNotebooksPinned(payload: unknown): Promise<PinNotebooksResult> {
        if (!isPinNotebooksRequest(payload)) {
            throw new Error('notebook/pin 参数非法：ids 须为笔记本 id 数组，isPinned 须为布尔值')
        }
        const { db, notebookStore } = this.ctx.deps
        const aggregate = aggregateFileStats(db)
        const scanned = await listNotebooks(aggregate.notebookStats, notebookStore.readPrefs(), notebookStore.listPinned())
        const known = new Set(scanned.map((notebook) => notebook.id))
        const accepted = payload.ids.filter((id) => known.has(id))
        const pinnedIds = await notebookStore.setPinned(accepted, payload.isPinned)
        logger.info(`笔记本置顶更新：${payload.isPinned ? '置顶' : '取消置顶'} ${String(accepted.length)} 项`)
        return { pinnedIds }
    }

    /** 切换笔记本排序方式 */
    public async setNotebookSort(payload: unknown): Promise<SetNotebookSortResult> {
        if (!isSetNotebookSortRequest(payload)) {
            throw new Error('notebook/setSort 参数非法：sort 须为 name 或 mtime')
        }
        return { sort: await this.ctx.deps.notebookStore.setSort(payload.sort) }
    }

    /** 覆盖已展开的笔记本集合 */
    public async setNotebookOpen(payload: unknown): Promise<SetNotebookOpenResult> {
        if (!isSetNotebookOpenRequest(payload)) {
            throw new Error('notebook/setOpen 参数非法：ids 须为笔记本 id 数组')
        }
        return { openIds: await this.ctx.deps.notebookStore.setOpen(payload.ids) }
    }

    /** 跨笔记本搜索：置顶项排在最前 */
    public searchNotes(payload: unknown): SearchNotesResult {
        if (!isSearchNotesRequest(payload)) {
            throw new Error('note/search 参数非法：query 须为非空字符串')
        }
        const { db, pins } = this.ctx.deps
        const limit = Math.min(payload.limit ?? 100, 200)
        const rows = searchNotes(db, payload.query, limit)
        return { items: listRowsWithPinnedFirst(db, rows, pins.list(), limit) }
    }

    /** 读取某个笔记本下的笔记：置顶项排在最前 */
    public listNotebookNotes(payload: unknown): ListNotebookNotesResult {
        if (!isListNotebookNotesRequest(payload)) {
            throw new Error('notebook/notes 参数非法：id 须为合法笔记本 id')
        }
        const { db, pins } = this.ctx.deps
        const limit = Math.min(payload.limit ?? 100, 500)
        const rows = listNotesByNotebook(db, payload.id, limit)
        return { items: listRowsWithPinnedFirst(db, rows, pins.list(), limit) }
    }

    /** 读取回收站列表 */
    public async listTrash(): Promise<TrashListResult> {
        return this.ctx.deps.trashStore.list()
    }

    /** 恢复回收站条目 */
    public async restoreTrash(payload: unknown): Promise<TrashRestoreResult> {
        if (!isTrashRestoreRequest(payload)) {
            throw new Error('trash/restore 参数非法：ids 须为回收站条目 id 数组')
        }
        const result = await this.ctx.deps.trashStore.restore(payload.ids)
        logger.info(
            `回收站恢复完成：成功 ${String(result.restored.length)} 项，失败 ${String(result.failures.length)} 项`,
        )
        return result
    }

    /** 彻底清除回收站条目 */
    public async purgeTrash(payload: unknown): Promise<TrashPurgeResult> {
        if (!isTrashPurgeRequest(payload)) {
            throw new Error('trash/purge 参数非法：ids 须为回收站条目 id 数组')
        }
        return this.ctx.deps.trashStore.purge(payload.ids)
    }

    /** 清空回收站：可按内容类型清空 */
    public async clearTrash(payload: unknown): Promise<TrashClearResult> {
        if (!isTrashClearRequest(payload)) {
            throw new Error('trash/clear 参数非法：kind 须为受支持的内容类型')
        }
        return this.ctx.deps.trashStore.clear(payload.kind)
    }

    /** 关闭指向已移走笔记的标签页 */
    private async closeTabsForPaths(indexPaths: string[]): Promise<void> {
        const matched = findTabsForPaths(indexPaths, resolveStorageRoot())
        if (matched.length > 0) {
            await vscode.window.tabGroups.close(matched, true)
        }
    }
}
