/**
 * 作品领域处理器：作品与卷章的增删改查、导入、素材抽取与摘要回填、作品打开与删除。
 * 复用约定：所有路径先经 shared 守卫收窄再由索引库回查，落盘与索引由 modules/press 服务承担；
 * 关键约束：作品变更经上下文通知工作流面板重读，删除走统一回收站并清理会话归属，
 * 导入任务不等待本体完成，进度经上下文回投；封面 stat 失败只返回无封面摘要。
 */
import * as vscode from 'vscode'
import { mergeChapterSummaries } from '@modules/press/chapterSummaryMerge'
import { analyzeProject } from '@modules/press/importAnalysis'
import { appendChapterToOutline } from '@modules/press/outlineSync'
import { assertPressProjectIndexed } from '@modules/press/projectGuard'
import {
    hasProjectFile,
    listPressProjects,
    listProjectChapterPaths,
    listVolumeFilePaths,
    readProjectDetail,
} from '@modules/press/projectRepository'
import {
    createChapter,
    createProject,
    createVolume,
    deleteChapter,
    deleteProject,
    deleteVolume,
    moveChapter,
    openChapterByPath,
    openProjectByDir,
    renameVolume,
} from '@modules/press/projectService'
import { readOrderPrefix, toDisplayName } from '@shared/markdown/format/project'
import type {
    CreatePressProjectResult,
    CreatedPressChapter,
    CreatedPressVolume,
    DeletePressProjectResult,
    MergeChapterSummaryResult,
    MovedPressChapter,
    OpenPressProjectResult,
    PressAnalyzeResult,
    PressImportCandidate,
    PressImportProgress,
    PressImportStartResult,
    PressProjectDetail,
    PressProjectSummary,
    RenamedPressVolume,
} from '@shared/types/press'
import {
    isCreatePressChapterRequest,
    isCreatePressProjectRequest,
    isDeletePressChapterRequest,
    isDeletePressProjectRequest,
    isDeletePressVolumeRequest,
    isMergeChapterSummaryRequest,
    isMovePressChapterRequest,
    isOpenPressChapterRequest,
    isPressAnalyzeRequest,
    isPressDirPath,
    isPressImportStartRequest,
    isRenamePressVolumeRequest,
    readPressAudience,
} from '@shared/types/press'
import { isObjectLike } from '@shared/utils/typeGuards'
import { toImportFailureProgress, toImportProgress } from './importProgress'
import type { HandlerContext } from './handlerContext'
import { resolveStorageRoot } from '../config'
import { logger } from '../logger'
import { resolveSafeStorageUri } from '../storagePath'

/** 作品领域处理器 */
export class PressHandlers {
    public constructor(private readonly ctx: HandlerContext) {}

    /** 新建作品：创建后打开 README 并同步工作台选定 */
    public async createProject(payload: unknown): Promise<CreatePressProjectResult> {
        if (!isCreatePressProjectRequest(payload)) {
            throw new Error('press/create 参数非法：name 须为非空字符串')
        }
        const { indexService, workflowNotifier } = this.ctx.deps
        const created = await createProject(indexService, {
            name: payload.name,
            audience: readPressAudience(payload.audience),
        })
        await openProjectByDir(created.dirPath)
        workflowNotifier.selectProject(created.dirPath)
        logger.info(`作品创建完成并打开：${created.dirPath}`)
        return { dirPath: created.dirPath, title: created.title }
    }

    /** 作品列表：按封面仓储记录补上 webview 可用的封面 URL */
    public async listProjects(): Promise<PressProjectSummary[]> {
        const { db, coverStore } = this.ctx.deps
        const projects = listPressProjects(db)
        if (coverStore === null) {
            return projects
        }
        return Promise.all(
            projects.map(async (project) => {
                const coverPath = coverStore.read(project.dirPath)
                if (coverPath === null) {
                    return project
                }
                let uri: vscode.Uri
                try {
                    uri = resolveSafeStorageUri(resolveStorageRoot(), coverPath, '作品封面')
                } catch {
                    return project
                }
                try {
                    await vscode.workspace.fs.stat(uri)
                } catch {
                    return project
                }
                return { ...project, coverUrl: this.ctx.toWebviewUri(uri) }
            }),
        )
    }

    /** 读取作品详情：目录形态与存在性双重校验 */
    public readDetail(payload: unknown): Promise<PressProjectDetail> {
        if (!isPressDirPath(payload)) {
            throw new Error('press/detail 参数非法：dirPath 须为非空字符串')
        }
        const detail = readProjectDetail(this.ctx.deps.db, payload.dirPath)
        if (detail === null) {
            throw new Error(`作品不在索引中：${payload.dirPath}`)
        }
        return Promise.resolve(detail)
    }

    /** 新建章节：创建后补写大纲、打开章节并通知结构变更 */
    public async createChapter(payload: unknown): Promise<CreatedPressChapter> {
        if (!isCreatePressChapterRequest(payload)) {
            throw new Error('press/createChapter 参数非法：dirPath 须为非空字符串，volumeDir 若传须为非空字符串')
        }
        const { db, indexService } = this.ctx.deps
        assertPressProjectIndexed(db, payload.dirPath, '新增章节')
        const created = await createChapter(indexService, {
            dirPath: payload.dirPath,
            chapterPaths: listProjectChapterPaths(db, payload.dirPath),
            volumeDir: payload.volumeDir,
        })
        await this.syncChapterToOutline(payload.dirPath, created.path)
        await openChapterByPath(created.path)
        this.ctx.notifyPressWorkspaceChanged(payload.dirPath)
        logger.info(`章节创建完成并打开：${created.path}`)
        return { path: created.path, title: created.title, volume: created.volume }
    }

    /** 新建卷：创建后补写大纲、打开首章并通知结构变更 */
    public async createVolume(payload: unknown): Promise<CreatedPressVolume> {
        if (!isPressDirPath(payload)) {
            throw new Error('press/createVolume 参数非法：dirPath 须为非空字符串')
        }
        const { db, indexService } = this.ctx.deps
        assertPressProjectIndexed(db, payload.dirPath, '新建卷')
        const created = await createVolume(indexService, {
            dirPath: payload.dirPath,
            chapterPaths: listProjectChapterPaths(db, payload.dirPath),
        })
        await this.syncChapterToOutline(payload.dirPath, created.chapterPath)
        await openChapterByPath(created.chapterPath)
        this.ctx.notifyPressWorkspaceChanged(payload.dirPath)
        logger.info(`卷创建完成并打开首章：${created.chapterPath}`)
        return {
            volumeDir: created.volumeDir,
            volumeName: created.volumeName,
            chapterPath: created.chapterPath,
            chapterTitle: created.chapterTitle,
        }
    }

    /** 把刚落盘的章节补写进大纲：同步失败只记日志，不中断创建 */
    private async syncChapterToOutline(dirPath: string, chapterPath: string): Promise<void> {
        const segments = chapterPath.split('/')
        const fileName = segments[segments.length - 1] ?? ''
        const volumeDir = segments.length > 4 ? (segments[3] ?? '') : ''
        try {
            await appendChapterToOutline(dirPath, {
                volumeDir,
                order: readOrderPrefix(fileName) ?? 1,
                title: toDisplayName(fileName),
            })
        } catch (cause) {
            const detail = cause instanceof Error ? cause.message : String(cause)
            logger.warn(`大纲同步失败（章节已创建）：${dirPath}（${detail}）`)
        }
    }

    /** 重命名卷：目录移动后按新路径重建索引 */
    public async renameVolume(payload: unknown): Promise<RenamedPressVolume> {
        if (!isRenamePressVolumeRequest(payload)) {
            throw new Error('press/renameVolume 参数非法：dirPath、volumeDir 与 name 须为非空字符串')
        }
        const { db, indexService } = this.ctx.deps
        assertPressProjectIndexed(db, payload.dirPath, '重命名卷')
        const renamed = await renameVolume(indexService, {
            dirPath: payload.dirPath,
            volumeDir: payload.volumeDir,
            name: payload.name,
            volumeFilePaths: listVolumeFilePaths(db, payload.dirPath, payload.volumeDir),
        })
        this.ctx.notifyPressWorkspaceChanged(payload.dirPath)
        logger.info(`卷重命名完成：${payload.volumeDir} → ${renamed.volumeDir}`)
        return renamed
    }

    /** 删除卷：整卷移入回收站并清理索引 */
    public async deleteVolume(payload: unknown): Promise<{ deleted: boolean }> {
        if (!isDeletePressVolumeRequest(payload)) {
            throw new Error('press/deleteVolume 参数非法：dirPath 与 volumeDir 须为非空字符串')
        }
        const { db, indexService, trashStore } = this.ctx.deps
        assertPressProjectIndexed(db, payload.dirPath, '删除卷')
        await deleteVolume(indexService, trashStore, { dirPath: payload.dirPath, volumeDir: payload.volumeDir })
        this.ctx.notifyPressWorkspaceChanged(payload.dirPath)
        logger.info(`卷删除完成：${payload.dirPath}/${payload.volumeDir}`)
        return { deleted: true }
    }

    /** 删除章节：单章移入回收站并清理索引 */
    public async deleteChapter(payload: unknown): Promise<{ deleted: boolean }> {
        if (!isDeletePressChapterRequest(payload)) {
            throw new Error('press/deleteChapter 参数非法：dirPath 与 path 须为非空字符串')
        }
        const { db, indexService, trashStore } = this.ctx.deps
        if (!hasProjectFile(db, payload.path)) {
            throw new Error(`章节不在索引中，无法删除：${payload.path}`)
        }
        await deleteChapter(indexService, trashStore, { dirPath: payload.dirPath, path: payload.path })
        this.ctx.notifyPressWorkspaceChanged(payload.dirPath)
        logger.info(`章节删除完成：${payload.path}`)
        return { deleted: true }
    }

    /** 移动章节：由服务按目标卷重排序号 */
    public async moveChapter(payload: unknown): Promise<MovedPressChapter> {
        if (!isMovePressChapterRequest(payload)) {
            throw new Error('press/moveChapter 参数非法：dirPath 与 path 须为非空字符串，targetVolumeDir 须为字符串')
        }
        const { db, indexService } = this.ctx.deps
        if (!hasProjectFile(db, payload.path)) {
            throw new Error(`章节不在索引中，无法移动：${payload.path}`)
        }
        const moved = await moveChapter(indexService, {
            dirPath: payload.dirPath,
            path: payload.path,
            targetVolumeDir: payload.targetVolumeDir,
            chapterPaths: listProjectChapterPaths(db, payload.dirPath),
        })
        this.ctx.notifyPressWorkspaceChanged(payload.dirPath)
        logger.info(`章节移动完成：${payload.path} → ${moved.path}`)
        return { path: moved.path, title: moved.title, volume: moved.volume }
    }

    /** 打开章节：仅认可索引库登记的章节路径 */
    public async openChapter(payload: unknown): Promise<{ opened: boolean }> {
        if (!isOpenPressChapterRequest(payload)) {
            throw new Error('press/openChapter 参数非法：path 须为非空字符串')
        }
        if (!hasProjectFile(this.ctx.deps.db, payload.path)) {
            throw new Error(`章节不在索引中，无法打开：${payload.path}`)
        }
        await openChapterByPath(payload.path)
        this.ctx.deps.workflowNotifier.syncFromEditor()
        return { opened: true }
    }

    /** 选择导入文件：由导入服务签发 token，不下发源文件绝对路径 */
    public async pickImport(): Promise<PressImportCandidate | null> {
        return this.ctx.deps.importService.pick()
    }

    /** 启动导入：立即回传 jobId，进度与终态经上下文广播 */
    public startImport(payload: unknown): Promise<PressImportStartResult> {
        if (!isPressImportStartRequest(payload)) {
            throw new Error('press/import/start 参数非法：token 与作品名须为非空字符串')
        }
        const jobId = `job-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`
        const emit = (progress: PressImportProgress): void => {
            this.ctx.post({ type: 'state', channel: 'press-import', payload: progress })
        }
        void this.ctx.deps.importService
            .start(jobId, payload.token, payload.name, readPressAudience(payload.audience), emit)
            .then((outcome) => {
                emit(toImportProgress(jobId, outcome))
            })
            .catch((error: unknown) => {
                logger.error(`导入任务异常：${jobId}`, error)
                emit(toImportFailureProgress(jobId, error))
            })
        return Promise.resolve({ jobId })
    }

    /** 取消导入：按 jobId 匹配 */
    public cancelImport(payload: unknown): { cancelled: boolean } {
        const jobId = isObjectLike(payload) ? payload.jobId : undefined
        if (typeof jobId !== 'string' || jobId.length === 0) {
            throw new Error('press/import/cancel 参数非法：jobId 须为非空字符串')
        }
        return this.ctx.deps.importService.cancel(jobId)
    }

    /** 抽取作品素材：纯本地统计，不调用模型 */
    public async analyzeMaterial(payload: unknown): Promise<PressAnalyzeResult> {
        if (!isPressAnalyzeRequest(payload)) {
            throw new Error('press/analyze 参数非法：dirPath 须为非空字符串')
        }
        assertPressProjectIndexed(this.ctx.deps.db, payload.dirPath, '抽取素材')
        const result = await analyzeProject(payload.dirPath)
        return {
            chapterCount: result.chapterCount,
            characterCount: result.characterCount,
            goldenFingerHits: result.goldenFingerHits,
            settingClueCount: result.settingClueCount,
        }
    }

    /** 回填章节摘要：只补空不覆盖 */
    public async mergeChapterSummary(payload: unknown): Promise<MergeChapterSummaryResult> {
        if (!isMergeChapterSummaryRequest(payload)) {
            throw new Error('press/mergeChapterSummary 参数非法：dirPath 须为非空字符串')
        }
        const { db, indexService } = this.ctx.deps
        assertPressProjectIndexed(db, payload.dirPath, '回填摘要')
        const result = await mergeChapterSummaries({
            dirPath: payload.dirPath,
            chapterPaths: listProjectChapterPaths(db, payload.dirPath),
            indexer: indexService,
        })
        logger.info(`章节摘要回填完成：${payload.dirPath}，${result.message}`)
        return result
    }

    /** 打开作品：回查索引后打开并同步工作台选定 */
    public async openProject(payload: unknown): Promise<OpenPressProjectResult> {
        if (!isPressDirPath(payload)) {
            throw new Error('press/open 参数非法：dirPath 须为非空字符串')
        }
        assertPressProjectIndexed(this.ctx.deps.db, payload.dirPath, '打开')
        await openProjectByDir(payload.dirPath)
        this.ctx.deps.workflowNotifier.selectProject(payload.dirPath)
        return { opened: true }
    }

    /** 删除作品：整部移入回收站并清理索引与会话归属 */
    public async deleteProject(payload: unknown): Promise<DeletePressProjectResult> {
        if (!isDeletePressProjectRequest(payload)) {
            throw new Error('press/deleteProject 参数非法：dirPath 须为非空字符串')
        }
        const { db, indexService, trashStore, aiScopeJanitor, workflowNotifier } = this.ctx.deps
        assertPressProjectIndexed(db, payload.dirPath, '删除')
        await deleteProject(indexService, trashStore, { dirPath: payload.dirPath })
        const adoptedConversations = aiScopeJanitor?.adoptScope(payload.dirPath) ?? 0
        workflowNotifier.clearProject()
        logger.info(`作品删除完成：${payload.dirPath}`)
        return { deleted: true, adoptedConversations }
    }
}
