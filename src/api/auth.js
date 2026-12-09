import request from './request'

// 登录：POST /login，body { username, password }
// 旧 JWT 返回 data: { id, username, name, token }
// Shiro 改造后（PRD Step 3）返回 data: { id, username, name }，会话靠 Cookie 维持
export function login(data) {
  return request.post('/login', data)
}

// 当前登录人信息 + 角色 + 权限编码（PRD 4.6：GET /userinfo，authc）
export function getUserinfo() {
  return request.get('/userinfo')
}

// 登出（PRD 4.6：POST /logout，authc）
export function logout() {
  return request.post('/logout')
}
