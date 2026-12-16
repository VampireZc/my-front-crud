// 批量打标 / AI 自动打标 Mock 引擎：
// 100% 对齐后端 RocketMQ PRD（label_task / label_task_item / task:progress:<taskId>）数据结构，
// 模拟异步削峰、并发消费、人工规则打标、AI 模型打标、阶梯重试（retryCount 1->3）与死信落库（FAILED）。

const MOCK_MATERIALS_ECOMMERCE = [
  '2026夏季冰丝透气短袖T恤 男士宽松百搭纯棉圆领半袖 限时满减',
  '无线降噪蓝牙耳机 主动降噪45dB 超长续航40小时 通勤运动必备',
  '高颜值保温杯316不锈钢 大容量便携车载水杯 商务送礼优选',
  '轻薄防晒衣女UPF50+ 凉感透气冰丝防晒服 户外骑行防紫外线',
  '家用迷你空气炸锅4.5L 可视窗无油低脂 宿舍智能预约多功能',
  '人体工学电脑椅 护腰透气网布 久坐不累电竞办公椅 旗舰店正品',
  '氨基酸温和洁面乳 深层清洁控油保湿 敏感肌适用 买一送一',
  '全自动意式浓缩咖啡机 现磨奶泡一体 家用小型办公室桌面款',
  '超轻碳纤维羽毛球拍 进攻型耐打高磅 专业训练比赛套装',
  '便携折叠露营推车 加粗碳钢车架 越野宽轮 户外野餐买菜神车',
  '机械键盘87键三模热插拔 客制化静音红轴 RGB背光 办公游戏两用',
  '天然乳胶护颈枕 泰国进口颗粒按摩 助眠缓解颈椎疲劳 透气枕套',
  '冻干草莓脆果干 0添加蔗糖网红休闲零食 办公室下午茶大礼包',
  '智能体脂秤精准家用 蓝牙连接APP测28项数据 充电款钢化玻璃',
  '极简真皮双肩包 男士15.6寸电脑包 商务出差大容量防水背包',
  '宠物自动喂食器 定时定量远程APP控制 防卡粮猫咪狗狗干粮桶',
  '4K高清行车记录仪 前后双录夜视增强 语音声控24小时停车监控',
  '纯棉四件套裸睡级水洗棉 简约格子床单被套 宿舍1.5m/1.8m床品',
  '复古胶片感便携数码相机 高清微单学生党入门旅游vlog拍照神器',
  '高速吹风机负离子护发 11万转无刷电机 低噪速干不伤发礼盒装',
]

const MOCK_MATERIALS_CONTENT = [
  '用户反馈：物流隔日达非常快，包装严实没有破损，做工细节超出预期，推荐购买！',
  '用户反馈：客服响应很及时，换货流程顺畅，整体体验很不错，会持续复购。',
  '用户反馈：尺码偏小一码，建议大家拍大一码，面料摸起来还算舒服。',
  '用户反馈：电池续航和宣传基本一致，日常通勤用一周充一次电就够了。',
  '用户反馈：外观设计简洁大方，放在办公桌上很百搭，朋友看到也问了链接。',
  '用户反馈：刚拆箱有一点新料味道，通风放了一晚基本散了，性价比挺高。',
  '用户反馈：说明书印刷稍微模糊，找客服要了电子版视频教程才装好。',
  '用户反馈：双十一叠加满减到手价真香，比实体店便宜将近一半！',
  '用户反馈：送给家人的生日礼物，礼盒很有质感，长辈收到非常开心。',
  '用户反馈：App 偶发断连，重启蓝牙后恢复正常，希望后续固件升级优化。',
]

// 人工批量打标预设可选标签
export const MANUAL_TAG_PRESETS = [
  '优质素材',
  '夏季新品',
  '高转化',
  '大促主推',
  '已审核',
  '待复核',
  '首页推荐',
  '爆款潜力',
]

// AI 打标预设场景（仅用于演示展示与 Mock 提示）
export const AI_MODEL_PRESETS = [
  { value: 'qwen-plus-ecom', label: '通义千问 qwen-plus · 电商商品多维打标' },
  { value: 'qwen-turbo-ugc', label: '通义千问 qwen-turbo · 用户评论情感与意图分类' },
  { value: 'qwen-max-audit', label: '通义千问 qwen-max · 内容合规与营销卖点提取' },
]

// 一键生成 Mock 待上传素材
export function generateMockMaterials(count = 20, scene = 'ecommerce') {
  const pool = scene === 'content' ? MOCK_MATERIALS_CONTENT : MOCK_MATERIALS_ECOMMERCE
  const prefix = scene === 'content' ? 'UGC' : 'MAT'
  const ts = String(Date.now()).slice(-4)
  return Array.from({ length: count }, (_, idx) => {
    const base = pool[idx % pool.length]
    const suffix = idx >= pool.length ? `（批次样本 #${idx + 1}）` : ''
    return {
      materialId: `${prefix}-${ts}-${String(idx + 1).padStart(3, '0')}`,
      rawContent: `${base}${suffix}`,
    }
  })
}

function formatNow(offsetMs = 0) {
  const d = new Date(Date.now() + offsetMs)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// 规则引擎（Mock 人工批量打标）
function buildManualTagResult(rawContent, manualTags = []) {
  const tags = new Set(manualTags.length ? manualTags : ['已审核', '人工批量'])
  const matchedRules = []
  if (/限时|满减|买一送一|双十一|性价比/.test(rawContent)) {
    tags.add('促销卖点')
    matchedRules.push('促销关键词规则')
  }
  if (/旗舰|正品|礼盒|商务|优选/.test(rawContent)) {
    tags.add('品质心智')
    matchedRules.push('品质关键词规则')
  }
  if (/夏季|防晒|冰丝|透气/.test(rawContent)) {
    tags.add('应季夏装')
    matchedRules.push('季节标签规则')
  }
  return JSON.stringify({
    source: 'MANUAL_RULE',
    tags: Array.from(tags),
    matchedRules: matchedRules.length ? matchedRules : ['人工批量预设规则'],
  })
}

// 模拟 AI 大模型打标（Mock AI 自动打标）
function buildAiTagResult(rawContent, aiModel = 'qwen-plus-ecom') {
  const tags = []
  let category = '综合日用'
  if (/T恤|防晒|四件套|枕|背包|双肩包/.test(rawContent)) {
    category = '服饰家居'
    tags.push('服饰家居')
  } else if (/耳机|键盘|相机|记录仪|体脂秤|吹风机/.test(rawContent)) {
    category = '数码3C'
    tags.push('数码3C')
  } else if (/炸锅|咖啡机|保温杯|喂食器/.test(rawContent)) {
    category = '生活电器'
    tags.push('生活电器')
  } else if (/露营|羽毛球|户外/.test(rawContent)) {
    category = '运动户外'
    tags.push('运动户外')
  } else if (/洁面|护肤|敏感肌/.test(rawContent)) {
    category = '美妆个护'
    tags.push('美妆个护')
  } else if (/用户反馈/.test(rawContent)) {
    category = '用户口碑'
    tags.push('UGC评论')
  } else {
    tags.push('精选好物')
  }

  let sentiment = '正向'
  if (/偏小|味道|模糊|断连/.test(rawContent)) {
    sentiment = '中性偏建议'
    tags.push('体验改进建议')
  } else if (/非常快|超出预期|推荐|真香|开心|不错/.test(rawContent)) {
    sentiment = '强正向'
    tags.push('高满意度')
  } else {
    tags.push('核心卖点明确')
  }

  if (/限时|满减|买一送一|性价比|真香/.test(rawContent)) tags.push('价格敏感/促销')
  if (/办公|通勤|宿舍|家用|送礼/.test(rawContent)) tags.push('强场景化')

  const confidence = Number((0.86 + Math.random() * 0.13).toFixed(2))
  return JSON.stringify({
    source: 'AI_MODEL',
    model: aiModel,
    category,
    sentiment,
    confidence,
    tags: Array.from(new Set(tags)),
  })
}

// 内存态 Mock 数据库（对应 MySQL label_task + label_task_item，同时实时驱动进度）
let nextTaskId = 1003
let nextItemId = 5000

const tasks = []
const itemsByTaskId = new Map()
const activeTimers = new Map()

// 预置 2 条逼真的历史任务，打开页面即可查看人工打标 & AI 自动打标（含死信失败样本）效果
function initSeedData() {
  if (tasks.length) return

  // 历史任务 1：人工批量打标（全部完成 DONE）
  const t1Id = 1001
  const t1Raw = generateMockMaterials(8, 'ecommerce')
  const t1Items = t1Raw.map((m, idx) => ({
    id: 4001 + idx,
    taskId: t1Id,
    materialId: m.materialId,
    rawContent: m.rawContent,
    tagResult: buildManualTagResult(m.rawContent, ['夏季新品', '优质素材']),
    status: 'DONE',
    retryCount: 0,
    errMsg: null,
    updateTime: formatNow(-25 * 60 * 1000 + idx * 1000),
  }))
  tasks.push({
    id: t1Id,
    taskName: '夏季商品规则批量打标（示例）',
    mode: 'MANUAL_BATCH',
    totalCount: t1Items.length,
    doneCount: t1Items.length,
    failCount: 0,
    status: 'DONE',
    creatorId: 1,
    createTime: formatNow(-26 * 60 * 1000),
    updateTime: formatNow(-25 * 60 * 1000),
  })
  itemsByTaskId.set(t1Id, t1Items)

  // 历史任务 2：AI 自动打标（部分失败 PARTIAL_FAIL，含重试成功与 3 次进死信的样本）
  const t2Id = 1002
  const t2Raw = generateMockMaterials(10, 'content')
  const t2Items = t2Raw.map((m, idx) => {
    if (idx === 3) {
      return {
        id: 4101 + idx,
        taskId: t2Id,
        materialId: m.materialId,
        rawContent: m.rawContent,
        tagResult: buildAiTagResult(m.rawContent, 'qwen-turbo-ugc'),
        status: 'DONE',
        retryCount: 1, // 模拟第 1 次失败后 RocketMQ 重试成功
        errMsg: null,
        updateTime: formatNow(-10 * 60 * 1000 + idx * 1000),
      }
    }
    if (idx === 7) {
      return {
        id: 4101 + idx,
        taskId: t2Id,
        materialId: m.materialId,
        rawContent: m.rawContent,
        tagResult: null,
        status: 'FAILED',
        retryCount: 3, // 模拟连续失败 3 次进死信队列
        errMsg: 'DashScope API 504 Timeout，已达最大重试次数(3)并转入死信队列 %DLQ%tag-task-consumer-group',
        updateTime: formatNow(-9 * 60 * 1000),
      }
    }
    return {
      id: 4101 + idx,
      taskId: t2Id,
      materialId: m.materialId,
      rawContent: m.rawContent,
      tagResult: buildAiTagResult(m.rawContent, 'qwen-turbo-ugc'),
      status: 'DONE',
      retryCount: 0,
      errMsg: null,
      updateTime: formatNow(-10 * 60 * 1000 + idx * 1000),
    }
  })
  tasks.push({
    id: t2Id,
    taskName: '用户评论 AI 情感与卖点打标（示例）',
    mode: 'AI_AUTO',
    totalCount: t2Items.length,
    doneCount: t2Items.length - 1,
    failCount: 1,
    status: 'PARTIAL_FAIL',
    creatorId: 1,
    createTime: formatNow(-12 * 60 * 1000),
    updateTime: formatNow(-9 * 60 * 1000),
  })
  itemsByTaskId.set(t2Id, t2Items)
}

initSeedData()

// 启动异步模拟 Consumer：模仿 RocketMQ 并发消费、阶梯重试与死信落库
function startMockConsumer(task, { manualTags = [], aiModel = 'qwen-plus-ecom', simulateFailure = true }) {
  const items = itemsByTaskId.get(task.id) ?? []
  const isAi = task.mode === 'AI_AUTO'
  // 人工规则批量打标快，AI 自动打标模拟 LLM 并发耗时
  const intervalMs = isAi ? 480 : 220
  const batchSize = isAi ? 2 : 4

  // 记录模拟重试中的明细：itemId -> 剩余需等待的 tick（模拟阶梯延迟）
  const retryBackoff = new Map()
  // 为勾选了“模拟失败重试与死信”的任务预挑 1~2 条演示“重尝试成功”与“最终进死信”
  const forceDlqIds = new Set()
  const forceRetryOnceIds = new Set()
  if (simulateFailure && items.length >= 4) {
    forceRetryOnceIds.add(items[Math.floor(items.length * 0.3)].id)
    if (isAi || items.length >= 8) {
      forceDlqIds.add(items[Math.floor(items.length * 0.7)].id)
    }
  }

  const timer = setInterval(() => {
    task.status = 'RUNNING'
    task.updateTime = formatNow()

    // 找出本轮可消费的明细（PENDING 或已过退避等待的 RETRYING）
    const candidates = []
    for (const item of items) {
      if (item.status === 'DONE' || item.status === 'FAILED') continue
      if (retryBackoff.has(item.id)) {
        const left = retryBackoff.get(item.id) - 1
        if (left > 0) {
          retryBackoff.set(item.id, left)
          continue
        }
        retryBackoff.delete(item.id)
      }
      candidates.push(item)
      if (candidates.length >= batchSize) break
    }

    for (const item of candidates) {
      const hasErrorKeyword = /\[ERROR\]|\[FAIL\]/i.test(item.rawContent)
      const shouldAlwaysFail = forceDlqIds.has(item.id) || hasErrorKeyword
      const shouldRetryOnce = forceRetryOnceIds.has(item.id) && item.retryCount === 0

      if (shouldAlwaysFail) {
        item.retryCount += 1
        item.updateTime = formatNow()
        if (item.retryCount >= 3) {
          item.status = 'FAILED'
          item.errMsg = isAi
            ? 'DashScope 模型超时(504)，重试 3 次失败，已转入死信队列 %DLQ%tag-task-consumer-group'
            : '素材内容校验异常，重试 3 次失败，已转入死信队列 %DLQ%tag-task-consumer-group'
          task.failCount += 1
        } else {
          item.status = 'RUNNING'
          item.errMsg = `消费异常，触发 RocketMQ 第 ${item.retryCount} 次阶梯延迟重试...`
          retryBackoff.set(item.id, item.retryCount + 1)
        }
        continue
      }

      if (shouldRetryOnce) {
        item.retryCount = 1
        item.status = 'RUNNING'
        item.errMsg = '网络抖动(429)，已返回 RECONSUME_LATER 等待第 1 次重试...'
        item.updateTime = formatNow()
        retryBackoff.set(item.id, 2)
        continue
      }

      // 正常消费成功
      item.status = 'DONE'
      item.errMsg = null
      item.tagResult = isAi
        ? buildAiTagResult(item.rawContent, aiModel)
        : buildManualTagResult(item.rawContent, manualTags)
      item.updateTime = formatNow()
      task.doneCount += 1
    }

    // 全部处理完毕，落终态并停止模拟定时器
    if (task.doneCount + task.failCount >= task.totalCount) {
      task.status = task.failCount > 0 ? 'PARTIAL_FAIL' : 'DONE'
      task.updateTime = formatNow()
      clearInterval(timer)
      activeTimers.delete(task.id)
    }
  }, intervalMs)

  activeTimers.set(task.id, timer)
}

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms))

// Mock: POST /tasks/batch-tag
export async function mockSubmitBatchTagTask(payload) {
  await delay(80) // 模拟 MQ 削峰：接口毫秒级返回 taskId
  const taskId = nextTaskId++
  const now = formatNow()
  const rawItems = payload.items ?? []
  const taskItems = rawItems.map((it, idx) => ({
    id: nextItemId++,
    taskId,
    materialId: it.materialId || `MAT-${taskId}-${String(idx + 1).padStart(3, '0')}`,
    rawContent: it.rawContent ?? '',
    tagResult: null,
    status: 'PENDING',
    retryCount: 0,
    errMsg: null,
    updateTime: now,
  }))

  const task = {
    id: taskId,
    taskName: payload.taskName,
    mode: payload.mode,
    totalCount: taskItems.length,
    doneCount: 0,
    failCount: 0,
    status: 'PENDING',
    creatorId: 1,
    createTime: now,
    updateTime: now,
  }

  tasks.unshift(task)
  itemsByTaskId.set(taskId, taskItems)
  startMockConsumer(task, {
    manualTags: payload.manualTags,
    aiModel: payload.aiModel,
    simulateFailure: payload.simulateFailure,
  })

  return { taskId, totalCount: task.totalCount, status: task.status }
}

// Mock: GET /tasks/{taskId}/progress
export async function mockGetTaskProgress(taskId) {
  await delay(60)
  const task = tasks.find((t) => Number(t.id) === Number(taskId))
  if (!task) {
    throw new Error(`任务 #${taskId} 不存在`)
  }
  return {
    taskId: task.id,
    taskType: task.taskType ?? 'INLINE',
    total: task.totalCount,
    done: task.doneCount,
    fail: task.failCount,
    totalShards: task.totalShards ?? 0,
    doneShards: task.doneShards ?? 0,
    failShards: task.failShards ?? 0,
    outputPath: task.outputPath ?? null,
    status: task.status,
  }
}

// Mock: GET /tasks
export async function mockListTasks({ page = 1, pageSize = 10, mode, status } = {}) {
  await delay(90)
  let filtered = [...tasks]
  if (mode) filtered = filtered.filter((t) => t.mode === mode)
  if (status) filtered = filtered.filter((t) => t.status === status)
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize).map((t) => ({ ...t }))
  return { total: filtered.length, rows }
}

// Mock: GET /tasks/{taskId}/items
export async function mockListTaskItems(taskId, { page = 1, pageSize = 10, status } = {}) {
  await delay(80)
  const all = itemsByTaskId.get(Number(taskId)) ?? []
  const filtered = status ? all.filter((i) => i.status === status) : all
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize).map((i) => ({ ...i }))
  return { total: filtered.length, rows }
}

// ===== 千万级文件切片任务 Mock 引擎（label_task_shard + label_task_fail_item）=====
let nextShardId = 80000
let nextFailItemId = 90000
const shardsByTaskId = new Map()
const failItemsByTaskId = new Map()

function startMockShardConsumer(task, shardSize) {
  const shards = shardsByTaskId.get(task.id) ?? []
  const failItems = failItemsByTaskId.get(task.id) ?? []
  const isAi = task.mode === 'AI_AUTO'
  // 模拟先花 600ms 完成大文件流式拆片，再并发消费分片
  setTimeout(() => {
    task.status = 'RUNNING'
    task.updateTime = formatNow()
    let cursor = 0
    // 每轮消费一批分片，总耗时约 15~25 秒跑完 2000 片，方便前端点「查进度」观察跳动
    const shardsPerTick = Math.max(1, Math.ceil(shards.length / (isAi ? 45 : 25)))
    const timer = setInterval(() => {
      const end = Math.min(shards.length, cursor + shardsPerTick)
      for (let i = cursor; i < end; i += 1) {
        const shard = shards[i]
        // 模拟极少量脏数据/超时行进异常表（约每 80 片出现 1 条失败明细，不阻塞整片）
        const failInShard = i > 0 && i % 80 === 0 ? 1 : 0
        shard.status = 'DONE'
        shard.doneCount = shard.rowCount - failInShard
        shard.failCount = failInShard
        shard.checkpointOffset = shard.endOffset
        shard.retryCount = i > 0 && i % 150 === 0 ? 1 : 0
        shard.updateTime = formatNow()

        if (failInShard > 0) {
          const lineNo = shard.shardNo * shardSize + Math.min(42, shard.rowCount)
          failItems.push({
            id: nextFailItemId++,
            taskId: task.id,
            shardId: shard.id,
            shardNo: shard.shardNo,
            lineNo,
            materialId: `MAT-${String(lineNo).padStart(8, '0')}`,
            rawContent: `[ERROR] 样本行 #${lineNo} 格式异常或模型请求超时`,
            errMsg: isAi ? 'AI 接口 429 限流/超时，已落库等待批量重跑' : 'CSV 字段缺失，规则解析失败',
            retryStatus: 'PENDING',
            createTime: formatNow(),
          })
        }
      }
      cursor = end

      // 按分片聚合回写主任务进度（与后端 SUM(label_task_shard) 逻辑一致，天然幂等不超 100%）
      let doneRows = 0
      let failRows = 0
      let doneShards = 0
      for (const s of shards) {
        doneRows += s.doneCount
        failRows += s.failCount
        if (s.status === 'DONE' || s.status === 'FAILED') doneShards += 1
      }
      task.doneCount = doneRows
      task.failCount = failRows
      task.doneShards = doneShards
      task.updateTime = formatNow()

      if (doneShards >= shards.length) {
        task.status = failRows > 0 ? 'PARTIAL_FAIL' : 'DONE'
        task.outputPath = `/tmp/task_${task.id}_result.jsonl`
        task.updateTime = formatNow()
        clearInterval(timer)
        activeTimers.delete(task.id)
      }
    }, 450)
    activeTimers.set(task.id, timer)
  }, 600)
}

// Mock: POST /tasks/shard-tag
export async function mockSubmitShardTagTask(payload) {
  await delay(60) // 仅接收 200 字节文件指针，毫秒级返回
  const taskId = nextTaskId++
  const now = formatNow()
  const totalRows = Number(payload.expectedRows ?? 10_000_000)
  const shardSize = Math.max(500, Number(payload.shardSize ?? 5_000))
  const totalShards = Math.ceil(totalRows / shardSize)
  const avgBytesPerRow = 120

  // 仅在内存构造分片元数据（2000 个轻量对象），绝不构造千万行明细对象
  const shards = Array.from({ length: totalShards }, (_, idx) => {
    const isLast = idx === totalShards - 1
    const rowCount = isLast ? totalRows - idx * shardSize : shardSize
    const startOffset = idx * shardSize * avgBytesPerRow
    const endOffset = startOffset + rowCount * avgBytesPerRow
    return {
      id: nextShardId++,
      taskId,
      shardNo: idx,
      startOffset,
      endOffset,
      checkpointOffset: startOffset,
      rowCount,
      doneCount: 0,
      failCount: 0,
      status: 'PENDING',
      retryCount: 0,
      errMsg: null,
      updateTime: now,
    }
  })

  const task = {
    id: taskId,
    taskName: payload.taskName,
    mode: payload.mode,
    taskType: 'SHARD_FILE',
    filePath: payload.filePath,
    outputPath: null,
    totalCount: totalRows,
    doneCount: 0,
    failCount: 0,
    totalShards,
    doneShards: 0,
    failShards: 0,
    status: 'SPLITTING',
    creatorId: 1,
    createTime: now,
    updateTime: now,
  }

  tasks.unshift(task)
  shardsByTaskId.set(taskId, shards)
  failItemsByTaskId.set(taskId, [])
  startMockShardConsumer(task, shardSize)

  return { taskId, totalCount: totalRows, totalShards, status: task.status }
}

// Mock: GET /tasks/{taskId}/shards
export async function mockListTaskShards(taskId, { page = 1, pageSize = 10, status } = {}) {
  await delay(70)
  const all = shardsByTaskId.get(Number(taskId)) ?? []
  const filtered = status ? all.filter((s) => s.status === status) : all
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize).map((s) => ({ ...s }))
  return { total: filtered.length, rows }
}

// Mock: GET /tasks/{taskId}/fail-items
export async function mockListTaskFailItems(taskId, { page = 1, pageSize = 10 } = {}) {
  await delay(70)
  const all = failItemsByTaskId.get(Number(taskId)) ?? []
  const start = (page - 1) * pageSize
  const rows = all.slice(start, start + pageSize).map((i) => ({ ...i }))
  return { total: all.length, rows }
}

// Mock: POST /tasks/{taskId}/retry-failed
export async function mockRetryTaskFailedItems(taskId) {
  await delay(150)
  const id = Number(taskId)
  const task = tasks.find((t) => Number(t.id) === id)
  const fails = failItemsByTaskId.get(id) ?? []
  const pending = fails.filter((f) => f.retryStatus !== 'RESOLVED')
  for (const item of pending) {
    item.retryStatus = 'RESOLVED'
    item.errMsg = '重跑成功（已补写结果文件）'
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
