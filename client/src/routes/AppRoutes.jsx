import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import AcceptInvite from '../pages/AcceptInvite.jsx'
import PasswordRecovery from '../pages/PasswordRecovery.jsx'
import Forbidden from '../pages/Forbidden.jsx'
import NotFound from '../pages/NotFound.jsx'
import AppLayout from '../components/layout/AppLayout.jsx'
import ProtectedRoute from './ProtectedRoute.jsx'
import PublicRoute from './PublicRoute.jsx'
import PermissionRoute from './PermissionRoute.jsx'

const Dashboard = lazy(() => import('../pages/Dashboard.jsx'))
const Orders = lazy(() => import('../pages/Orders.jsx'))
const Inventory = lazy(() => import('../pages/Inventory.jsx'))
const Customers = lazy(() => import('../pages/Customers.jsx'))
const Analytics = lazy(() => import('../pages/Analytics.jsx'))
const Reports = lazy(() => import('../pages/Reports.jsx'))
const ActionHistory = lazy(() => import('../pages/ActionHistory.jsx'))
const Workflows = lazy(() => import('../pages/Workflows.jsx'))
const Profile = lazy(() => import('../pages/Profile.jsx'))
const Team = lazy(() => import('../pages/Team.jsx'))

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/accept-invite" element={<AcceptInvite />} />
      <Route path="/reset-password" element={<PasswordRecovery reset />} />
      <Route element={<PublicRoute />}>
        <Route path="/forgot-password" element={<PasswordRecovery />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<PermissionRoute allOf={['orders:read']} />}><Route path="/orders" element={<Orders />} /></Route>
          <Route element={<PermissionRoute allOf={['inventory:read']} />}><Route path="/inventory" element={<Inventory />} /></Route>
          <Route element={<PermissionRoute allOf={['customers:read']} />}><Route path="/customers" element={<Customers />} /></Route>
          <Route element={<PermissionRoute allOf={['analytics:read','orders:read']} />}><Route path="/analytics" element={<Analytics />} /></Route>
          <Route element={<PermissionRoute anyOf={['reports:read_own','reports:read_all','reports:generate']} />}><Route path="/reports" element={<Reports />} /></Route>
          <Route element={<PermissionRoute anyOf={['workflows:read_own','workflows:read_all']} />}><Route path="/workflows" element={<Workflows />} /></Route>
          <Route element={<PermissionRoute anyOf={['audit:read_own','audit:read_all']} />}><Route path="/action-history" element={<ActionHistory />} /></Route>
          <Route path="/profile" element={<Profile />} />
          <Route element={<PermissionRoute allOf={['users:manage']} />}><Route path="/users" element={<Team />} /></Route>
          <Route path="/403" element={<Forbidden />} />
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/404" element={<NotFound />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
