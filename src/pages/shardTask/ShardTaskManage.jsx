import {
  ApiOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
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
import {
  ENABLE_SHARD_PROGRESS_POLLING,
  getShardTaskProgress,
  isShardTaskMockEnabled,
  listShardTasks,
  setShardTaskMockEnabled,
} from '../../api/shardTask'
import CreateShardTaskModal from './CreateShardTaskModal'
import ShardTaskDetailDrawer from './ShardTaskDetailDrawer'

const fmtTime = (v) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-')

const fmtBytes = (b) => {
  const num = Number(b ?? 0)
  if (num >= 1024 * 1024 * 1024) return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`
  if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${num} B`
}

const SHARD_TASK_STATUS_META = {
  SPLITTING: { label: '流式拆片中', color: 'cyan', icon: <SyncOutlined spin /> },
  RUNNING: { label: '分片消费中', color: 'processing', icon: <SyncOutlined spin /> },
  DONE: { label: '已完成', color: 'success', icon: <CheckCircleOutlined /> },
  PARTIAL_FAIL: { label: '部分失败', color: 'warning', icon: <WarningOutlined /> },
  FAILED: { label: '任务失败', color: 'error', icon: <CloseCircleOutlined /> },
}

const isActiveStatus = (s) => s === 'SPLITTING' || s === 'RUNNING'

// 千万级文件切片打标独立管理页（路由：/shard-task，接口：/shard-tasks/**）
export default function ShardTaskManage() {
  const { message } = App.useApp()
  const [mockEnabled, setMockEnabled] = useState(() => isShardTaskMockEnabled())
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [modeFilter, setModeFilter] = useState(undefined)
  const [statusFilter, setStatusFilter] = useState(undefined)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [total, setTotal] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [createNonce, setCreateNonce] = useState(0)
  const [detailTask, setDetailTask] = useState(null)
  const [highlightTaskId, setHighlightTaskId] = useState(null)
  const [progressLoadingId, setProgressLoadingId] = useState(null)

  const loadTasks = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await listShardTasks(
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
        // 真实后端未就绪或 401/403 提示已由 axios 拦截器处理
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [page, pageSize, modeFilter, statusFilter, mockEnabled],
  )

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 挂载或筛选/翻页变化时拉取切片任务列表
    loadTasks(false)
  }, [loadTasks])

  const runningKey = useMemo(
    () => data.filter((t) => isActiveStatus(t.status)).map((t) => t.id).join(','),
    [data],
  )

  useEffect(() => {
    if (!ENABLE_SHARD_PROGRESS_POLLING || !runningKey) return undefined
    const ids = runningKey.split(',').map(Number)
    const timer = setInterval(async () => {
      try {
        const results = await Promise.all(ids.map((id) => getShardTaskProgress(id).catch(() => null)))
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
              ...(pg.splitPercent != null ? { splitPercent: pg.splitPercent } : {}),
              ...(pg.scannedBytes != null ? { scannedBytes: pg.scannedBytes } : {}),
              ...(pg.fileSizeBytes != null ? { fileSizeBytes: pg.fileSizeBytes } : {}),
              ...(pg.scannedRows != null ? { scannedRows: pg.scannedRows } : {}),
              ...(pg.createdShards != null ? { createdShards: pg.createdShards } : {}),
              totalCount: pg.total || row.totalCount,
              doneCount: pg.done,
              failCount: pg.fail,
              totalShards: pg.totalShards || row.totalShards,
              doneShards: pg.doneShards,
              outputPath: pg.outputPath ?? row.outputPath,
              status: pg.status,
              updateTime: dayjs().format('YYYY-MM-DD HH:mm:ss'),
            }
          }),
        )
      } catch {
        // ignore polling error
      }
    }, 1000)

    return () => clearInterval(timer)
  }, [runningKey])

  const applyProgressToList = (pg) => {
    setData((prev) =>
      prev.map((row) =>
        row.id === pg.taskId
          ? {
              ...row,
              ...(pg.splitPercent != null ? { splitPercent: pg.splitPercent } : {}),
              ...(pg.scannedBytes != null ? { scannedBytes: pg.scannedBytes } : {}),
              ...(pg.fileSizeBytes != null ? { fileSizeBytes: pg.fileSizeBytes } : {}),
              ...(pg.scannedRows != null ? { scannedRows: pg.scannedRows } : {}),
              ...(pg.createdShards != null ? { createdShards: pg.createdShards } : {}),
              totalCount: pg.total || row.totalCount,
              doneCount: pg.done,
              failCount: pg.fail,
              totalShards: pg.totalShards || row.totalShards,
              doneShards: pg.doneShards,
              outputPath: pg.outputPath ?? row.outputPath,
              status: pg.status,
              updateTime: dayjs().format('YYYY-MM-DD HH:mm:ss'),
            }
          : row,
      ),
    )
  }

  // 手动请求一次 GET /shard-tasks/{taskId}/progress
  const handleCheckProgress = async (taskId) => {
    setProgressLoadingId(taskId)
    try {
      const pg = await getShardTaskProgress(taskId)
      applyProgressToList(pg)
      if (pg.status === 'SPLITTING') {
        message.success(
          `切片任务 #${taskId} 扫描落片中：${pg.splitPercent ?? 0}%（已读 ${fmtBytes(pg.scannedBytes)} / ${fmtBytes(pg.fileSizeBytes)}，已扫 ${(pg.scannedRows ?? 0).toLocaleString()} 行，已落库 ${pg.createdShards ?? 0} 片）`,
        )
      } else {
        message.success(
          `切片任务 #${taskId}：分片 ${pg.doneShards}/${pg.totalShards}，成功 ${pg.done.toLocaleString()} / 失败 ${pg.fail.toLocaleString()} / 共 ${pg.total.toLocaleString()}（${pg.status}）`,
        )
      }
    } catch {
      // 错误提示已由拦截器处理
    } finally {
      setProgressLoadingId(null)
    }
  }

  const handleToggleMock = (checked) => {
    setShardTaskMockEnabled(checked)
    setMockEnabled(checked)
    setHighlightTaskId(null)
    setDetailTask(null)
    setPage(1)
    message.info(
      checked
        ? '已切换为 Mock 演示模式（前端模拟千万行流式切分、2000 分片并发消费与异常重跑）'
        : '已切换为真实后端联调模式（请求将发往独立接口 /api/shard-tasks/*）',
    )
  }

  const activeMonitorTask = useMemo(() => {
    if (highlightTaskId) {
      const hit = data.find((t) => t.id === highlightTaskId)
      if (hit) return hit
    }
    return data.find((t) => isActiveStatus(t.status)) ?? null
  }, [data, highlightTaskId])

  const stats = useMemo(() => {
    let running = 0
    let doneRows = 0
    let failRows = 0
    for (const t of data) {
      if (isActiveStatus(t.status)) running += 1
      doneRows += t.doneCount ?? 0
      failRows += t.failCount ?? 0
    }
    return { totalTasks: total, running, doneRows, failRows }
  }, [data, total])

  const columns = [
    { title: '任务 ID', dataIndex: 'id', width: 85, render: (v) => <Typography.Text strong>#{v}</Typography.Text> },
    {
      title: '任务名称 / 文件路径',
      dataIndex: 'taskName',
      width: 260,
      render: (name, record) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {record.filePath}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '队列隔离模式',
      dataIndex: 'mode',
      width: 155,
      render: (m) =>
        m === 'AI_AUTO' ? (
          <Tag color="purple" icon={<RobotOutlined />}>
            AI 慢队列
          </Tag>
        ) : (
          <Tag color="blue" icon={<TagsOutlined />}>
            规则快队列
          </Tag>
        ),
    },
    {
      title: '分片与行级消费进度',
      key: 'progress',
      width: 280,
      render: (_, record) => {
        if (record.status === 'SPLITTING') {
          const splitPct = Math.min(100, record.splitPercent ?? 0)
          return (
            <div style={{ minWidth: 230 }}>
              <Progress size="small" percent={splitPct} status="active" strokeColor="#13c2c2" />
              <Space size={8} style={{ fontSize: 12, color: '#666' }} wrap>
                <Tag color="cyan" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                  落片中 {record.createdShards ?? 0} 片
                </Tag>
                <span>
                  {fmtBytes(record.scannedBytes)} / {fmtBytes(record.fileSizeBytes)}
                </span>
                <span>已扫 {(record.scannedRows ?? 0).toLocaleString()} 行</span>
              </Space>
            </div>
          )
        }
        const totalCnt = record.totalCount ?? 0
        const doneCnt = record.doneCount ?? 0
        const failCnt = record.failCount ?? 0
        const processed = doneCnt + failCnt
        const pct = totalCnt > 0 ? Math.min(100, Math.round((processed / totalCnt) * 100)) : 0
        const okPct = totalCnt > 0 ? Math.min(100, Math.round((doneCnt / totalCnt) * 100)) : 0
        const running = isActiveStatus(record.status)
        return (
          <div style={{ minWidth: 230 }}>
            <Progress
              size="small"
              percent={pct}
              success={{ percent: okPct }}
              status={running ? 'active' : failCnt > 0 ? 'exception' : 'success'}
            />
            <Space size={8} style={{ fontSize: 12, color: '#666' }} wrap>
              <Tag color="orange" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                {record.doneShards ?? 0}/{record.totalShards ?? 0} 片
              </Tag>
              <span>
                成功 <strong style={{ color: '#52c41a' }}>{doneCnt.toLocaleString()}</strong>
              </span>
              {failCnt > 0 && (
                <span>
                  失败 <strong style={{ color: '#ff4d4f' }}>{failCnt.toLocaleString()}</strong>
                </span>
              )}
              <span>/ {totalCnt.toLocaleString()} 行</span>
            </Space>
          </div>
        )
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (s) => {
        const meta = SHARD_TASK_STATUS_META[s] ?? { label: s, color: 'default' }
        return (
          <Tag color={meta.color} icon={meta.icon}>
            {meta.label}
          </Tag>
        )
      },
    },
    { title: '创建时间', dataIndex: 'createTime', width: 170, render: fmtTime },
    {
      title: '操作',
      key: 'action',
      width: 205,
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
            分片 / 失败明细
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Alert
        type={mockEnabled ? 'info' : 'success'}
        showIcon
        icon={mockEnabled ? <ExperimentOutlined /> : <ApiOutlined />}
        message={
          <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
            <span>
              {mockEnabled
                ? '当前为独立 Mock 演示模式：模拟 1000 万行流式切片（shard_tag_task / shard_tag_shard / shard_tag_fail_item），与旧「批量打标」彻底解耦。'
                : '当前为真实后端联调模式：已对接独立接口 POST /shard-tasks、GET /shard-tasks/{id}/progress、/shards、/fail-items 与 /retry-failed。'}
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

      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="切片任务总数" value={stats.totalTasks} suffix="个" />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="执行中切片任务"
              value={stats.running}
              suffix="个"
              valueStyle={{ color: stats.running > 0 ? '#1677ff' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="当前页已完成行数" value={stats.doneRows} suffix="行" valueStyle={{ color: '#52c41a' }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="当前页异常行数"
              value={stats.failRows}
              suffix="行"
              valueStyle={{ color: stats.failRows > 0 ? '#ff4d4f' : undefined }}
            />
          </Card>
        </Col>
      </Row>

      {activeMonitorTask && (
        <Card
          size="small"
          title={
            <Space>
              <Badge
                status={
                  isActiveStatus(activeMonitorTask.status)
                    ? 'processing'
                    : (activeMonitorTask.failCount ?? 0) > 0
                      ? 'warning'
                      : 'success'
                }
              />
              <span>
                切片进度追踪：#{activeMonitorTask.id} {activeMonitorTask.taskName}
              </span>
              <Tag color="orange">
                {activeMonitorTask.doneShards ?? 0}/{activeMonitorTask.totalShards ?? 0} 片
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
                查看分片与失败项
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
            if (activeMonitorTask.status === 'SPLITTING') {
              const splitPct = Math.min(100, activeMonitorTask.splitPercent ?? 0)
              return (
                <Space direction="vertical" size={6} style={{ width: '100%' }}>
                  <Progress percent={splitPct} status="active" strokeColor="#13c2c2" />
                  <Space size={20} wrap style={{ fontSize: 13 }}>
                    <Tag color="cyan">阶段 1/2：大文件流式扫描并分批落库 shard_tag_shard</Tag>
                    <span>
                      字节进度：<strong>{fmtBytes(activeMonitorTask.scannedBytes)}</strong> /{' '}
                      <strong>{fmtBytes(activeMonitorTask.fileSizeBytes)}</strong>
                    </span>
                    <span>
                      已扫描行数：<strong>{(activeMonitorTask.scannedRows ?? 0).toLocaleString()}</strong> 行
                    </span>
                    <span>
                      已落库分片：<strong>{activeMonitorTask.createdShards ?? 0}</strong> 片
                    </span>
                  </Space>
                </Space>
              )
            }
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
                    Topic：<code>shard-tag-topic</code>
                  </span>
                  <span>
                    轮询状态：
                    {!ENABLE_SHARD_PROGRESS_POLLING ? (
                      <Tag color="default">手动点「查进度」触发（联调模式）</Tag>
                    ) : running ? (
                      <Tag color="processing">每 1s 自动刷新中</Tag>
                    ) : (
                      <Tag color="success">已到达终态</Tag>
                    )}
                  </span>
                  <span>
                    已完成：<strong style={{ color: '#52c41a' }}>{doneCnt.toLocaleString()}</strong> / 失败异常：
                    <strong style={{ color: failCnt > 0 ? '#ff4d4f' : '#999' }}>{failCnt.toLocaleString()}</strong> / 总计：
                    <strong>{totalCnt.toLocaleString()}</strong> 行
                  </span>
                </Space>
              </Space>
            )
          })()}
        </Card>
      )}

      <Card
        title="千万级文件切片任务列表"
        extra={
          <Space wrap>
            <Select
              allowClear
              placeholder="按队列模式筛选"
              style={{ width: 150 }}
              value={modeFilter}
              onChange={(v) => {
                setPage(1)
                setModeFilter(v)
              }}
              options={[
                { label: '规则快队列', value: 'MANUAL_BATCH' },
                { label: 'AI 慢队列', value: 'AI_AUTO' },
              ]}
            />
            <Select
              allowClear
              placeholder="按状态筛选"
              style={{ width: 135 }}
              value={statusFilter}
              onChange={(v) => {
                setPage(1)
                setStatusFilter(v)
              }}
              options={[
                { label: '流式拆片中', value: 'SPLITTING' },
                { label: '分片消费中', value: 'RUNNING' },
                { label: '已完成', value: 'DONE' },
                { label: '部分失败', value: 'PARTIAL_FAIL' },
                { label: '任务失败', value: 'FAILED' },
              ]}
            />
            <Button icon={<ReloadOutlined />} onClick={() => loadTasks(false)} loading={loading}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              onClick={() => {
                setCreateNonce((n) => n + 1)
                setCreateOpen(true)
              }}
            >
              新建千万级切片任务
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
            showTotal: (t) => `共 ${t} 条切片任务`,
          }}
          onChange={(pg) => {
            setPage(pg.current ?? 1)
            setPageSize(pg.pageSize ?? 10)
          }}
        />
      </Card>

      {createOpen && (
        <CreateShardTaskModal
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

      {detailTask && (
        <ShardTaskDetailDrawer
          task={data.find((t) => t.id === detailTask.id) ?? detailTask}
          onClose={() => setDetailTask(null)}
          onTaskUpdated={applyProgressToList}
        />
      )}
    </Space>
  )
}
