import { App, Checkbox, Form, Modal, Spin, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { assignEmpRoles, getEmpRoles, listRoles } from '../../api/role'

// 员工分配角色弹窗：拉全部角色 + 该员工已有角色，Checkbox 勾选后整体提交
export default function AssignRoleModal({ emp, onClose }) {
  const { message } = App.useApp()
  const [roles, setRoles] = useState([])
  const [checked, setChecked] = useState([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let dead = false
    // oxlint-disable-next-line react/set-state-in-effect -- 弹窗打开时拉取数据是标准请求模式
    setLoading(true)
    // 角色选择器一次拉全（学习项目角色量小，pageSize 给足）
    Promise.all([listRoles({ page: 1, pageSize: 100 }), getEmpRoles(emp.id)])
      .then(([rolePage, empRoleIds]) => {
        if (dead) return
        setRoles(rolePage?.rows ?? [])
        setChecked((empRoleIds ?? []).map(Number))
      })
      .catch(() => {
        // 错误提示已由 axios 拦截器统一处理
      })
      .finally(() => !dead && setLoading(false))
    return () => {
      dead = true
    }
  }, [emp.id])

  const handleSave = async () => {
    setSaving(true)
    try {
      await assignEmpRoles(emp.id, checked)
      message.success(`已为「${emp.name}」分配 ${checked.length} 个角色，其重新登录后生效`)
      onClose()
    } catch {
      // 失败提示已由 axios 拦截器统一处理
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={`分配角色 —— ${emp.name}（${emp.username ?? '-'}）`}
      open
      onOk={handleSave}
      onCancel={onClose}
      confirmLoading={saving}
      okText="保存"
    >
      <Spin spinning={loading}>
        <Checkbox.Group value={checked} onChange={setChecked} style={{ width: '100%' }}>
          <Form layout="vertical">
            {roles.map((r) => (
              <Checkbox key={r.id} value={r.id} style={{ display: 'block', margin: '8px 0' }}>
                <Tag color="geekblue">{r.code}</Tag>
                {r.name}
                {r.description ? <span style={{ color: '#999', marginLeft: 8 }}>{r.description}</span> : null}
              </Checkbox>
            ))}
            {!loading && !roles.length && <span style={{ color: '#999' }}>暂无角色，请先在角色管理中添加</span>}
          </Form>
        </Checkbox.Group>
      </Spin>
    </Modal>
  )
}
