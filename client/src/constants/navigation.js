import { LayoutDashboard, ShoppingCart, Boxes, FileText, Workflow, History, UserRound, UsersRound, ChartNoAxesCombined, ShieldCheck } from 'lucide-react'

export const NAVIGATION = [
  { label: 'Overview', items: [{ label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, permission: 'dashboard:read' }] },
  { label: 'Operations', items: [
    { label: 'Orders', path: '/orders', icon: ShoppingCart, permission: 'orders:read' },
    { label: 'Inventory', path: '/inventory', icon: Boxes, permission: 'inventory:read' },
    { label: 'Customers', path: '/customers', icon: UsersRound, permission: 'customers:read' },
    { label: 'Analytics', path: '/analytics', icon: ChartNoAxesCombined, permission: 'analytics:read' },
    { label: 'Reports', path: '/reports', icon: FileText, anyOf: ['reports:read_own', 'reports:read_all', 'reports:generate'] },
  ] },
  { label: 'Automation', items: [
    { label: 'Workflows', path: '/workflows', icon: Workflow, anyOf: ['workflows:read_own', 'workflows:read_all'] },
    { label: 'Action History', path: '/action-history', icon: History, anyOf: ['audit:read_own', 'audit:read_all'] },
  ] },
  { label: 'Account', items: [
    { label: 'Team', path: '/users', icon: ShieldCheck, permission: 'users:manage' },
    { label: 'Profile', path: '/profile', icon: UserRound },
  ] },
]
