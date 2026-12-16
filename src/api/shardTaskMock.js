// 千万级文件切片打标独立 Mock 引擎：
// 100% 对齐独立模块 PRD（shard_tag_task / shard_tag_shard / shard_tag_fail_item 与 /shard-tasks/** 6 个接口），
// 仅在内存维护分片元数据（约 2000 个轻量对象），绝不构造千万行对象，完整演示拆片、断点覆盖计数、异常落库与一键重跑。

export const SHARD_MANUAL_TAG_PRESETS = [
  '大促主推',
  '已审核',
  '优质素材',
  '高转化',
  '夏季新品',
  '首页推荐',
  '爆款潜力',
  '待复核',
]

function formatNow(offsetMs = 0) {
  const d = new Date(Date.now() + offsetMs)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

const delay = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms))

let nextTaskId = 2
let nextShardId = 1001
let nextFailItemId = 5001

const shardTasks = []
const shardsByTaskId = new Map()
const failItemsByTaskId = new Map()
const activeTimers = new Map()

// 预置 1 条 10 万行示例切片任务（PARTIAL_FAIL，含 20 个分片与少量失败明细），打开 /shard-task 即可直接体验抽屉与重跑
function initSeedData() {
  if (shardTasks.length) return
  const taskId = 1
  const totalRows = 100_000
  const shardSize = 5_000
  const totalShards = totalRows / shardSize
  const avgBytes = 92
  const createdAt = formatNow(-15 * 60 * 1000)
  const finishedAt = formatNow(-14 * 60 * 1000)

  const fails = []
  const shards = Array.from({ length: totalShards }, (_, idx) => {
    const startOffset = 24 + idx * shardSize * avgBytes
    const endOffset = startOffset + shardSize * avgBytes
    const startLineNo = idx * shardSize + 1
    const failCount = idx % 4 === 0 ? 5 : 0
    const shardId = 100 + idx
    for (let f = 0; f < failCount; f += 1) {
      const lineNo = startLineNo + (f + 1) * 1000 - 1
      fails.push({
        id: 500 + fails.length,
        taskId,
        shardId,
        shardNo: idx,
        lineNo,
        materialId: `MAT-${String(lineNo).padStart(8, '0')}`,
        rawContent: `[ERROR] 异常素材样本 #${lineNo} 用于验证片内隔离与一键重跑`,
        errMsg: '命中模拟异常标识 [ERROR]',
        retryStatus: 'PENDING',
        createTime: finishedAt,
      })
    }
    return {
      id: shardId,
      taskId,
      shardNo: idx,
      startOffset,
      endOffset,
      checkpointOffset: endOffset,
      startLineNo,
      rowCount: shardSize,
      doneCount: shardSize - failCount,
      failCount,
      mqStatus: 'SENT',
      status: 'DONE',
      retryCount: idx === 7 ? 1 : 0,
      errMsg: null,
      updateTime: finishedAt,
    }
  })

  shardTasks.push({
    id: taskId,
    taskName: '10万行规则切片打标（演示样本）',
    mode: 'MANUAL_BATCH',
    filePath: '/tmp/materials_100k.csv',
    outputPath: '/tmp/shard_tag_output/task_1',
    shardSize,
    totalCount: totalRows,
    doneCount: totalRows - fails.length,
    failCount: fails.length,
    totalShards,
    doneShards: totalShards,
    failShards: 0,
    status: 'PARTIAL_FAIL',
    errMsg: null,
    creatorId: 1,
    createTime: createdAt,
    updateTime: finishedAt,
  })
  shardsByTaskId.set(taskId, shards)
  failItemsByTaskId.set(taskId, fails)
}

initSeedData()

function startMockShardConsumer(task, totalRows, totalShards, fileSizeBytes) {
  const shards = shardsByTaskId.get(task.id) ?? []
  const fails = failItemsByTaskId.get(task.id) ?? []
  const isAi = task.mode === 'AI_AUTO'

  // 阶段 1：模拟流式扫描大文件并分批落库 shard_tag_shard（按字节进度 0% -> 100%，约 3 秒）
  let splitStep = 0
  const totalSplitSteps = 6
  const splitTimer = setInterval(() => {
    splitStep += 1
    const ratio = Math.min(1, splitStep / totalSplitSteps)
    task.splitPercent = Math.round(ratio * 100)
    task.scannedBytes = Math.round(fileSizeBytes * ratio)
    task.scannedRows = Math.round(totalRows * ratio)
    task.createdShards = Math.round(totalShards * ratio)
    task.updateTime = formatNow()

    if (splitStep < totalSplitSteps) return
    clearInterval(splitTimer)

    // 阶段 2：切分落库完毕，进入分片消费
    task.status = 'RUNNING'
    task.totalCount = totalRows
    task.totalShards = totalShards
    task.updateTime = formatNow()
    for (const s of shards) {
      s.mqStatus = 'SENT'
    }

    let cursor = 0
    const shardsPerTick = Math.max(1, Math.ceil(shards.length / (isAi ? 40 : 22)))
    const consumeTimer = setInterval(() => {
      const end = Math.min(shards.length, cursor + shardsPerTick)
      for (let i = cursor; i < end; i += 1) {
        const shard = shards[i]
        // 约每 80 片产生 1 条异常明细，片内 try-catch 隔离不阻塞整片
        const failInShard = i > 0 && i % 80 === 0 ? 1 : 0
        shard.status = 'DONE'
        shard.doneCount = shard.rowCount - failInShard
        shard.failCount = failInShard
        shard.checkpointOffset = shard.endOffset
        shard.retryCount = i > 0 && i % 200 === 0 ? 1 : 0
        shard.updateTime = formatNow()

        if (failInShard > 0) {
          const lineNo = shard.startLineNo + Math.min(999, shard.rowCount - 1)
          fails.push({
            id: nextFailItemId++,
            taskId: task.id,
            shardId: shard.id,
            shardNo: shard.shardNo,
            lineNo,
            materialId: `MAT-${String(lineNo).padStart(8, '0')}`,
            rawContent: `[ERROR] 异常素材样本 #${lineNo} 用于验证片内隔离与一键重跑`,
            errMsg: isAi ? 'AI 慢队列 429 限流/超时，已记入异常表待重跑' : '命中模拟异常标识 [ERROR]',
            retryStatus: 'PENDING',
            createTime: formatNow(),
          })
        }
      }
      cursor = end

      // 按分片聚合（对应后端 SUM(shard_tag_shard)，幂等绝不超 100%）
      let doneRows = 0
      let failRows = 0
      let doneShards = 0
      let failShards = 0
      for (const s of shards) {
        doneRows += s.doneCount
        failRows += s.failCount
        if (s.status === 'DONE' || s.status === 'FAILED') doneShards += 1
        if (s.status === 'FAILED') failShards += 1
      }
      task.doneCount = doneRows
      task.failCount = failRows
      task.doneShards = doneShards
      task.failShards = failShards
      task.updateTime = formatNow()

      if (doneShards >= shards.length) {
        task.status = failRows > 0 || failShards > 0 ? 'PARTIAL_FAIL' : 'DONE'
        task.outputPath = `/tmp/shard_tag_output/task_${task.id}`
        task.updateTime = formatNow()
        clearInterval(consumeTimer)
        activeTimers.delete(task.id)
      }
    }, 450)

    activeTimers.set(task.id, consumeTimer)
  }, 500)

  activeTimers.set(task.id, splitTimer)
}

// Mock: POST /shard-tasks
export async function mockCreateShardTask(payload) {
  await delay(60)
  const taskId = nextTaskId++
  const now = formatNow()
  const totalRows = Number(payload.expectedRows ?? 10_000_000)
  const shardSize = Math.max(500, Number(payload.shardSize ?? 5_000))
  const totalShards = Math.ceil(totalRows / shardSize)
  const avgBytes = 92

  const shards = Array.from({ length: totalShards }, (_, idx) => {
    const isLast = idx === totalShards - 1
    const rowCount = isLast ? totalRows - idx * shardSize : shardSize
    const startOffset = 24 + idx * shardSize * avgBytes
    const endOffset = startOffset + rowCount * avgBytes
    return {
      id: nextShardId++,
      taskId,
      shardNo: idx,
      startOffset,
      endOffset,
      checkpointOffset: startOffset,
      startLineNo: idx * shardSize + 1,
      rowCount,
      doneCount: 0,
      failCount: 0,
      mqStatus: 'UNSENT',
      status: 'PENDING',
      retryCount: 0,
      errMsg: null,
      updateTime: now,
    }
  })

  const fileSizeBytes = 24 + totalRows * avgBytes

  const task = {
    id: taskId,
    taskName: payload.taskName,
    mode: payload.mode,
    filePath: payload.filePath,
    outputPath: null,
    shardSize,
    splitPercent: 0,
    scannedBytes: 0,
    fileSizeBytes,
    scannedRows: 0,
    createdShards: 0,
    totalCount: 0,
    doneCount: 0,
    failCount: 0,
    totalShards: 0,
    doneShards: 0,
    failShards: 0,
    status: 'SPLITTING',
    errMsg: null,
    creatorId: 1,
    createTime: now,
    updateTime: now,
  }

  shardTasks.unshift(task)
  shardsByTaskId.set(taskId, shards)
  failItemsByTaskId.set(taskId, [])
  startMockShardConsumer(task, totalRows, totalShards, fileSizeBytes)

  return { taskId, status: task.status }
}

// Mock: GET /shard-tasks
export async function mockListShardTasks({ page = 1, pageSize = 10, mode, status } = {}) {
  await delay(80)
  let filtered = [...shardTasks]
  if (mode) filtered = filtered.filter((t) => t.mode === mode)
  if (status) filtered = filtered.filter((t) => t.status === status)
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize).map((t) => ({ ...t }))
  return { total: filtered.length, rows }
}

// Mock: GET /shard-tasks/{taskId}/progress
export async function mockGetShardTaskProgress(taskId) {
  await delay(60)
  const task = shardTasks.find((t) => Number(t.id) === Number(taskId))
  if (!task) {
    throw new Error(`切片任务 #${taskId} 不存在`)
  }
  return {
    taskId: task.id,
    splitPercent: task.splitPercent ?? 100,
    scannedBytes: task.scannedBytes ?? 0,
    fileSizeBytes: task.fileSizeBytes ?? 0,
    scannedRows: task.scannedRows ?? task.totalCount,
    createdShards: task.createdShards ?? task.totalShards,
    total: task.totalCount,
    done: task.doneCount,
    fail: task.failCount,
    totalShards: task.totalShards,
    doneShards: task.doneShards,
    failShards: task.failShards ?? 0,
    outputPath: task.outputPath,
    status: task.status,
  }
}

// Mock: GET /shard-tasks/{taskId}/shards
export async function mockListShardTaskShards(taskId, { page = 1, pageSize = 10, status } = {}) {
  await delay(70)
  const all = shardsByTaskId.get(Number(taskId)) ?? []
  const filtered = status ? all.filter((s) => s.status === status) : all
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize).map((s) => ({ ...s }))
  return { total: filtered.length, rows }
}

// Mock: GET /shard-tasks/{taskId}/fail-items
export async function mockListShardTaskFailItems(taskId, { page = 1, pageSize = 10, retryStatus } = {}) {
  await delay(70)
  const all = failItemsByTaskId.get(Number(taskId)) ?? []
  const filtered = retryStatus ? all.filter((i) => i.retryStatus === retryStatus) : all
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize).map((i) => ({ ...i }))
  return { total: filtered.length, rows }
}

// Mock: POST /shard-tasks/{taskId}/retry-failed
export async function mockRetryShardTaskFailedItems(taskId) {
  await delay(140)
  const id = Number(taskId)
  const task = shardTasks.find((t) => Number(t.id) === id)
  const fails = failItemsByTaskId.get(id) ?? []
  const pending = fails.filter((f) => f.retryStatus !== 'RESOLVED')
  for (const item of pending) {
    item.retryStatus = 'RESOLVED'
    item.errMsg = '重跑成功（已补写 retry_resolved.jsonl）'
  }
  if (task && pending.length > 0) {
    task.doneCount += pending.length
    task.failCount = Math.max(0, task.failCount - pending.length)
    if (task.doneShards >= task.totalShards && task.failCount === 0) {
      task.status = 'DONE'
    }
    task.updateTime = formatNow()
  }
  return { retryCount: pending.length, message: `已重跑并修复 ${pending.length} 条失败明细` }
}
