import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  RedoOutlined,
  ReloadOutlined,
  RobotOutlined,
  SyncOutlined,
  TagsOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { App, Button, Descriptions, Drawer, Progress, Segmented, Space, Table, Tabs, Tag, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useState } from 'react'
import {
  ENABLE_SHARD_PROGRESS_POLLING,
  getShardTaskProgress,
  listShardTaskFailItems,
  listShardTaskShards,
  retryShardTaskFailedItems,
} from '../../api/shardTask'

const fmtTime = (v) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-')

const fmtBytes = (b) => {
  const num = Number(b ?? 0)
  if (num >= 1024 * 1024 * 1024) return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`
  if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${num} B`
}

const fmtBigNum = (n) => {
  const num = Number(n ?? 0)
  if (num >= 10_000) {
    return `${(num / 10_000).toFixed(num % 10_000 === 0 ? 0 : 2)}万`
  }
  return num.toLocaleString()
}

const SHARD_STATUS_META = {
  PENDING: { label: '排队中', color: 'default', icon: <ClockCircleOutlined /> },
  RUNNING: { label: '消费中', color: 'processing', icon: <SyncOutlined spin /> },
  DONE: { label: '已完成', color: 'success', icon: <CheckCircleOutlined /> },
  FAILED: { label: '分片失败', color: 'error', icon: <CloseCircleOutlined /> },
}

const RETRY_STATUS_META = {
  PENDING: { label: '待重跑', color: 'error' },
  RESOLVED: { label: '已修复', color: 'success' },
}

// 千万级文件切片任务详情抽屉（独立对接 /shard-tasks/{id}/shards、fail-items、retry-failed）
export default function ShardTaskDetailDrawer({ task, onClose, onTaskUpdated }) {
  const { message } = App.useApp()
  const [activeTab, setActiveTab] = useState('shards')
  const [liveProgress, setLiveProgress] = useState(null)
  const [progressLoading, setProgressLoading] = useState(false)
  const [retrying, setRetrying] = useState(false)

  // 分片表状态
  const [shards, setShards] = useState([])
  const [shardsLoading, setShardsLoading] = useState(false)
  const [shardStatus, setShardStatus] = useState('')
  const [shardPage, setShardPage] = useState(1)
  const [shardPageSize, setShardPageSize] = useState(10)
  const [shardTotal, setShardTotal] = useState(0)

  // 失败明细表状态
  const [failItems, setFailItems] = useState([])
  const [failLoading, setFailLoading] = useState(false)
  const [retryStatusFilter, setRetryStatusFilter] = useState('')
  const [failPage, setFailPage] = useState(1)
  const [failPageSize, setFailPageSize] = useState(10)
  const [failTotal, setFailTotal] = useState(0)

  const taskId = task?.id
  const currentStatus = liveProgress?.status ?? task?.status
  const isRunning = currentStatus === 'SPLITTING' || currentStatus === 'RUNNING'

  const fetchShards = useCallback(
    async (silent = false) => {
      if (!taskId) return
      if (!silent) setShardsLoading(true)
      try {
        const res = await listShardTaskShards(taskId, {
          page: shardPage,
          pageSize: shardPageSize,
          ...(shardStatus ? { status: shardStatus } : {}),
        })
        setShards(res?.rows ?? [])
        setShardTotal(res?.total ?? 0)
      } catch {
        // 错误已由拦截器处理
      } finally {
        if (!silent) setShardsLoading(false)
      }
    },
    [taskId, shardPage, shardPageSize, shardStatus],
  )

  const fetchFailItems = useCallback(
    async (silent = false) => {
      if (!taskId) return
      if (!silent) setFailLoading(true)
      try {
        const res = await listShardTaskFailItems(taskId, {
          page: failPage,
          pageSize: failPageSize,
          ...(retryStatusFilter ? { retryStatus: retryStatusFilter } : {}),
        })
        setFailItems(res?.rows ?? [])
        setFailTotal(res?.total ?? 0)
      } catch {
        // 错误已由拦截器处理
      } finally {
        if (!silent) setFailLoading(false)
      }
    },
    [taskId, failPage, failPageSize, retryStatusFilter],
  )

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 打开抽屉或翻页筛选时加载分片列表
    fetchShards(false)
  }, [fetchShards])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 打开抽屉或翻页筛选时加载失败明细
    fetchFailItems(false)
  }, [fetchFailItems])

  useEffect(() => {
    if (!ENABLE_SHARD_PROGRESS_POLLING || !taskId || !isRunning) return undefined
    const timer = setInterval(async () => {
      try {
        const pg = await getShardTaskProgress(taskId)
        setLiveProgress(pg)
        if (activeTab === 'shards') {
          fetchShards(true)
        } else {
          fetchFailItems(true)
        }
      } catch {
        // ignore
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [taskId, isRunning, activeTab, fetchShards, fetchFailItems])

  const handleCheckProgress = async () => {
    if (!taskId) return
    setProgressLoading(true)
    try {
      const pg = await getShardTaskProgress(taskId)
      setLiveProgress(pg)
      onTaskUpdated?.(pg)
      if (pg.status === 'SPLITTING') {
        message.success(
          `切片任务 #${taskId} 扫描落片中：${pg.splitPercent ?? 0}%（已读 ${fmtBytes(pg.scannedBytes)} / ${fmtBytes(pg.fileSizeBytes)}，已落库 ${pg.createdShards ?? 0} 片）`,
        )
      } else {
        message.success(
          `切片任务 #${taskId}：分片 ${pg.doneShards}/${pg.totalShards}，成功 ${fmtBigNum(pg.done)} / 失败 ${pg.fail} / 共 ${fmtBigNum(pg.total)}（${pg.status}）`,
        )
      }
    } catch {
      // 错误已由拦截器处理
    } finally {
      setProgressLoading(false)
    }
  }

  const handleRetryFailed = async () => {
    if (!taskId) return
    setRetrying(true)
    try {
      const res = await retryShardTaskFailedItems(taskId)
      message.success(res?.message || `已重跑并修复 ${res?.retryCount ?? failTotal} 条失败明细`)
      const pg = await getShardTaskProgress(taskId).catch(() => null)
      if (pg) {
        setLiveProgress(pg)
        onTaskUpdated?.(pg)
      }
      fetchFailItems(false)
      fetchShards(false)
    } catch {
      // 错误已由拦截器处理
    } finally {
      setRetrying(false)
    }
  }

  if (!task) return null

  const totalCount = liveProgress?.total ?? task.totalCount ?? 0
  const doneCount = liveProgress?.done ?? task.doneCount ?? 0
  const failCount = liveProgress?.fail ?? task.failCount ?? 0
  const totalShards = liveProgress?.totalShards ?? task.totalShards ?? 0
  const doneShards = liveProgress?.doneShards ?? task.doneShards ?? 0
  const outputPath = liveProgress?.outputPath ?? task.outputPath
  const processed = doneCount + failCount
  const percent = totalCount > 0 ? Math.min(100, Math.round((processed / totalCount) * 100)) : 0
  const successPercent = totalCount > 0 ? Math.min(100, Math.round((doneCount / totalCount) * 100)) : 0

  const shardColumns = [
    {
      title: '分片号',
      dataIndex: 'shardNo',
      width: 85,
      render: (v) => <Typography.Text strong>#{v}</Typography.Text>,
    },
    {
      title: '字节区间 / 断点游标',
      key: 'offset',
      width: 230,
      render: (_, r) => (
        <Space direction="vertical" size={0} style={{ fontSize: 12 }}>
          <span>
            Offset: <code>{r.startOffset ?? 0}</code> ~ <code>{r.endOffset ?? 0}</code>
          </span>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            Checkpoint: {r.checkpointOffset ?? r.startOffset ?? 0} · 起始行 {Number(r.startLineNo ?? 1).toLocaleString()}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: 'MQ 投递',
      dataIndex: 'mqStatus',
      width: 90,
      render: (s) =>
        s === 'SENT' ? <Tag color="green">已投递</Tag> : <Tag color="gold">{s === 'UNSENT' ? '待补发' : s || '-'}</Tag>,
    },
    {
      title: '片内进度（成功 / 失败 / 行数）',
      key: 'shardProgress',
      width: 230,
      render: (_, r) => {
        const rc = r.rowCount ?? 0
        const dc = r.doneCount ?? 0
        const fc = r.failCount ?? 0
        const pct = rc > 0 ? Math.min(100, Math.round(((dc + fc) / rc) * 100)) : 0
        return (
          <div>
            <Progress size="small" percent={pct} status={r.status === 'FAILED' ? 'exception' : undefined} />
            <span style={{ fontSize: 12, color: '#666' }}>
              <strong style={{ color: '#52c41a' }}>{dc.toLocaleString()}</strong> /{' '}
              <strong style={{ color: fc > 0 ? '#ff4d4f' : '#999' }}>{fc}</strong> / {rc.toLocaleString()} 行
            </span>
          </div>
        )
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 105,
      render: (s) => {
        const meta = SHARD_STATUS_META[s] ?? { label: s, color: 'default' }
        return (
          <Tag color={meta.color} icon={meta.icon}>
            {meta.label}
          </Tag>
        )
      },
    },
    {
      title: '分片重试',
      dataIndex: 'retryCount',
      width: 90,
      render: (cnt) =>
        cnt > 0 ? <Tag color="orange">重试 {cnt} 次</Tag> : <Typography.Text type="secondary">0 次</Typography.Text>,
    },
    {
      title: '异常日志',
      dataIndex: 'errMsg',
      width: 165,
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
    { title: '更新时间', dataIndex: 'updateTime', width: 160, render: fmtTime },
  ]

  const failColumns = [
    {
      title: '分片 / 行号',
      key: 'loc',
      width: 130,
      render: (_, r) => (
        <Space direction="vertical" size={0} style={{ fontSize: 12 }}>
          <span>分片 #{r.shardNo ?? r.shardId}</span>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            第 {Number(r.lineNo ?? 0).toLocaleString()} 行
          </Typography.Text>
        </Space>
      ),
    },
    { title: '素材 ID', dataIndex: 'materialId', width: 150, render: (v) => <Typography.Text strong>{v}</Typography.Text> },
    {
      title: '原始行内容',
      dataIndex: 'rawContent',
      width: 240,
      ellipsis: { showTitle: false },
      render: (t) => (
        <Tooltip title={t} placement="topLeft">
          <span>{t}</span>
        </Tooltip>
      ),
    },
    {
      title: '失败原因',
      dataIndex: 'errMsg',
      width: 220,
      ellipsis: { showTitle: false },
      render: (v) => (
        <Tooltip title={v} placement="topLeft">
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            {v || '-'}
          </Typography.Text>
        </Tooltip>
      ),
    },
    {
      title: '重跑状态',
      dataIndex: 'retryStatus',
      width: 95,
      render: (s) => {
        const meta = RETRY_STATUS_META[s] ?? { label: s || '待重跑', color: 'error' }
        return <Tag color={meta.color}>{meta.label}</Tag>
      },
    },
    { title: '记录时间', dataIndex: 'createTime', width: 160, render: fmtTime },
  ]

  return (
    <Drawer
      title={
        <Space>
          <ThunderboltOutlined style={{ color: '#fa8c16' }} />
          <span>
            千万级切片详情 —— #{task.id} {task.taskName}
          </span>
        </Space>
      }
      open
      onClose={onClose}
      width={1120}
      extra={
        <Space>
          <Button type="primary" ghost icon={<SyncOutlined spin={progressLoading} />} onClick={handleCheckProgress}>
            查进度
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => (activeTab === 'shards' ? fetchShards(false) : fetchFailItems(false))}
            loading={activeTab === 'shards' ? shardsLoading : failLoading}
          >
            刷新列表
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Descriptions bordered size="small" column={2}>
          <Descriptions.Item label="打标队列">
            {task.mode === 'AI_AUTO' ? (
              <Tag color="purple" icon={<RobotOutlined />}>
                AI 慢队列（shard-tag-ai-topic）
              </Tag>
            ) : (
              <Tag color="blue" icon={<TagsOutlined />}>
                规则快队列（shard-tag-manual-topic）
              </Tag>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="分片收口进度">
            <Tag color="orange">
              {doneShards.toLocaleString()} / {totalShards.toLocaleString()} 片已终态
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="输入大文件（filePath）">
            <code>{task.filePath || '-'}</code>
          </Descriptions.Item>
          <Descriptions.Item label="结果输出目录（outputPath）">
            <code>{outputPath || '消费完成后生成输出目录'}</code>
          </Descriptions.Item>
          <Descriptions.Item label="实时进度" span={2}>
            {currentStatus === 'SPLITTING' ? (
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                <Progress
                  percent={Math.min(100, liveProgress?.splitPercent ?? task.splitPercent ?? 0)}
                  status="active"
                  strokeColor="#13c2c2"
                />
                <Space size={16} style={{ fontSize: 12 }} wrap>
                  <Tag color="cyan" style={{ marginInlineEnd: 0 }}>
                    阶段 1/2：流式扫描落片中
                  </Tag>
                  <span>
                    已读字节：<strong>{fmtBytes(liveProgress?.scannedBytes ?? task.scannedBytes)}</strong> /{' '}
                    <strong>{fmtBytes(liveProgress?.fileSizeBytes ?? task.fileSizeBytes)}</strong>
                  </span>
                  <span>
                    已扫行数：<strong>{Number(liveProgress?.scannedRows ?? task.scannedRows ?? 0).toLocaleString()}</strong>
                  </span>
                  <span>
                    已落库分片：<strong>{liveProgress?.createdShards ?? task.createdShards ?? 0}</strong> 片
                  </span>
                </Space>
              </Space>
            ) : (
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                <Progress
                  percent={percent}
                  success={{ percent: successPercent }}
                  status={isRunning ? 'active' : failCount > 0 ? 'exception' : 'success'}
                />
                <Space size={16} style={{ fontSize: 12 }} wrap>
                  <span>
                    总行数：<strong>{totalCount.toLocaleString()}</strong>（{fmtBigNum(totalCount)}）
                  </span>
                  <span style={{ color: '#52c41a' }}>
                    成功：<strong>{doneCount.toLocaleString()}</strong>
                  </span>
                  <span style={{ color: failCount > 0 ? '#ff4d4f' : '#999' }}>
                    失败异常：<strong>{failCount.toLocaleString()}</strong>
                  </span>
                  <span style={{ color: '#1677ff' }}>
                    待处理：<strong>{Math.max(0, totalCount - processed).toLocaleString()}</strong>
                  </span>
                </Space>
              </Space>
            )}
          </Descriptions.Item>
        </Descriptions>

        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          tabBarExtraContent={
            activeTab === 'fails' ? (
              <Button
                type="primary"
                danger
                size="small"
                icon={<RedoOutlined />}
                loading={retrying}
                disabled={failCount === 0 && failTotal === 0}
                onClick={handleRetryFailed}
              >
                一键重跑失败项（POST /retry-failed）
              </Button>
            ) : null
          }
          items={[
            {
              key: 'shards',
              label: `分片监控（${shardTotal.toLocaleString()} 片）`,
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <Segmented
                      value={shardStatus}
                      onChange={(val) => {
                        setShardPage(1)
                        setShardStatus(val)
                      }}
                      options={[
                        { label: '全部分片', value: '' },
                        { label: '已完成', value: 'DONE' },
                        { label: '消费中', value: 'RUNNING' },
                        { label: '排队中', value: 'PENDING' },
                        { label: '分片失败', value: 'FAILED' },
                      ]}
                    />
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      表：shard_tag_shard（含 mq_status 本地消息状态与 checkpoint_offset 断点）
                    </Typography.Text>
                  </div>
                  <Table
                    rowKey="id"
                    size="small"
                    columns={shardColumns}
                    dataSource={shards}
                    loading={shardsLoading}
                    scroll={{ x: 'max-content' }}
                    pagination={{
                      current: shardPage,
                      pageSize: shardPageSize,
                      total: shardTotal,
                      showSizeChanger: true,
                      showTotal: (t) => `共 ${t.toLocaleString()} 个分片`,
                    }}
                    onChange={(pg) => {
                      setShardPage(pg.current ?? 1)
                      setShardPageSize(pg.pageSize ?? 10)
                    }}
                  />
                </Space>
              ),
            },
            {
              key: 'fails',
              label: (
                <Space size={4}>
                  <WarningOutlined style={{ color: failCount > 0 ? '#ff4d4f' : undefined }} />
                  <span>失败异常明细（{failTotal.toLocaleString()} 条）</span>
                </Space>
              ),
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <Segmented
                      value={retryStatusFilter}
                      onChange={(val) => {
                        setFailPage(1)
                        setRetryStatusFilter(val)
                      }}
                      options={[
                        { label: '全部异常', value: '' },
                        { label: '待重跑', value: 'PENDING' },
                        { label: '已修复', value: 'RESOLVED' },
                      ]}
                    />
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      表：shard_tag_fail_item（只落 0.1% 异常行，成功行流式直写输出目录）
                    </Typography.Text>
                  </div>
                  <Table
                    rowKey="id"
                    size="small"
                    columns={failColumns}
                    dataSource={failItems}
                    loading={failLoading}
                    scroll={{ x: 'max-content' }}
                    pagination={{
                      current: failPage,
                      pageSize: failPageSize,
                      total: failTotal,
                      showSizeChanger: true,
                      showTotal: (t) => `共 ${t.toLocaleString()} 条异常明细`,
                    }}
                    onChange={(pg) => {
                      setFailPage(pg.current ?? 1)
                      setFailPageSize(pg.pageSize ?? 10)
                    }}
                  />
                </Space>
              ),
            },
          ]}
        />
      </Space>
    </Drawer>
  )
}
