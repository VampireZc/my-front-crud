import {
  CloudUploadOutlined,
  DownloadOutlined,
  InboxOutlined,
  RobotOutlined,
  TagsOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Checkbox,
  Divider,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
} from 'antd'
import { useState } from 'react'
import { submitBatchTagTask } from '../../api/task'
import { AI_MODEL_PRESETS, generateMockMaterials, MANUAL_TAG_PRESETS } from '../../api/taskMock'

const { Dragger } = Upload

// 生成默认任务名（带时分秒，方便区分多次提交）
function defaultTaskName(mode) {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  return mode === 'AI_AUTO' ? `AI自动打标任务_${stamp}` : `人工批量打标任务_${stamp}`
}

// 解析上传的 CSV / TXT / JSON 文件内容为 [{ materialId, rawContent }]
function parseMaterialText(text, fileName = '') {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (!trimmed) return []

  // JSON 格式：支持 [{ materialId, rawContent }] 或 ["文本1", "文本2"]
  if (fileName.endsWith('.json') || trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed)
      if (Array.isArray(arr)) {
        return arr
          .map((item, idx) => {
            if (typeof item === 'string') {
              return { materialId: `JSON-${String(idx + 1).padStart(3, '0')}`, rawContent: item.trim() }
            }
            return {
              materialId: String(item.materialId ?? item.id ?? `JSON-${String(idx + 1).padStart(3, '0')}`).trim(),
              rawContent: String(item.rawContent ?? item.content ?? '').trim(),
            }
          })
          .filter((x) => x.rawContent)
      }
    } catch {
      // 解析 JSON 失败时降级按行解析
    }
  }

  // CSV / TXT 按行解析：支持 "materialId,rawContent" 或单列纯文本
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const result = []
  const ts = String(Date.now()).slice(-4)
  lines.forEach((line, idx) => {
    // 跳过表头行
    if (idx === 0 && /^(material_?id|素材id|id)[,\t]/i.test(line)) {
      return
    }
    const commaIdx = line.indexOf(',')
    if (commaIdx > 0 && commaIdx < 40) {
      const id = line.slice(0, commaIdx).replace(/^"|"$/g, '').trim()
      const content = line.slice(commaIdx + 1).replace(/^"|"$/g, '').trim()
      if (content) {
        result.push({ materialId: id || `FILE-${ts}-${String(result.length + 1).padStart(3, '0')}`, rawContent: content })
        return
      }
    }
    result.push({
      materialId: `FILE-${ts}-${String(result.length + 1).padStart(3, '0')}`,
      rawContent: line,
    })
  })
  return result
}

// 一键下载标准 CSV 示例模板（带 UTF-8 BOM 防止 Excel 打开中文乱码）
function downloadCsvTemplate() {
  const rows = generateMockMaterials(15, 'ecommerce')
  const lines = ['materialId,rawContent', ...rows.map((r) => `${r.materialId},"${r.rawContent}"`)]
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '批量打标素材示例.csv'
  a.click()
  URL.revokeObjectURL(url)
}

const previewColumns = [
  { title: '素材 ID', dataIndex: 'materialId', width: 150, render: (v) => <Tag>{v}</Tag> },
  { title: '待标注内容', dataIndex: 'rawContent', ellipsis: true },
]

// 发起批量打标弹窗：支持 人工批量(MANUAL_BATCH) / AI自动(AI_AUTO) + 文件批量上传 / 一键Mock / 手动粘贴
export default function CreateTaskModal({ open, mockEnabled, onCancel, onSuccess }) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [mode, setMode] = useState('AI_AUTO')
  const [items, setItems] = useState([])
  const [pasteText, setPasteText] = useState('')
  const [fileName, setFileName] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    const curName = form.getFieldValue('taskName') || ''
    if (!curName || /^(AI自动打标任务_|人工批量打标任务_)/.test(curName)) {
      form.setFieldValue('taskName', defaultTaskName(nextMode))
    }
  }

  // 处理本地文件读取（不直接发后端文件接口，解析出素材 JSON 随 /tasks/batch-tag 一起提交）
  const handleBeforeUpload = (file) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const text = String(e.target?.result ?? '')
      const parsed = parseMaterialText(text, file.name.toLowerCase())
      if (!parsed.length) {
        message.warning('未解析到有效素材，请检查文件内容格式')
        return
      }
      setFileName(file.name)
      setItems(parsed)
      message.success(`已从「${file.name}」解析 ${parsed.length} 条待打标素材`)
    }
    reader.readAsText(file, 'utf-8')
    return false
  }

  // 一键填充 Mock 批次数据
  const handleFillMock = (count, scene) => {
    const list = generateMockMaterials(count, scene)
    setFileName('')
    setItems(list)
    message.success(`已生成 ${list.length} 条模拟素材`)
  }

  // 手动粘贴解析
  const handleParsePaste = () => {
    const parsed = parseMaterialText(pasteText, 'paste.txt')
    if (!parsed.length) {
      message.warning('请先输入至少一条待标注文本')
      return
    }
    setFileName('')
    setItems(parsed)
    message.success(`已解析 ${parsed.length} 条待打标素材`)
  }

  // 追加一条带 [ERROR] 标记的素材，专门用于演示消费失败重试 3 次进死信队列
  const handleInjectErrorItem = () => {
    const id = `ERR-${String(Date.now()).slice(-4)}`
    setItems((prev) => [
      ...prev,
      {
        materialId: id,
        rawContent: '[ERROR] 异常模拟素材：用于触发 RocketMQ 阶梯重试 3 次后进入死信队列 %DLQ%',
      },
    ])
    message.info('已追加 1 条异常模拟素材（带 [ERROR] 标记）')
  }

  const handleSubmit = async () => {
    const values = await form.validateFields()
    if (!items.length) {
      message.warning('请先批量上传文件、生成模拟数据或粘贴至少 1 条素材')
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        taskName: values.taskName.trim(),
        mode: values.mode,
        manualTags: values.mode === 'MANUAL_BATCH' ? values.manualTags ?? [] : undefined,
        aiModel: values.mode === 'AI_AUTO' ? values.aiModel : undefined,
        simulateFailure: mockEnabled ? Boolean(values.simulateFailure) : false,
        items,
      }
      const res = await submitBatchTagTask(payload)
      const taskId = res?.taskId
      message.success(
        `任务 #${taskId ?? ''} 已异步提交至 RocketMQ（Topic: tag-task-topic / Tag: ${values.mode}），共 ${items.length} 条`,
      )
      onSuccess(taskId)
    } catch {
      // 错误提示已由 axios 拦截器处理
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="发起批量打标任务"
      open={open}
      onOk={handleSubmit}
      onCancel={onCancel}
      confirmLoading={submitting}
      okText="提交到队列"
      cancelText="取消"
      width={780}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          taskName: defaultTaskName('AI_AUTO'),
          mode: 'AI_AUTO',
          manualTags: ['优质素材', '夏季新品'],
          aiModel: AI_MODEL_PRESETS[0].value,
          simulateFailure: true,
        }}
      >
        <Form.Item
          name="taskName"
          label="任务名称"
          rules={[
            { required: true, message: '请输入任务名称' },
            { max: 100, message: '任务名称不能超过 100 字' },
          ]}
        >
          <Input placeholder="例如：2026夏季商品AI批量打标" maxLength={100} />
        </Form.Item>

        <Form.Item name="mode" label="打标模式（对应 RocketMQ 消息 Tag）" rules={[{ required: true }]}>
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            onChange={(e) => handleModeChange(e.target.value)}
            style={{ width: '100%' }}
          >
            <Radio.Button value="MANUAL_BATCH" style={{ width: '50%', textAlign: 'center' }}>
              <TagsOutlined /> 人工批量打标（Tag: MANUAL_BATCH）
            </Radio.Button>
            <Radio.Button value="AI_AUTO" style={{ width: '50%', textAlign: 'center' }}>
              <RobotOutlined /> AI 自动打标（Tag: AI_AUTO）
            </Radio.Button>
          </Radio.Group>
        </Form.Item>

        {mode === 'MANUAL_BATCH' ? (
          <Form.Item
            name="manualTags"
            label="人工规则预设标签（支持输入自定义标签后回车）"
            rules={[{ required: true, message: '请至少选择或输入 1 个标签' }]}
            extra="人工批量模式按规则快速消费，命中「限时/满减/旗舰/夏季」等关键词时会自动叠加对应业务标签。"
          >
            <Select
              mode="tags"
              placeholder="选择或输入要批量打上的标签"
              options={MANUAL_TAG_PRESETS.map((t) => ({ label: t, value: t }))}
            />
          </Form.Item>
        ) : (
          <Form.Item
            name="aiModel"
            label="AI 标注模型预设"
            extra="AI 自动模式模拟调用大模型（单条耗时较长），通过 RocketMQ 异步削峰并发消费并返回品类、情感与置信度。"
          >
            <Select options={AI_MODEL_PRESETS} />
          </Form.Item>
        )}

        {mockEnabled && (
          <Form.Item name="simulateFailure" valuePropName="checked" style={{ marginBottom: 12 }}>
            <Checkbox>
              Mock 演示：自动注入少量消费异常（直观查看 RocketMQ 重试 1→3 次与进入死信队列 %DLQ% 效果）
            </Checkbox>
          </Form.Item>
        )}

        <Divider style={{ margin: '12px 0' }}>批量上传待打标素材</Divider>

        <Tabs
          defaultActiveKey="mock"
          size="small"
          items={[
            {
              key: 'mock',
              label: (
                <span>
                  <ThunderboltOutlined /> 一键 Mock 素材（推荐体验）
                </span>
              ),
              children: (
                <Space direction="vertical" size={10} style={{ width: '100%' }}>
                  <Space wrap>
                    <Button onClick={() => handleFillMock(20, 'ecommerce')}>生成 20 条电商商品素材</Button>
                    <Button onClick={() => handleFillMock(35, 'content')}>生成 35 条用户评论素材</Button>
                    <Button type="dashed" onClick={() => handleFillMock(100, 'ecommerce')}>
                      生成 100 条高并发压测素材
                    </Button>
                    <Button danger ghost onClick={handleInjectErrorItem}>
                      + 追加 1 条异常素材（测死信）
                    </Button>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    无需准备本地文件，一键生成符合 <code>{'{ materialId, rawContent }'}</code> 契约的批量数据并提交。
                  </Typography.Text>
                </Space>
              ),
            },
            {
              key: 'upload',
              label: (
                <span>
                  <CloudUploadOutlined /> 批量上传文件（CSV / TXT / JSON）
                </span>
              ),
              children: (
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      支持两列 CSV（<code>materialId,rawContent</code>）、纯文本按行分隔或 JSON 数组
                    </Typography.Text>
                    <Button type="link" size="small" icon={<DownloadOutlined />} onClick={downloadCsvTemplate}>
                      下载示例 CSV 模板
                    </Button>
                  </div>
                  <Dragger
                    accept=".csv,.txt,.json"
                    showUploadList={false}
                    beforeUpload={handleBeforeUpload}
                    style={{ padding: '8px 0' }}
                  >
                    <p className="ant-upload-drag-icon" style={{ marginBottom: 4 }}>
                      <InboxOutlined />
                    </p>
                    <p className="ant-upload-text" style={{ fontSize: 14 }}>
                      点击或拖拽 CSV / TXT / JSON 文件到此处批量解析
                    </p>
                    <p className="ant-upload-hint" style={{ fontSize: 12 }}>
                      {fileName ? `已加载文件：${fileName}（${items.length} 条）` : '纯前端解析后随任务一次性提交到后端'}
                    </p>
                  </Dragger>
                </Space>
              ),
            },
            {
              key: 'paste',
              label: '手动多行粘贴',
              children: (
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <Input.TextArea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={'每行一条，支持 "素材ID,待标注内容" 或直接写内容：\nMAT-001,2026夏季冰丝透气短袖T恤 限时满减\nMAT-002,无线降噪蓝牙耳机 超长续航40小时'}
                  />
                  <Button size="small" onClick={handleParsePaste}>
                    解析以上文本
                  </Button>
                </Space>
              ),
            },
          ]}
        />

        <div style={{ marginTop: 12 }}>
          {items.length > 0 ? (
            <>
              <Alert
                type="success"
                showIcon
                style={{ marginBottom: 8 }}
                message={
                  <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                    <span>
                      已就绪 <strong>{items.length}</strong> 条待打标素材（以下预览前 5 条）
                    </span>
                    <Button type="link" size="small" danger onClick={() => { setItems([]); setFileName('') }}>
                      清空重选
                    </Button>
                  </Space>
                }
              />
              <Table
                rowKey="materialId"
                size="small"
                columns={previewColumns}
                dataSource={items.slice(0, 5)}
                pagination={false}
              />
            </>
          ) : (
            <Alert type="warning" showIcon message="尚未加载待打标素材，请点击上方按钮生成或上传文件" />
          )}
        </div>
      </Form>
    </Modal>
  )
}
