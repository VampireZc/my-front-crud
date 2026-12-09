import { Alert, App, Modal, Tag, Transfer } from 'antd'
import { useEffect, useState } from 'react'
import { assignRolePerms, getRolePerms, listPermissions } from '../../api/role'

// 模块编码 -> 中文名，与 PRD 3.1 权限 module 字段对齐
const MODULE_LABEL = {
  emp: '员工',
  dept: '部门',
  clazz: '班级',
  report: '报表',
  role: '角色',
}

// 分配权限弹窗：Transfer 穿梭框，左侧全部权限（按模块分组展示），右侧角色已有权限
export default function PermTransferModal({ role, onClose }) {
  const { message } = App.useApp()
  const [items, setItems] = useState([]) // Transfer dataSource
  const [targetKeys, setTargetKeys] = useState([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // 并行拉全部权限 + 角色已有权限
  useEffect(() => {
    let dead = false
    // oxlint-disable-next-line react/set-state-in-effect -- 弹窗打开时拉取数据是标准请求模式
    setLoading(true)
    Promise.all([listPermissions(), getRolePerms(role.id)])
      .then(([perms, ownedIds]) => {
        if (dead) return
        const owned = new Set((ownedIds ?? []).map(Number))
        setItems(
          (perms ?? []).map((p) => ({
            key: String(p.id),
            title: p.name,
            description: p.code,
            module: p.module,
            owned: owned.has(Number(p.id)),
          })),
        )
        setTargetKeys((ownedIds ?? []).map(String))
      })
      .catch(() => {
        // 错误提示已由 axios 拦截器统一处理
      })
      .finally(() => !dead && setLoading(false))
    return () => {
      dead = true
    }
  }, [role.id])

  const handleChange = (nextTargetKeys, direction, moveKeys) => {
    const nextSet = new Set(nextTargetKeys.map(String))
    const itemByKey = new Map(items.map((item) => [item.key, item]))
    // 按模块建立「模块 -> 该模块的查询权限项（module:list）」映射
    const listItemByModule = new Map()
    for (const item of items) {
      if (item.description === `${item.module}:list`) {
        listItemByModule.set(item.module, item)
      }
    }

    if (direction === 'right') {
      // 正向联动：分配了某模块的增/改/删权限时，自动补齐该模块的查询权限（:list）
      const autoAdded = []
      for (const key of Array.from(nextSet)) {
        const item = itemByKey.get(key)
        if (!item) continue
        const listItem = listItemByModule.get(item.module)
        if (listItem && listItem.key !== item.key && !nextSet.has(listItem.key)) {
          nextSet.add(listItem.key)
          autoAdded.push(listItem.title)
        }
      }
      if (autoAdded.length) {
        message.info(`已自动关联前置权限：${autoAdded.join('、')}`)
      }
    } else if (direction === 'left') {
      // 反向联动：取消某模块的查询权限（:list）时，同步移除同模块下所有操作权限
      const removedListModules = new Set()
      for (const key of moveKeys.map(String)) {
        const item = itemByKey.get(key)
        if (item && item.description === `${item.module}:list`) {
          removedListModules.add(item.module)
        }
      }
      if (removedListModules.size) {
        const autoRemoved = []
        for (const key of Array.from(nextSet)) {
          const item = itemByKey.get(key)
          if (item && removedListModules.has(item.module)) {
            nextSet.delete(key)
            autoRemoved.push(item.title)
          }
        }
        if (autoRemoved.length) {
          message.info(`取消查询权限，已同步移除：${autoRemoved.join('、')}`)
        }
      }
    }

    setTargetKeys(Array.from(nextSet))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await assignRolePerms(role.id, targetKeys.map(Number))
      message.success(`角色「${role.name}」权限已更新，受影响用户重新登录后生效`)
      onClose()
    } catch {
      // 失败提示已由 axios 拦截器统一处理
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={`分配权限 —— ${role.name}（${role.code}）`}
      open
      onOk={handleSave}
      onCancel={onClose}
      confirmLoading={saving}
      loading={loading}
      width={640}
      okText="保存"
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        message="分配某模块的新增/修改/删除权限时，会自动关联该模块的查询权限；取消查询权限时，对应操作权限也会一并移除。"
      />
      <Transfer
        dataSource={items}
        titles={['全部权限', '已有权限']}
        targetKeys={targetKeys}
        onChange={handleChange}
        showSearch
        filterOption={(input, item) =>
          item.title.includes(input) || item.description.includes(input)
        }
        render={(item) => (
          <span>
            <Tag style={{ marginRight: 6 }}>{MODULE_LABEL[item.module] ?? item.module}</Tag>
            {item.title}
            <span style={{ color: '#999', marginLeft: 6, fontSize: 12 }}>{item.description}</span>
          </span>
        )}
        listStyle={{ width: 270, height: 380 }}
      />
    </Modal>
  )
}
