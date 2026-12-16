import {
  ApiOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloudUploadOutlined,
  ExperimentOutlined,
  EyeOutlined,
  ReloadOutlined,
  RobotOutlined,
  SyncOutlined,
  TagsOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Col,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ENABLE_PROGRESS_POLLING, getTaskProgress, isTaskMockEnabled, listTasks, setTaskMockEnabled } from '../../api/task'
import CreateShardTaskModal from './CreateShardTaskModal'
import CreateTaskModal from './CreateTaskModal'
import ShardTaskDetailDrawer from './ShardTaskDetailDrawer'
import TaskDetailDrawer from './TaskDetailDrawer'

const fmtTime = (v) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-')

const isShardTask = (t) => t?.taskType === 'SHARD_FILE' || (t?.totalShards ?? 0) > 0 || Boolean(t?.filePath)

const TASK_STATUS_META = {
  PENDING: { label: '排队中', color: 'default', icon: <ClockCircleOutlined /> },
  SPLITTING: { label: '拆片中', color: 'cyan', icon: <SyncOutlined spin /> },
  RUNNING: { label: '消费中', color: 'processing', icon: <SyncOutlined spin /> },
  DONE: { label: '已完成', color: 'success', icon: <CheckCircleOutlined /> },
  PARTIAL_FAIL: { label: '部分失败', color: 'warning', icon: <WarningOutlined /> },
}

const isActiveStatus = (s) => s === 'PENDING' || s === 'SPLITTING' || s === 'RUNNING'

// 批量打标 / AI 自动打标任务管理页：
// 1. 支持一键切换「Mock 模拟模式」与「真实后端联调」
// 2. 支持批量上传 CSV/TXT/JSON 或一键生成 Mock 数据，分别体验人工批量打标(MANUAL_BATCH)与 AI 自动打标(AI_AUTO)
// 3. 提交后自动轮询 GET /tasks/{taskId}/progress 实时更新上传与消费进度，终态自动停止轮询
export default function TaskManage() {
  const { message } = App.useApp()
  const [mockEnabled, setMockEnabled] = useState(() => isTaskMockEnabled())
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [modeFilter, setModeFilter] = useState(undefined)
  const [statusFilter, setStatusFilter] = useState(undefined)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [total, setTotal] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [createNonce, setCreateNonce] = useState(0)
  const [shardCreateOpen, setShardCreateOpen] = useState(false)
  const [shardCreateNonce, setShardCreateNonce] = useState(0)
  const [detailTask, setDetailTask] = useState(null)
  // 最近一次新提交且正在追踪的任务 ID，用于在顶部展示醒目的实时进度面板
  const [highlightTaskId, setHighlightTaskId] = useState(null)
  // 正在手动查询进度的任务 ID（按钮 loading 用）
  const [progressLoadingId, setProgressLoadingId] = useState(null)

  const loadTasks = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await listTasks(
          {
            page,
            pageSize,
            ...(modeFilter ? { mode: modeFilter } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
          mockEnabled,
        )
        setData(res?.rows ?? [])
        setTotal(res?.total ?? 0)
      } catch {
        // 真实后端未就绪或 401/403 提示已由 axios 拦截器统一处理
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [page, pageSize, modeFilter, statusFilter, mockEnabled],
  )

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 挂载或筛选/翻页变化时拉取任务列表
    loadTasks(false)
  }, [loadTasks])

  // 计算当前列表中处于 PENDING / RUNNING 的任务 ID 串，用于驱动定时轮询 /tasks/{taskId}/progress
  const runningKey = useMemo(
    () => data.filter((t) => isActiveStatus(t.status)).map((t) => t.id).join(','),
    [data],
  )

  useEffect(() => {
    if (!ENABLE_PROGRESS_POLLING || !runningKey) return undefined
    const ids = runningKey.split(',').map(Number)
    const timer = setInterval(async () => {
      try {
        const results = await Promise.all(ids.map((id) => getTaskProgress(id).catch(() => null)))
        const progressMap = new Map()
        for (const pg of results) {
          if (pg) progressMap.set(pg.taskId, pg)
        }
        if (!progressMap.size) return

        setData((prev) =>
          prev.map((row) => {
            const pg = progressMap.get(row.id)
            if (!pg) return row
              return {
                ...row,
                totalCount: pg.total || row.totalCount,
                doneCount: pg.done,
                failCount: pg.fail,
                ...(pg.totalShards != null ? { totalShards: pg.totalShards } : {}),
                ...(pg.doneShards != null ? { doneShards: pg.doneShards } : {}),
                ...(pg.outputPath ? { outputPath: pg.outputPath } : {}),
                status: pg.status,
                updateTime: dayjs().format('YYYY-MM-DD HH:mm:ss'),
              }
          }),
        )
      } catch {
        // ignore polling error
      }
    }, 800)

    return () => clearInterval(timer)
  }, [runningKey])

  // 手动点击请求一次 GET /tasks/{taskId}/progress（方便后端联调）
  const handleCheckProgress = async (taskId) => {
    setProgressLoadingId(taskId)
    try {
      const pg = await getTaskProgress(taskId)
      setData((prev) =>
        prev.map((row) =>
          row.id === taskId
            ? {
                ...row,
                totalCount: pg.total || row.totalCount,
                doneCount: pg.done,
                failCount: pg.fail,
                ...(pg.totalShards != null ? { totalShards: pg.totalShards } : {}),
                ...(pg.doneShards != null ? { doneShards: pg.doneShards } : {}),
                ...(pg.outputPath ? { outputPath: pg.outputPath } : {}),
                status: pg.status,
                updateTime: dayjs().format('YYYY-MM-DD HH:mm:ss'),
              }
            : row,
        ),
      )
      message.success(
        pg.totalShards
          ? `任务 #${taskId}：分片 ${pg.doneShards ?? 0}/${pg.totalShards}，成功 ${pg.done.toLocaleString()} / 失败 ${pg.fail} / 共 ${pg.total.toLocaleString()}（${pg.status}）`
          : `任务 #${taskId} 进度：成功 ${pg.done} / 失败 ${pg.fail} / 共 ${pg.total}（${pg.status}）`,
      )
    } catch {
      // 错误提示已由 axios 拦截器处理
    } finally {
      setProgressLoadingId(null)
    }
  }

  // 切换 Mock / 真实后端模式
  const handleToggleMock = (checked) => {
    setTaskMockEnabled(checked)
    setMockEnabled(checked)
    setHighlightTaskId(null)
    setDetailTask(null)
    setPage(1)
    message.info(
      checked
        ? '已切换为 Mock 模拟模式（纯前端模拟 RocketMQ 异步消费、重试与死信）'
        : '已切换为真实后端联调模式（请求将发往 /api/tasks/*）',
    )
  }

  // 顶部高亮监控任务：优先显示最近提交的任务，其次显示第一个正在运行中的任务
  const activeMonitorTask = useMemo(() => {
    if (highlightTaskId) {
      const hit = data.find((t) => t.id === highlightTaskId)
      if (hit) return hit
    }
    return data.find((t) => isActiveStatus(t.status)) ?? null
  }, [data, highlightTaskId])

  // 顶部统计汇总（基于当前页数据实时计算）
  const stats = useMemo(() => {
    let running = 0
    let doneItems = 0
    let failItems = 0
    for (const t of data) {
      if (isActiveStatus(t.status)) running += 1
      doneItems += t.doneCount ?? 0
      failItems += t.failCount ?? 0
    }
    return { totalTasks: total, running, doneItems, failItems }
  }, [data, total])

  const columns = [
    { title: '任务 ID', dataIndex: 'id', width: 90, render: (v) => <Typography.Text strong>#{v}</Typography.Text> },
    {
      title: '任务名称',
      dataIndex: 'taskName',
      width: 240,
      ellipsis: true,
      render: (name, record) => (
        <Space size={6}>
          {isShardTask(record) && (
            <Tag color="orange" icon={<ThunderboltOutlined />} style={{ marginInlineEnd: 0 }}>
              切片
            </Tag>
          )}
          <span>{name}</span>
        </Space>
      ),
    },
    {
      title: '打标模式（MQ Tag）',
      dataIndex: 'mode',
      width: 165,
      render: (m) =>
        m === 'AI_AUTO' ? (
          <Tag color="purple" icon={<RobotOutlined />}>
            AI 自动打标
          </Tag>
        ) : (
          <Tag color="blue" icon={<TagsOutlined />}>
            人工批量打标
          </Tag>
        ),
    },
    {
      title: '实时消费进度',
      key: 'progress',
      width: 260,
      render: (_, record) => {
        const totalCnt = record.totalCount ?? 0
        const doneCnt = record.doneCount ?? 0
        const failCnt = record.failCount ?? 0
        const processed = doneCnt + failCnt
        const pct = totalCnt > 0 ? Math.min(100, Math.round((processed / totalCnt) * 100)) : 0
        const okPct = totalCnt > 0 ? Math.min(100, Math.round((doneCnt / totalCnt) * 100)) : 0
        const running = isActiveStatus(record.status)
        return (
          <div style={{ minWidth: 210 }}>
            <Progress
              size="small"
              percent={pct}
              success={{ percent: okPct }}
              status={running ? 'active' : failCnt > 0 ? 'exception' : 'success'}
            />
            <Space size={10} style={{ fontSize: 12, color: '#666' }} wrap>
              <span>
                成功 <strong style={{ color: '#52c41a' }}>{doneCnt.toLocaleString()}</strong>
              </span>
              {failCnt > 0 && (
                <span>
                  失败 <strong style={{ color: '#ff4d4f' }}>{failCnt.toLocaleString()}</strong>
                </span>
              )}
              <span>/ 共 {totalCnt.toLocaleString()} 条</span>
              {isShardTask(record) && (record.totalShards ?? 0) > 0 && (
                <Tag color="orange" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                  {record.doneShards ?? 0}/{record.totalShards} 片
                </Tag>
              )}
            </Space>
          </div>
        )
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 115,
      render: (s) => {
        const meta = TASK_STATUS_META[s] ?? { label: s, color: 'default' }
        return (
          <Tag color={meta.color} icon={meta.icon}>
            {meta.label}
          </Tag>
        )
      },
    },
    { title: '创建时间', dataIndex: 'createTime', width: 175, render: fmtTime },
    {
      title: '操作',
      key: 'action',
      width: 190,
      render: (_, record) => (
        <Space size={0}>
          <Button
            type="link"
            size="small"
            icon={<SyncOutlined spin={progressLoadingId === record.id} />}
            onClick={() => handleCheckProgress(record.id)}
          >
            查进度
          </Button>
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => setDetailTask(record)}>
            查看明细
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {/* 模式说明与快速切换栏 */}
      <Alert
        type={mockEnabled ? 'info' : 'success'}
        showIcon
        icon={mockEnabled ? <ExperimentOutlined /> : <ApiOutlined />}
        message={
          <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
            <span>
              {mockEnabled
                ? '当前处于 Mock 演示模式：纯前端模拟 RocketMQ（tag-task-topic）并发消费、阶梯重试与死信队列，便于你对照开发后端。'
                : '当前处于真实后端联调模式：已对接 POST /tasks/batch-tag、GET /tasks/{id}/progress、GET /tasks 与明细接口。'}
            </span>
            <Space>
              <Typography.Text style={{ fontSize: 13 }}>数据源：</Typography.Text>
              <Switch
                checked={mockEnabled}
                onChange={handleToggleMock}
                checkedChildren="Mock 演示"
                unCheckedChildren="真实后端"
              />
            </Space>
          </Space>
        }
      />

      {/* 顶部统计卡片 */}
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="打标任务总数" value={stats.totalTasks} suffix="个" />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="队列消费中任务"
              value={stats.running}
              suffix="个"
              valueStyle={{ color: stats.running > 0 ? '#1677ff' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="当前页已完成素材" value={stats.doneItems} suffix="条" valueStyle={{ color: '#52c41a' }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="当前页失败 / 死信"
              value={stats.failItems}
              suffix="条"
              valueStyle={{ color: stats.failItems > 0 ? '#ff4d4f' : undefined }}
            />
          </Card>
        </Col>
      </Row>

      {/* 实时进度追踪面板（提交新任务或有任务运行时自动亮起） */}
      {activeMonitorTask && (
        <Card
          size="small"
          title={
            <Space>
              <Badge status={isActiveStatus(activeMonitorTask.status) ? 'processing' : activeMonitorTask.failCount > 0 ? 'warning' : 'success'} />
              <span>
                实时进度追踪：#{activeMonitorTask.id} {activeMonitorTask.taskName}
              </span>
              <Tag color={activeMonitorTask.mode === 'AI_AUTO' ? 'purple' : 'blue'}>
                Tag: {activeMonitorTask.mode}
              </Tag>
            </Space>
          }
          extra={
            <Space>
              <Button
                size="small"
                type="primary"
                ghost
                icon={<SyncOutlined spin={progressLoadingId === activeMonitorTask.id} />}
                onClick={() => handleCheckProgress(activeMonitorTask.id)}
              >
                查询进度
              </Button>
              <Button size="small" icon={<EyeOutlined />} onClick={() => setDetailTask(activeMonitorTask)}>
                实时查看明细
              </Button>
              {!isActiveStatus(activeMonitorTask.status) && (
                <Button size="small" type="text" onClick={() => setHighlightTaskId(null)}>
                  收起
                </Button>
              )}
            </Space>
          }
        >
          {(() => {
            const totalCnt = activeMonitorTask.totalCount ?? 0
            const doneCnt = activeMonitorTask.doneCount ?? 0
            const failCnt = activeMonitorTask.failCount ?? 0
            const processed = doneCnt + failCnt
            const pct = totalCnt > 0 ? Math.min(100, Math.round((processed / totalCnt) * 100)) : 0
            const okPct = totalCnt > 0 ? Math.min(100, Math.round((doneCnt / totalCnt) * 100)) : 0
            const running = isActiveStatus(activeMonitorTask.status)
            return (
              <Space direction="vertical" size={6} style={{ width: '100%' }}>
                <Progress
                  percent={pct}
                  success={{ percent: okPct }}
                  status={running ? 'active' : failCnt > 0 ? 'exception' : 'success'}
                />
                <Space size={20} wrap style={{ fontSize: 13 }}>
                  <span>
                    Topic：<code>tag-task-topic</code>
                  </span>
                  <span>
                    进度轮询：
                    {!ENABLE_PROGRESS_POLLING ? (
                      <Tag color="default">已暂停（开发完可一键恢复）</Tag>
                    ) : running ? (
                      <Tag color="processing">每 0.8s 自动刷新中</Tag>
                    ) : (
                      <Tag color="success">已到达终态，停止轮询</Tag>
                    )}
                  </span>
                  <span>
                    已完成：<strong style={{ color: '#52c41a' }}>{doneCnt}</strong> / 失败死信：
                    <strong style={{ color: failCnt > 0 ? '#ff4d4f' : '#999' }}>{failCnt}</strong> / 总计：
                    <strong>{totalCnt}</strong>
                  </span>
                </Space>
              </Space>
            )
          })()}
        </Card>
      )}

      {/* 任务列表 */}
      <Card
        title="批量打标任务列表"
        extra={
          <Space wrap>
            <Select
              allowClear
              placeholder="按模式筛选"
              style={{ width: 145 }}
              value={modeFilter}
              onChange={(v) => {
                setPage(1)
                setModeFilter(v)
              }}
              options={[
                { label: '人工批量打标', value: 'MANUAL_BATCH' },
                { label: 'AI 自动打标', value: 'AI_AUTO' },
              ]}
            />
            <Select
              allowClear
              placeholder="按状态筛选"
              style={{ width: 130 }}
              value={statusFilter}
              onChange={(v) => {
                setPage(1)
                setStatusFilter(v)
              }}
              options={[
                { label: '排队中', value: 'PENDING' },
                { label: '消费中', value: 'RUNNING' },
                { label: '已完成', value: 'DONE' },
                { label: '部分失败', value: 'PARTIAL_FAIL' },
              ]}
            />
            <Button icon={<ReloadOutlined />} onClick={() => loadTasks(false)} loading={loading}>
              刷新
            </Button>
            {/* 后端给 POST /tasks/batch-tag 加上 @RequiresPermissions("task:add") 并在 permission 表插入 task:add 后，可改为 <AuthButton perm="task:add" ...> */}
            <Button
              type="primary"
              icon={<CloudUploadOutlined />}
              onClick={() => {
                setCreateNonce((n) => n + 1)
                setCreateOpen(true)
              }}
            >
              发起批量打标
            </Button>
            <Button
              icon={<ThunderboltOutlined />}
              style={{ borderColor: '#fa8c16', color: '#d46b08' }}
              onClick={() => {
                setShardCreateNonce((n) => n + 1)
                setShardCreateOpen(true)
              }}
            >
              千万级切片任务
            </Button>
          </Space>
        }
      >
        <Table
          rowKey="id"
          columns={columns}
          dataSource={data}
          loading={loading}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条任务`,
          }}
          onChange={(pg) => {
            setPage(pg.current ?? 1)
            setPageSize(pg.pageSize ?? 10)
          }}
        />
      </Card>

      {createOpen && (
        <CreateTaskModal
          key={createNonce}
          open
          mockEnabled={mockEnabled}
          onCancel={() => setCreateOpen(false)}
          onSuccess={(taskId) => {
            setCreateOpen(false)
            if (taskId != null) setHighlightTaskId(taskId)
            setPage(1)
            loadTasks(false)
          }}
        />
      )}

      {shardCreateOpen && (
        <CreateShardTaskModal
          key={shardCreateNonce}
          open
          mockEnabled={mockEnabled}
          onCancel={() => setShardCreateOpen(false)}
          onSuccess={(taskId) => {
            setShardCreateOpen(false)
            if (taskId != null) setHighlightTaskId(taskId)
            setPage(1)
            loadTasks(false)
          }}
        />
      )}

      {detailTask &&
        (() => {
          const latest = data.find((t) => t.id === detailTask.id) ?? detailTask
          if (isShardTask(latest)) {
            return (
              <ShardTaskDetailDrawer
                task={latest}
                onClose={() => setDetailTask(null)}
                onTaskUpdated={(pg) => {
                  setData((prev) =>
                    prev.map((row) =>
                      row.id === pg.taskId
                        ? {
                            ...row,
                            totalCount: pg.total || row.totalCount,
                            doneCount: pg.done,
                            failCount: pg.fail,
                            ...(pg.totalShards != null ? { totalShards: pg.totalShards } : {}),
                            ...(pg.doneShards != null ? { doneShards: pg.doneShards } : {}),
                            ...(pg.outputPath ? { outputPath: pg.outputPath } : {}),
                            status: pg.status,
                          }
                        : row,
                    ),
                  )
                }}
              />
            )
          }
          return <TaskDetailDrawer task={latest} onClose={() => setDetailTask(null)} />
        })()}
    </Space>
  )
}
