import { createBrowserRouter, redirect } from 'react-router-dom'
import MainLayout from '../layout/MainLayout'
import DeptManage from '../pages/dept/DeptManage'
import EmployeeManage from '../pages/employee/EmployeeManage'
import LoginPage from '../pages/login/LoginPage'
import RegisterPage from '../pages/login/RegisterPage'
import ReportManage from '../pages/report/ReportManage'
import RoleManage from '../pages/role/RoleManage'
import ClassManage from '../pages/class/ClassManage'
import StudentManage from '../pages/student/StudentManage'
import LogManage from '../pages/log/LogManage'
import TaskManage from '../pages/task/TaskManage'
import ShardTaskManage from '../pages/shardTask/ShardTaskManage'
import { getFirstAllowedPath } from '../utils/auth'

const router = createBrowserRouter([
  // 登录 / 注册：预留静态页（不套后台布局）
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, loader: () => redirect(getFirstAllowedPath()) },
      { path: 'dept', element: <DeptManage /> },
      { path: 'employee', element: <EmployeeManage /> },
      { path: 'report', element: <ReportManage /> },
      { path: 'class', element: <ClassManage /> },
      { path: 'student', element: <StudentManage /> },
      { path: 'log', element: <LogManage /> },
      { path: 'task', element: <TaskManage /> },
      { path: 'shard-task', element: <ShardTaskManage /> },
      { path: 'role', element: <RoleManage /> },
    ],
  },
])

export default router
