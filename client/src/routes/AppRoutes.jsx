import { Navigate, Route, Routes } from 'react-router-dom'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import Profile from '../pages/Profile.jsx'
import DevelopmentPage from '../pages/DevelopmentPage.jsx'
import Forbidden from '../pages/Forbidden.jsx'
import NotFound from '../pages/NotFound.jsx'
import AppLayout from '../components/layout/AppLayout.jsx'
import ProtectedRoute from './ProtectedRoute.jsx'
import PublicRoute from './PublicRoute.jsx'
import PermissionRoute from './PermissionRoute.jsx'

function Page({ title, description }) { return <DevelopmentPage title={title} description={description} /> }

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<PermissionRoute allOf={['orders:read']} />}><Route path="/orders" element={<Page title="Orders" description="Order management is scheduled for a later development step." />} /></Route>
          <Route element={<PermissionRoute allOf={['inventory:read']} />}><Route path="/inventory" element={<Page title="Inventory" description="Inventory management is scheduled for a later development step." />} /></Route>
          <Route element={<PermissionRoute allOf={['customers:read']} />}><Route path="/customers" element={<Page title="Customers" description="Customer management is scheduled for a later development step." />} /></Route>
          <Route element={<PermissionRoute anyOf={['reports:read_own','reports:read_all','reports:generate']} />}><Route path="/reports" element={<Page title="Reports" description="Report generation is scheduled for a later development step." />} /></Route>
          <Route element={<PermissionRoute anyOf={['workflows:read_own','workflows:read_all']} />}><Route path="/workflows" element={<Page title="Workflows" description="Workflow planning and execution are scheduled for later development steps." />} /></Route>
          <Route element={<PermissionRoute anyOf={['audit:read_own','audit:read_all']} />}><Route path="/action-history" element={<Page title="Action History" description="Auditable action history is scheduled for a later development step." />} /></Route>
          <Route path="/profile" element={<Profile />} />
          <Route path="/403" element={<Forbidden />} />
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/404" element={<NotFound />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
