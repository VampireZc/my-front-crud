// 登录态本地存储：
// - token：旧 JWT 体系遗留，后端完成 Shiro 切换（PRD Step 4）后连同请求头逻辑一起删除
// - user：顶栏展示
// - roles/perms：Shiro 登录后由 /userinfo 写入，用于前端按钮/菜单显隐（仅体验优化，安全边界在后端注解）
const TOKEN_KEY = 'token'
const USER_KEY = 'userInfo'
const ROLES_KEY = 'userRoles'
const PERMS_KEY = 'userPerms'

export function setAuth(token, user) {
  if (token != null) localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user ?? null))
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY))
  } catch {
    return null
  }
}

// 登录后调用 /userinfo 成功后写入角色与权限编码
export function setPerms(perms, roles) {
  localStorage.setItem(PERMS_KEY, JSON.stringify(perms ?? []))
  localStorage.setItem(ROLES_KEY, JSON.stringify(roles ?? []))
}

export function getPerms() {
  try {
    return JSON.parse(localStorage.getItem(PERMS_KEY)) ?? []
  } catch {
    return []
  }
}

export function getRoles() {
  try {
    return JSON.parse(localStorage.getItem(ROLES_KEY)) ?? []
  } catch {
    return []
  }
}

// 各侧边栏路由与所需权限编码（与后端 @RequiresPermissions 一致；无 perm 表示登录即可访问）
export const MENU_ROUTE_PERMS = [
  { path: '/dept', perm: 'dept:list' },
  { path: '/employee', perm: 'emp:list' },
  { path: '/report', perm: 'report:view' },
  { path: '/class', perm: 'clazz:list' },
  { path: '/student' },
  { path: '/task' },
  { path: '/shard-task' },
  { path: '/log', perm: 'report:view' },
  { path: '/role', perm: 'role:list' },
]

// ADMIN 角色拥有一切；其余角色严格按 /userinfo 返回的 perms 判断，没权限一律不放行
export function hasPerm(code) {
  if (getRoles().includes('ADMIN')) return true
  const raw = localStorage.getItem(PERMS_KEY)
  if (raw === null) return false
  return getPerms().includes(code)
}

// 获取当前用户第一个有权限访问的页面路径（登录成功 / 访问根路径时跳转）
export function getFirstAllowedPath() {
  const hit = MENU_ROUTE_PERMS.find((item) => !item.perm || hasPerm(item.perm))
  return hit?.path ?? '/student'
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(ROLES_KEY)
  localStorage.removeItem(PERMS_KEY)
}
