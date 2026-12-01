export function hasPermission(authContext, permission) {
  return Boolean(authContext?.permissions?.includes(permission))
}

export function hasAllPermissions(authContext, permissions) {
  return Array.isArray(permissions) && permissions.every((permission) => hasPermission(authContext, permission))
}

export function hasAnyPermission(authContext, permissions) {
  return Array.isArray(permissions) && permissions.some((permission) => hasPermission(authContext, permission))
}
