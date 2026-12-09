import request from './request'

// ===== 角色管理（PRD 4.6 接口契约，后端 Step 5 实现后可联调）=====

// 角色分页列表（params: { page, pageSize }，权限 role:list）
export function listRoles(params) {
  return request.get('/roles', { params })
}

// 新增角色（body: { name, code, description }，权限 role:add）
export function addRole(data) {
  return request.post('/roles', data)
}

// 修改角色（权限 role:update）
export function updateRole(id, data) {
  return request.put(`/roles/${id}`, data)
}

// 删除角色（权限 role:delete；角色下有用户关联时后端应返回 code:0 提示）
export function deleteRole(id) {
  return request.delete(`/roles/${id}`)
}

// ===== 权限 =====

// 全部权限列表（权限 role:list）
export function listPermissions() {
  return request.get('/permissions')
}

// 查询角色已分配的权限 id 数组（权限 role:list）
export function getRolePerms(roleId) {
  return request.get(`/roles/${roleId}/permissions`)
}

// 角色分配权限（body: { permissionIds: [] }，权限 role:update）
export function assignRolePerms(roleId, permissionIds) {
  return request.put(`/roles/${roleId}/permissions`, { permissionIds })
}

// ===== 员工-角色 =====

// 查询员工已有角色 id 数组（权限 role:list）
export function getEmpRoles(empId) {
  return request.get(`/emps/${empId}/roles`)
}

// 给员工分配角色（body: { roleIds: [] }，权限 role:update）
export function assignEmpRoles(empId, roleIds) {
  return request.put(`/emps/${empId}/roles`, { roleIds })
}
