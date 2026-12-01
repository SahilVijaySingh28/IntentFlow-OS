import { Navigate, Outlet } from 'react-router-dom'
import { usePermissions } from '../hooks/usePermissions.js'

export default function PermissionRoute({ allOf, anyOf }) {
  const permissions = usePermissions()
  const allowed = allOf
    ? permissions.hasAllPermissions(allOf)
    : anyOf
      ? permissions.hasAnyPermission(anyOf)
      : true

  return allowed ? <Outlet /> : <Navigate to="/403" replace />
}
