import { Navigate, Outlet } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore.js'
import LoadingScreen from '../components/common/LoadingScreen.jsx'

export default function PublicRoute() {
  const isInitializing = useAuthStore((state) => state.isInitializing)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  if (isInitializing) return <LoadingScreen label="Checking session" />
  return isAuthenticated ? <Navigate to="/dashboard" replace /> : <Outlet />
}
