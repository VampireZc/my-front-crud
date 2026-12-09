import { SafetyCertificateOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { App, Button, Card, Form, Input, Modal, Popconfirm, Space, Table, Tag } from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useState } from 'react'
import { deleteRole, listRoles, addRole, updateRole } from '../../api/role'
import AuthButton from '../../components/AuthButton'
import { hasPerm } from '../../utils/auth'
import PermTransferModal from './PermTransferModal'

const fmtTime = (v) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-')

// 角色管理页：列表分页 + 新增/编辑/删除 + 分配权限入口（后端 PRD Step 5 就绪后可联调）
export default function RoleManage() {
  const { message } = App.useApp()
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null) // null=新增, record=编辑
  const [permRole, setPermRole] = useState(null) // 打开分配权限弹窗时对应的角色记录
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 })
  const [form] = Form.useForm()

  const fetchList = useCallback(async (page, size) => {
    const p = page ?? 1
    const ps = size ?? 10
    setLoading(true)
    try {
      const res = await listRoles({ page: p, pageSize: ps })
      setData(res?.rows ?? [])
      setPagination((prev) => ({ ...prev, current: p, pageSize: ps, total: res?.total ?? 0 }))
    } catch {
      // 错误提示已由 axios 拦截器统一处理
    } finally {
      setLoading(false)
    }
  }, [])

  const page = pagination.current
  const size = pagination.pageSize
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 挂载/翻页时拉取对应页是标准数据请求模式
    fetchList(page, size)
  }, [fetchList, page, size])

  const openModal = (record = null) => {
    setEditing(record)
    form.setFieldsValue({
      name: record?.name ?? '',
      code: record?.code ?? '',
      description: record?.description ?? '',
    })
    setModalOpen(true)
  }

  const handleSubmit = async () => {
    const values = await form.validateFields()
    try {
      if (editing) {
        await updateRole(editing.id, values)
        message.success(`角色「${values.name}」修改成功`)
      } else {
        await addRole(values)
        message.success(`角色「${values.name}」添加成功`)
      }
      setModalOpen(false)
      fetchList(pagination.current, pagination.pageSize)
    } catch {
      // 失败提示已由 axios 拦截器统一处理
    }
  }

  const handleDelete = async (record) => {
    try {
      await deleteRole(record.id)
      message.success(`角色「${record.name}」删除成功`)
      const isLastOnPage = data.length === 1 && pagination.current > 1
      fetchList(isLastOnPage ? pagination.current - 1 : pagination.current, pagination.pageSize)
    } catch {
      // 失败提示已由 axios 拦截器统一处理
    }
  }

  const canOperate = hasPerm('role:update') || hasPerm('role:delete')

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '角色名称', dataIndex: 'name', width: 160 },
    { title: '角色编码', dataIndex: 'code', width: 140, render: (v) => <Tag color="geekblue">{v}</Tag> },
    { title: '描述', dataIndex: 'description', ellipsis: true, render: (v) => v || '-' },
    { title: '创建时间', dataIndex: 'createTime', width: 190, render: fmtTime },
    ...(canOperate
      ? [
          {
            title: '操作',
            key: 'action',
            width: 220,
            render: (_, record) => (
              <Space size={0}>
                <AuthButton
                  perm="role:update"
                  type="link"
                  size="small"
                  icon={<EditOutlined />}
                  onClick={() => openModal(record)}
                >
                  编辑
                </AuthButton>
                <AuthButton
                  perm="role:update"
                  type="link"
                  size="small"
                  icon={<SafetyCertificateOutlined />}
                  onClick={() => setPermRole(record)}
                >
                  分配权限
                </AuthButton>
                {/* Popconfirm 场景没法用 AuthButton（会双层 Button），直接用 hasPerm 条件渲染 */}
                {hasPerm('role:delete') && (
                  <Popconfirm title={`确定删除角色「${record.name}」吗？`} onConfirm={() => handleDelete(record)}>
                    <Button type="link" size="small" danger>
                      删除
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]
      : []),
  ]

  return (
    <Card
      title="角色列表"
      extra={
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => fetchList(1, pagination.pageSize)}
          >
            刷新
          </Button>
          <AuthButton type="primary" icon={<PlusOutlined />} perm="role:add" onClick={() => openModal()}>
            添加角色
          </AuthButton>
        </Space>
      }
    >
      <Table
        rowKey="id"
        columns={columns}
        dataSource={data}
        loading={loading}
        pagination={{
          current: pagination.current,
          pageSize: pagination.pageSize,
          total: pagination.total,
          showSizeChanger: true,
          showTotal: (t) => `共 ${t} 条`,
        }}
        onChange={(pg) =>
          setPagination((prev) => ({ ...prev, current: pg.current ?? 1, pageSize: pg.pageSize ?? 10 }))
        }
      />
      <Modal
        title={editing ? '编辑角色' : '添加角色'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item
            name="name"
            label="角色名称"
            rules={[
              { required: true, message: '请输入角色名称' },
              { max: 16, message: '角色名称不能超过 16 个字符' },
            ]}
          >
            <Input placeholder="如：超级管理员" maxLength={16} />
          </Form.Item>
          <Form.Item
            name="code"
            label="角色编码"
            rules={[
              { required: true, message: '请输入角色编码' },
              { pattern: /^[A-Z][A-Z0-9_]{1,31}$/, message: '大写字母开头，仅含大写字母/数字/下划线，2-32 位' },
            ]}
          >
            <Input placeholder="如：ADMIN" maxLength={32} disabled={!!editing} />
          </Form.Item>
          <Form.Item name="description" label="描述" rules={[{ max: 64, message: '描述不能超过 64 个字符' }]}>
            <Input.TextArea rows={2} placeholder="角色职责说明（可选）" maxLength={64} showCount />
          </Form.Item>
        </Form>
      </Modal>

      {permRole && (
        <PermTransferModal role={permRole} onClose={() => setPermRole(null)} />
      )}
    </Card>
  )
}
