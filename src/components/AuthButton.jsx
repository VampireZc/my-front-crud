import { Button } from 'antd'
import { hasPerm } from '../utils/auth'

// 权限按钮：无权限时整个按钮不渲染（体验层；后端 @RequiresPermissions 才是安全边界）
// 用法：<AuthButton perm="emp:delete" danger onClick={...}>删除</AuthButton>
export default function AuthButton({ perm, children, ...buttonProps }) {
  if (!hasPerm(perm)) return null
  return <Button {...buttonProps}>{children}</Button>
}
