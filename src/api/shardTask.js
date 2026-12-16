import request from './request'
import {
  mockCreateShardTask,
  mockGetShardTaskProgress,
  mockListShardTaskFailItems,
  mockListShardTasks,
  mockListShardTaskShards,
  mockRetryShardTaskFailedItems,
} from './shardTaskMock'

// ===== 千万级文件切片打标独立接口层（与旧 /tasks/* 完全解耦）=====
// 后端按 PRD-千万级数据切片打标架构改造.md 实现以下 6 个独立接口后，在 /shard-task 页切「真实后端」即可联调：
//   1. POST /shard-tasks
//   2. GET  /shard-tasks
//   3. GET  /shard-tasks/{taskId}/progress
//   4. GET  /shard-tasks/{taskId}/shards
//   5. GET  /shard-tasks/{taskId}/fail-items
//   6. POST /shard-tasks/{taskId}/retry-failed

const SHARD_MOCK_MODE_KEY = 'shardTaskPageUseMock'

// 定时轮询开关：默认关闭，方便后端开发期间手动点击「查进度」联调；后端就绪后改为 true 可一键恢复自动刷新
export const ENABLE_SHARD_PROGRESS_POLLING = false

export function isShardTaskMockEnabled() {
  const val = localStorage.getItem(SHARD_MOCK_MODE_KEY)
  return val === null ? true : val === 'true'
}

export function setShardTaskMockEnabled(enabled) {
  localStorage.setItem(SHARD_MOCK_MODE_KEY, String(Boolean(enabled)))
}

// 1. 提交千万级文件切片任务：POST /shard-tasks
// 真实后端请求体仅包含 { taskName, mode, manualTags?, filePath, shardSize }
export async function createShardTask(payload) {
  if (isShardTaskMockEnabled()) {
    return mockCreateShardTask(payload)
  }
  const { expectedRows: _er, ...backendPayload } = payload
  const res = await request.post('/shard-tasks', backendPayload)
  if (typeof res === 'number' || typeof res === 'string') {
    return { taskId: Number(res), status: 'SPLITTING' }
  }
  return res
}

// 2. 分页查询切片任务列表：GET /shard-tasks?page=1&pageSize=10&mode=&status=
export function listShardTasks(params, useMock = isShardTaskMockEnabled()) {
  if (useMock) {
    return mockListShardTasks(params)
  }
  return request.get('/shard-tasks', { params })
}

// 3. 查询两段式实时进度：GET /shard-tasks/{taskId}/progress
// SPLITTING 阶段返回字节扫描落片进度（splitPercent/scannedBytes/fileSizeBytes/scannedRows/createdShards）
// RUNNING/DONE 阶段返回分片与行级聚合进度（total/done/fail/totalShards/doneShards）
export async function getShardTaskProgress(taskId) {
  const raw = isShardTaskMockEnabled()
    ? await mockGetShardTaskProgress(taskId)
    : await request.get(`/shard-tasks/${taskId}/progress`)
  return {
    taskId: Number(raw?.taskId ?? taskId),
    splitPercent: raw?.splitPercent != null ? Number(raw.splitPercent) : undefined,
    scannedBytes: raw?.scannedBytes != null ? Number(raw.scannedBytes) : undefined,
    fileSizeBytes: raw?.fileSizeBytes != null ? Number(raw.fileSizeBytes) : undefined,
    scannedRows: raw?.scannedRows != null ? Number(raw.scannedRows) : undefined,
    createdShards: raw?.createdShards != null ? Number(raw.createdShards) : undefined,
    total: Number(raw?.total ?? raw?.totalCount ?? 0),
    done: Number(raw?.done ?? raw?.doneCount ?? 0),
    fail: Number(raw?.fail ?? raw?.failCount ?? 0),
    totalShards: Number(raw?.totalShards ?? 0),
    doneShards: Number(raw?.doneShards ?? 0),
    failShards: Number(raw?.failShards ?? 0),
    outputPath: raw?.outputPath ?? null,
    status: raw?.status ?? 'SPLITTING',
  }
}

// 4. 分页查询分片监控列表：GET /shard-tasks/{taskId}/shards?page=1&pageSize=10&status=
export function listShardTaskShards(taskId, params) {
  if (isShardTaskMockEnabled()) {
    return mockListShardTaskShards(taskId, params)
  }
  return request.get(`/shard-tasks/${taskId}/shards`, { params })
}

// 5. 分页查询失败异常明细：GET /shard-tasks/{taskId}/fail-items?page=1&pageSize=10&retryStatus=
export function listShardTaskFailItems(taskId, params) {
  if (isShardTaskMockEnabled()) {
    return mockListShardTaskFailItems(taskId, params)
  }
  return request.get(`/shard-tasks/${taskId}/fail-items`, { params })
}

// 6. 一键重跑全部失败项：POST /shard-tasks/{taskId}/retry-failed
export function retryShardTaskFailedItems(taskId) {
  if (isShardTaskMockEnabled()) {
    return mockRetryShardTaskFailedItems(taskId)
  }
  return request.post(`/shard-tasks/${taskId}/retry-failed`)
}
