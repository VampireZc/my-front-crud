import { FileTextOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { Alert, App, Form, Input, InputNumber, Modal, Radio, Segmented, Select, Space, Tag, Typography } from 'antd'
import { useState } from 'react'
import { submitShardTagTask } from '../../api/task'
import { MANUAL_TAG_PRESETS } from '../../api/taskMock'

// 预设数据量级：仅用于快速填入默认本地文件路径与分片大小，前端绝不解析或传输文件行
const SCALE_PRESETS = [
  {
    key: '100k',
    label: '10 万行（快速联调）',
    rows: 100_000,
    shardSize: 5_000,
    filePath: '/tmp/materials_100k.csv',
  },
  {
    key: '1m',
    label: '100 万行（中量压测）',
    rows: 1_000_000,
    shardSize: 10_000,
    filePath: '/tmp/materials_1m.csv',
  },
  {
    key: '10m',
    label: '1000 万行（千万级压测）',
    rows: 10_000_000,
    shardSize: 5_000,
    filePath: '/tmp/materials_10m.csv',
  },
]

function buildDefaultTaskName(mode, scaleLabel) {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const ts = `${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`
  const prefix = mode === 'AI_AUTO' ? 'AI切片打标' : '规则切片打标'
  return `${prefix}_${scaleLabel.split('（')[0]}_${ts}`
}

// 千万级文件切片任务提交弹窗：
// 模拟「大文件直传 OSS / 后端本地落盘后，前端仅提交轻量文件指针 JSON（约 200 字节）」
export default function CreateShardTaskModal({ open, mockEnabled, onCancel, onSuccess }) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [scaleKey, setScaleKey] = useState('10m')
  const [submitting, setSubmitting] = useState(false)

  const mode = Form.useWatch('mode', form) ?? 'MANUAL_BATCH'
  const taskName = Form.useWatch('taskName', form) ?? ''
  const manualTags = Form.useWatch('manualTags', form) ?? []
  const filePath = Form.useWatch('filePath', form) ?? '/tmp/materials_10m.csv'
  const expectedRows = Form.useWatch('expectedRows', form) ?? 10_000_000
  const shardSize = Form.useWatch('shardSize', form) ?? 5_000

  const estimatedShards = shardSize > 0 ? Math.ceil((expectedRows || 0) / shardSize) : 0

  const handleScaleChange = (nextKey) => {
    setScaleKey(nextKey)
    const preset = SCALE_PRESETS.find((p) => p.key === nextKey)
    if (!preset) return
    form.setFieldsValue({
      filePath: preset.filePath,
      expectedRows: preset.rows,
      shardSize: preset.shardSize,
      taskName: buildDefaultTaskName(form.getFieldValue('mode') || 'MANUAL_BATCH', preset.label),
    })
  }

  const handleModeChange = (nextMode) => {
    const preset = SCALE_PRESETS.find((p) => p.key === scaleKey) ?? SCALE_PRESETS[2]
    form.setFieldsValue({
      taskName: buildDefaultTaskName(nextMode, preset.label),
    })
  }

  const previewPayload = {
    taskName: taskName || '千万级切片打标任务',
    mode,
    ...(mode === 'MANUAL_BATCH' ? { manualTags } : {}),
    filePath,
    expectedRows,
    shardSize,
  }

  const handleOk = async () => {
    try {
      const values = await form.validateFields()
      setSubmitting(true)
      const res = await submitShardTagTask({
        taskName: values.taskName.trim(),
        mode: values.mode,
        manualTags: values.mode === 'MANUAL_BATCH' ? values.manualTags ?? [] : undefined,
        filePath: values.filePath.trim(),
        expectedRows: Number(values.expectedRows),
        shardSize: Number(values.shardSize),
      })
      message.success(
        `切片任务 #${res?.taskId ?? ''} 已提交（预计拆分为 ${estimatedShards.toLocaleString()} 个分片，已进入异步拆片队列）`,
      )
      onSuccess?.(res?.taskId)
    } catch (err) {
      if (err?.errorFields) return
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={
        <Space>
          <ThunderboltOutlined style={{ color: '#fa8c16' }} />
          <span>发起千万级文件切片打标任务</span>
          <Tag color={mockEnabled ? 'blue' : 'green'}>{mockEnabled ? 'Mock 演示' : '真实后端'}</Tag>
        </Space>
      }
      open={open}
      onCancel={onCancel}
      onOk={handleOk}
      confirmLoading={submitting}
      okText="提交文件指针（POST /tasks/shard-tag）"
      width={720}
      destroyOnClose
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="千万级数据绝不经前端解析或传 JSON 数组"
        description={
          mockEnabled
            ? '当前为 Mock 模式：提交后模拟 1000 万行按分片拆单、按分片覆盖更新进度、仅落库少量失败明细，并支持一键重跑失败项。'
            : '当前为真实后端模式：接口仅发送约 200 字节的文件路径指针，请先按 PRD 在后端本机生成对应 CSV 文件，由后端流式读取并切片投递 RocketMQ。'
        }
      />

      <Form
        form={form}
        layout="vertical"
        initialValues={{
          mode: 'MANUAL_BATCH',
          taskName: buildDefaultTaskName('MANUAL_BATCH', SCALE_PRESETS[2].label),
          manualTags: ['大促主推', '已审核'],
          filePath: SCALE_PRESETS[2].filePath,
          expectedRows: SCALE_PRESETS[2].rows,
          shardSize: SCALE_PRESETS[2].shardSize,
        }}
      >
        <Form.Item label="快速选择压测规模">
          <Segmented
            block
            value={scaleKey}
            onChange={handleScaleChange}
            options={SCALE_PRESETS.map((p) => ({ label: p.label, value: p.key }))}
          />
        </Form.Item>

        <Form.Item label="打标模式（决定切片路由队列）" name="mode" rules={[{ required: true }]}>
          <Radio.Group optionType="button" buttonStyle="solid" onChange={(e) => handleModeChange(e.target.value)}>
            <Radio.Button value="MANUAL_BATCH">人工规则切片打标（快队列）</Radio.Button>
            <Radio.Button value="AI_AUTO">AI 自动切片打标（慢队列 · 独立限流）</Radio.Button>
          </Radio.Group>
        </Form.Item>

        <Form.Item
          label="任务名称"
          name="taskName"
          rules={[{ required: true, whitespace: true, message: '请输入任务名称' }]}
        >
          <Input maxLength={100} placeholder="例如：千万级商品规则切片打标" />
        </Form.Item>

        {mode === 'MANUAL_BATCH' && (
          <Form.Item
            label="批量预设标签（manualTags）"
            name="manualTags"
            rules={[{ required: true, type: 'array', min: 1, message: '请至少选择一个标签' }]}
          >
            <Select
              mode="tags"
              placeholder="选择或输入自定义标签"
              options={MANUAL_TAG_PRESETS.map((t) => ({ label: t, value: t }))}
            />
          </Form.Item>
        )}

        <Form.Item
          label="大文件路径 / 模拟 OSS 指针（filePath）"
          name="filePath"
          extra="本地开发直接填后端本机 CSV 绝对路径（如 /tmp/materials_10m.csv）；线上可无缝替换为 oss://bucket/xxx.csv"
          rules={[{ required: true, whitespace: true, message: '请输入文件路径或 OSS URL' }]}
        >
          <Input prefix={<FileTextOutlined />} placeholder="/tmp/materials_10m.csv" />
        </Form.Item>

        <Space size={16} style={{ width: '100%' }} align="start">
          <Form.Item
            label="预估总行数（expectedRows）"
            name="expectedRows"
            rules={[{ required: true, message: '请输入预估行数' }]}
            style={{ width: 220 }}
          >
            <InputNumber
              min={1000}
              max={100_000_000}
              step={100_000}
              style={{ width: '100%' }}
              formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
              parser={(v) => Number(String(v || '').replace(/,/g, ''))}
            />
          </Form.Item>

          <Form.Item
            label="每片行数（shardSize）"
            name="shardSize"
            rules={[{ required: true, message: '请输入每片行数' }]}
            style={{ width: 200 }}
          >
            <InputNumber min={500} max={200_000} step={1000} style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item label="预计切片数量">
            <Tag color="orange" style={{ fontSize: 13, padding: '4px 10px' }}>
              约 {estimatedShards.toLocaleString()} 个分片 MQ
            </Tag>
          </Form.Item>
        </Space>

        <Form.Item label="请求体预览（实际发给 POST /tasks/shard-tag 的全部 JSON）" style={{ marginBottom: 0 }}>
          <Typography.Paragraph
            style={{
              marginBottom: 0,
              background: '#fafafa',
              border: '1px solid #f0f0f0',
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 12,
              fontFamily: 'monospace',
              whiteSpace: 'pre-wrap',
            }}
          >
            {JSON.stringify(previewPayload, null, 2)}
          </Typography.Paragraph>
        </Form.Item>
      </Form>
    </Modal>
  )
}
