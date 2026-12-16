import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  ReloadOutlined,
  RobotOutlined,
  SyncOutlined,
  TagsOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { App, Button, Descriptions, Drawer, Progress, Segmented, Space, Table, Tag, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useState } from 'react'
import { ENABLE_PROGRESS_POLLING, getTaskProgress, listTaskItems } from '../../api/task'

const fmtTime = (v) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-')

const ITEM_STATUS_META = {
  PENDING: { label: '排队中', color: 'default', icon: <ClockCircleOutlined /> },
  RUNNING: { label: '处理中', color: 'processing', icon: <SyncOutlined spin /> },
  DONE: { label: '已完成', color: 'success', icon: <CheckCircleOutlined /> },
  FAILED: { label: '失败/死信', color: 'error', icon: <CloseCircleOutlined /> },
}

// 解析 tagResult JSON 字符串为可视化标签组件（兼容非 JSON 文本）
function renderTagResult(raw) {
  if (!raw) return <Typography.Text type="secondary">-</Typography.Text>
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    const tags = Array.isArray(parsed.tags) ? parsed.tags : []
    const isAi = parsed.source === 'AI_MODEL'
    return (
      <Tooltip title={<pre style={{ margin: 0, fontSize: 12 }}>{JSON.stringify(parsed, null, 2)}</pre>} placement="topLeft">
        <Space size={[4, 4]} wrap>
          {tags.map((t) => (
            <Tag key={t} color={isAi ? 'purple' : 'blue'} style={{ marginInlineEnd: 0 }}>
              {t}
            </Tag>
          ))}
          {isAi && parsed.confidence != null && (
            <Tag color="cyan" style={{ marginInlineEnd: 0 }}>
              置信度 {Math.round(parsed.confidence * 100)}%
            </Tag>
          )}
          {isAi && parsed.sentiment && (
            <Tag color={parsed.sentiment.includes('正向') ? 'green' : 'gold'} style={{ marginInlineEnd: 0 }}>
              {parsed.sentiment}
            </Tag>
          )}
        </Space>
      </Tooltip>
    )
  } catch {
    return (
      <Tooltip title={raw}>
        <Typography.Text ellipsis style={{ maxWidth: 240 }}>
          {String(raw)}
        </Typography.Text>
      </Tooltip>
    )
  }
}

// 任务明细抽屉：展示 label_task_item 列表、标注结果可视化、重试次数与死信错误原因
export default function TaskDetailDrawer({ task, onClose }) {
  const { message } = App.useApp()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [progressLoading, setProgressLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [total, setTotal] = useState(0)
  const [liveProgress, setLiveProgress] = useState(null)

  const taskId = task?.id
  const isRunning = (liveProgress?.status ?? task?.status) === 'PENDING' || (liveProgress?.status ?? task?.status) === 'RUNNING'

  const fetchItems = useCallback(
    async (silent = false) => {
      if (!taskId) return
      if (!silent) setLoading(true)
      try {
        const res = await listTaskItems(taskId, {
          page,
          pageSize,
          ...(statusFilter ? { status: statusFilter } : {}),
        })
        setItems(res?.rows ?? [])
        setTotal(res?.total ?? 0)
      } catch {
        // 错误已由拦截器处理
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [taskId, page, pageSize, statusFilter],
  )

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 打开抽屉或切页/筛选时拉取明细
    fetchItems(false)
  }, [fetchItems])

  // 若任务仍在消费中且开启了轮询开关，每 1 秒静默刷新一次当前进度与明细列表
  useEffect(() => {
    if (!ENABLE_PROGRESS_POLLING || !taskId || !isRunning) return undefined
    const timer = setInterval(async () => {
      try {
        const pg = await getTaskProgress(taskId)
        setLiveProgress(pg)
        fetchItems(true)
      } catch {
        // ignore
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [taskId, isRunning, fetchItems])

  // 手动请求一次 GET /tasks/{taskId}/progress
  const handleCheckProgress = async () => {
    if (!taskId) return
    setProgressLoading(true)
    try {
      const pg = await getTaskProgress(taskId)
      setLiveProgress(pg)
      message.success(`任务 #${taskId} 进度：成功 ${pg.done} / 失败 ${pg.fail} / 共 ${pg.total}（${pg.status}）`)
    } catch {
      // 错误已由拦截器处理
    } finally {
      setProgressLoading(false)
    }
  }

  if (!task) return null

  const totalCount = liveProgress?.total ?? task.totalCount ?? 0
  const doneCount = liveProgress?.done ?? task.doneCount ?? 0
  const failCount = liveProgress?.fail ?? task.failCount ?? 0
  const processed = doneCount + failCount
  const percent = totalCount > 0 ? Math.min(100, Math.round((processed / totalCount) * 100)) : 0
  const successPercent = totalCount > 0 ? Math.min(100, Math.round((doneCount / totalCount) * 100)) : 0

  const columns = [
    {
      title: '素材 ID / MQ Keys',
      dataIndex: 'materialId',
      width: 170,
      render: (v, record) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong style={{ fontSize: 13 }}>{v}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            Keys: {task.id}:{record.id}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '待标注内容',
      dataIndex: 'rawContent',
      width: 210,
      ellipsis: { showTitle: false },
      render: (text) => (
        <Tooltip title={text} placement="topLeft">
          <span>{text}</span>
        </Tooltip>
      ),
    },
    {
      title: '标注结果（悬停看原始 JSON）',
      dataIndex: 'tagResult',
      width: 240,
      render: renderTagResult,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 105,
      render: (s) => {
        const meta = ITEM_STATUS_META[s] ?? { label: s, color: 'default' }
        return (
          <Tag color={meta.color} icon={meta.icon}>
            {meta.label}
          </Tag>
        )
      },
    },
    {
      title: '重试 / 死信',
      dataIndex: 'retryCount',
      width: 110,
      render: (cnt, record) => {
        if (!cnt) return <Typography.Text type="secondary">0 次</Typography.Text>
        if (record.status === 'FAILED') {
          return (
            <Tag color="red" icon={<WarningOutlined />}>
              {cnt} 次 · %DLQ%
            </Tag>
          )
        }
        return <Tag color="orange">重试 {cnt} 次</Tag>
      },
    },
    {
      title: '失败 / 重试日志',
      dataIndex: 'errMsg',
      width: 190,
      ellipsis: { showTitle: false },
      render: (v) =>
        v ? (
          <Tooltip title={v} placement="topLeft">
            <Typography.Text type="danger" style={{ fontSize: 12 }}>
              {v}
            </Typography.Text>
          </Tooltip>
        ) : (
          <Typography.Text type="secondary">-</Typography.Text>
        ),
    },
    { title: '更新时间', dataIndex: 'updateTime', width: 165, render: fmtTime },
  ]

  return (
    <Drawer
      title={`任务明细 —— #${task.id} ${task.taskName}`}
      open
      onClose={onClose}
      width={1020}
      extra={
        <Space>
          <Button
            type="primary"
            ghost
            icon={<SyncOutlined spin={progressLoading} />}
            onClick={handleCheckProgress}
          >
            查进度
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => fetchItems(false)} loading={loading}>
            刷新明细
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Descriptions bordered size="small" column={3}>
          <Descriptions.Item label="打标模式">
            {task.mode === 'AI_AUTO' ? (
              <Tag color="purple" icon={<RobotOutlined />}>AI 自动打标（AI_AUTO）</Tag>
            ) : (
              <Tag color="blue" icon={<TagsOutlined />}>人工批量打标（MANUAL_BATCH）</Tag>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="RocketMQ Topic">
            <code>tag-task-topic</code>
          </Descriptions.Item>
          <Descriptions.Item label="创建时间">{fmtTime(task.createTime)}</Descriptions.Item>
          <Descriptions.Item label="实时消费进度" span={3}>
            <Space direction="vertical" size={4} style={{ width: '100%' }}>
              <Progress
                percent={percent}
                success={{ percent: successPercent }}
                status={isRunning ? 'active' : failCount > 0 ? 'exception' : 'success'}
              />
              <Space size={16} style={{ fontSize: 12 }}>
                <span>总计：<strong>{totalCount}</strong></span>
                <span style={{ color: '#52c41a' }}>成功：<strong>{doneCount}</strong></span>
                <span style={{ color: failCount > 0 ? '#ff4d4f' : '#999' }}>失败/死信：<strong>{failCount}</strong></span>
                <span style={{ color: '#1677ff' }}>待处理：<strong>{Math.max(0, totalCount - processed)}</strong></span>
              </Space>
            </Space>
          </Descriptions.Item>
        </Descriptions>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Segmented
            value={statusFilter}
            onChange={(val) => {
              setPage(1)
              setStatusFilter(val)
            }}
            options={[
              { label: '全部明细', value: '' },
              { label: '已完成', value: 'DONE' },
              { label: '处理中', value: 'RUNNING' },
              { label: '排队中', value: 'PENDING' },
              { label: '失败/死信', value: 'FAILED' },
            ]}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            提示：悬停「标注结果」列可查看完整 JSON，Keys 字段可直接到 RocketMQ Dashboard（8180）检索消息轨迹
          </Typography.Text>
        </div>

        <Table
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={items}
          loading={loading}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条明细`,
          }}
          onChange={(pg) => {
            setPage(pg.current ?? 1)
            setPageSize(pg.pageSize ?? 10)
          }}
        />
      </Space>
    </Drawer>
  )
}
