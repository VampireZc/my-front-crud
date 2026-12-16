import request from './request'
import {
  mockGetTaskProgress,
  mockListTaskFailItems,
  mockListTaskItems,
  mockListTasks,
  mockListTaskShards,
  mockRetryTaskFailedItems,
  mockSubmitBatchTagTask,
  mockSubmitShardTagTask,
} from './taskMock'

// ===== 批量打标 / AI 自动打标接口层（支持 Mock 演示与真实后端一键切换）=====
// 后端按 RocketMQ PRD 实现以下 4 个接口后，在页面右上角切换为「真实后端」即可直接联调：
//   1. POST /tasks/batch-tag             提交批量打标任务
//   2. GET  /tasks/{taskId}/progress     查询实时进度（优先读 Redis task:progress:<taskId>）
//   3. GET  /tasks                       分页查询任务主表 label_task
//   4. GET  /tasks/{taskId}/items        分页查询任务明细表 label_task_item

const MOCK_MODE_KEY = 'taskPageUseMock'

// 定时轮询 GET /tasks/{taskId}/progress 开关：后端进度接口开发完成前先设为 false，就绪后改为 true 即可一键恢复
export const ENABLE_PROGRESS_POLLING = false

export function isTaskMockEnabled() {
  const val = localStorage.getItem(MOCK_MODE_KEY)
  // 默认开启 Mock 演示模式，后端就绪后可在页面上手动切为真实后端
  return val === null ? true : val === 'true'
}

export function setTaskMockEnabled(enabled) {
  localStorage.setItem(MOCK_MODE_KEY, String(Boolean(enabled)))
}

// 提交批量打标任务：POST /tasks/batch-tag
// body: { taskName, mode: 'MANUAL_BATCH' | 'AI_AUTO', manualTags?: string[], items: [{ materialId, rawContent }] }
// 兼容后端直接返回 taskId 数字或对象 { taskId, totalCount, status }
export async function submitBatchTagTask(payload) {
  if (isTaskMockEnabled()) {
    return mockSubmitBatchTagTask(payload)
  }
  const { simulateFailure: _sf, aiModel: _am, ...backendPayload } = payload
  const res = await request.post('/tasks/batch-tag', backendPayload)
  if (typeof res === 'number' || typeof res === 'string') {
    return { taskId: Number(res), totalCount: payload.items?.length ?? 0, status: 'PENDING' }
  }
  return res
}

// 查询任务实时进度：GET /tasks/{taskId}/progress
// 兼容 Redis Hash 风格 { total, done, fail, status } 与 DB 实体风格 { totalCount, doneCount, failCount, status }
export async function getTaskProgress(taskId) {
  const raw = isTaskMockEnabled()
    ? await mockGetTaskProgress(taskId)
    : await request.get(`/tasks/${taskId}/progress`)
  return {
    taskId: Number(raw?.taskId ?? taskId),
    taskType: raw?.taskType,
    total: Number(raw?.total ?? raw?.totalCount ?? 0),
    done: Number(raw?.done ?? raw?.doneCount ?? 0),
    fail: Number(raw?.fail ?? raw?.failCount ?? 0),
    totalShards: raw?.totalShards != null ? Number(raw.totalShards) : undefined,
    doneShards: raw?.doneShards != null ? Number(raw.doneShards) : undefined,
    failShards: raw?.failShards != null ? Number(raw.failShards) : undefined,
    outputPath: raw?.outputPath,
    status: raw?.status ?? 'PENDING',
  }
}

// 分页查询任务列表：GET /tasks?page=1&pageSize=10&mode=&status=
export function listTasks(params, useMock = isTaskMockEnabled()) {
  if (useMock) {
    return mockListTasks(params)
  }
  return request.get('/tasks', { params })
}

// 分页查询任务明细：GET /tasks/{taskId}/items?page=1&pageSize=10&status=
export function listTaskItems(taskId, params) {
  if (isTaskMockEnabled()) {
    return mockListTaskItems(taskId, params)
  }
  return request.get(`/tasks/${taskId}/items`, { params })
}

// ===== 千万级文件切片任务接口 =====

// 提交千万级文件切片任务：POST /tasks/shard-tag
// body: { taskName, mode, manualTags?, filePath, expectedRows, shardSize }
export async function submitShardTagTask(payload) {
  if (isTaskMockEnabled()) {
    return mockSubmitShardTagTask(payload)
  }
  const res = await request.post('/tasks/shard-tag', payload)
  if (typeof res === 'number' || typeof res === 'string') {
    return { taskId: Number(res), status: 'SPLITTING' }
  }
  return res
}

// 分页查询分片列表：GET /tasks/{taskId}/shards?page=1&pageSize=10&status=
export function listTaskShards(taskId, params) {
  if (isTaskMockEnabled()) {
    return mockListTaskShards(taskId, params)
  }
  return request.get(`/tasks/${taskId}/shards`, { params })
}

// 分页查询失败异常明细：GET /tasks/{taskId}/fail-items?page=1&pageSize=10
export function listTaskFailItems(taskId, params) {
  if (isTaskMockEnabled()) {
    return mockListTaskFailItems(taskId, params)
  }
  return request.get(`/tasks/${taskId}/fail-items`, { params })
}

// 一键重跑全部失败项：POST /tasks/{taskId}/retry-failed
export function retryTaskFailedItems(taskId) {
  if (isTaskMockEnabled()) {
    return mockRetryTaskFailedItems(taskId)
  }
  return request.post(`/tasks/${taskId}/retry-failed`)
}
