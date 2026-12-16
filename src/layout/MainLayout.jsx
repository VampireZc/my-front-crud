import { Avatar, Button, Dropdown, Layout, Menu, Result, Space, Spin, Typography } from 'antd'
import {
  ApartmentOutlined,
  BarChartOutlined,
  FileTextOutlined,
  IdcardOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SafetyOutlined,
  SolutionOutlined,
  TagsOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { getUserinfo, logout } from '../api/auth'
import { clearAuth, getFirstAllowedPath, getUser, hasPerm, setAuth, setPerms } from '../utils/auth'

const { Header, Sider, Content } = Layout

// 各管理模块（顶栏展示当前登录用户并提供退出登录）
// perm 字段：持有该权限编码才在侧边栏展示并允许访问（没权限直接隐藏，不透出）
const menuItems = [
  { key: '/dept', icon: <ApartmentOutlined />, label: '部门管理', perm: 'dept:list' },
  { key: '/employee', icon: <TeamOutlined />, label: '员工管理', perm: 'emp:list' },
  { key: '/report', icon: <BarChartOutlined />, label: '报表统计', perm: 'report:view' },
  { key: '/class', icon: <SolutionOutlined />, label: '班级管理', perm: 'clazz:list' },
  { key: '/student', icon: <IdcardOutlined />, label: '学员管理' },
  // 后端接入 @RequiresPermissions("task:list") 并在 permission 表插入对应编码后，可在此补上 perm: 'task:list'
  { key: '/task', icon: <TagsOutlined />, label: '批量打标' },
  { key: '/shard-task', icon: <ThunderboltOutlined />, label: '千万级切片打标' },
  { key: '/log', icon: <FileTextOutlined />, label: '日志管理', perm: 'report:view' },
  { key: '/role', icon: <SafetyOutlined />, label: '角色管理', perm: 'role:list' },
]

export default function MainLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [, setAuthTick] = useState(0)
  // 若本地尚未缓存用户信息或权限（如切到 5174 新端口共享 Cookie 访问），先等一次 /userinfo 同步完再渲染内容，避免闪现 403
  const [syncing, setSyncing] = useState(
    () => !getUser() || localStorage.getItem('userPerms') === null,
  )
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // 挂载时自动向后端拉取一次 /userinfo：
  // 1. 跨端口测试（5173 登录 -> 直接打开 5174）自动同步当前登录人、角色与权限
  // 2. 管理员修改权限后，刷新页面即可同步最新菜单和按钮权限
  useEffect(() => {
    let dead = false
    getUserinfo()
      .then((info) => {
        if (dead || !info) return
        if (info.emp) {
          setAuth(null, {
            id: info.emp.id,
            username: info.emp.username,
            name: info.emp.name,
          })
        }
        setPerms(info.perms ?? [], info.roles ?? [])
        setAuthTick((n) => n + 1)
      })
      .catch(() => {
        // 401 已由 request.js 自动跳转登录页
      })
      .finally(() => {
        if (!dead) setSyncing(false)
      })
    return () => {
      dead = true
    }
  }, [])

  // 顶栏当前登录用户：登录成功后写入 localStorage，这里读取展示
  const user = getUser()
  const displayName = user?.name || user?.username || '未登录'

  const handleLogout = async () => {
    try {
      // Shiro 后端就绪（PRD Step 3）后真正销毁服务端 Session；未就绪时静默失败不影响本地登出
      await logout()
    } catch {
      // ignore
    }
    clearAuth()
    navigate('/login', { replace: true })
  }

  const visibleMenuItems = menuItems.filter((m) => !m.perm || hasPerm(m.perm))
  const antdMenuItems = visibleMenuItems.map(({ perm: _perm, ...item }) => item)

  const currentMenu = menuItems.find((m) => pathname.startsWith(m.key))
  const currentAllowed = !currentMenu?.perm || hasPerm(currentMenu.perm)

  const currentTitle = currentMenu?.label ?? '后台管理系统'

  return (
    <Layout style={{ height: '100vh', overflow: 'hidden' }}>
      <Sider trigger={null} collapsible collapsed={collapsed} style={{ height: '100%', overflowY: 'auto' }}>
        <div className="logo">{collapsed ? 'CRUD' : '后台管理系统'}</div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[pathname]}
          items={antdMenuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout style={{ height: '100%', minWidth: 0 }}>
        <Header className="app-header">
          <Space>
            <span
              className="trigger-icon"
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            </span>
            <Typography.Text strong>{currentTitle}</Typography.Text>
          </Space>
          <Dropdown
            menu={{
              items: [
                {
                  key: 'account',
                  icon: <UserOutlined />,
                  label: `账号：${user?.username ?? '-'}`,
                  disabled: true,
                },
                { type: 'divider' },
                {
                  key: 'logout',
                  icon: <LogoutOutlined />,
                  label: '退出登录',
                  onClick: handleLogout,
                },
              ],
            }}
          >
            <Space style={{ cursor: 'pointer' }}>
              <Avatar icon={<UserOutlined />} />
              <span>{displayName}</span>
            </Space>
          </Dropdown>
        </Header>
        <Content className="app-content" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
          {syncing ? (
            <div style={{ textAlign: 'center', padding: '80px 0' }}>
              <Spin size="large" />
            </div>
          ) : currentAllowed ? (
            <Outlet />
          ) : (
            <Result
              status="403"
              title="403"
              subTitle="抱歉，你没有权限访问该页面"
              extra={
                <Button type="primary" onClick={() => navigate(getFirstAllowedPath(), { replace: true })}>
                  返回有权限的首页
                </Button>
              }
            />
          )}
        </Content>
      </Layout>
    </Layout>
  )
}
