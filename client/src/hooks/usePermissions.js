import { useAuthStore } from '../stores/authStore.js'
import { hasPermission, hasAllPermissions, hasAnyPermission } from '../utils/permissions.js'

export function usePermissions() {
  const permissions = useAuthStore((state) => state.permissions)
  const authContext = { permissions }
  return {
    permissions,
    hasPermission: (permission) => hasPermission(authContext, permission),
    hasAllPermissions: (required) => hasAllPermissions(authContext, required),
    hasAnyPermission: (required) => hasAnyPermission(authContext, required),
  }
}
