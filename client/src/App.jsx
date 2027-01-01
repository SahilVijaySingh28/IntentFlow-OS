import { useEffect } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import AppRoutes from './routes/AppRoutes.jsx'
import { useAuthStore } from './stores/authStore.js'
import { useUiStore } from './stores/uiStore.js'

function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth)
  const theme = useUiStore((state) => state.theme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    initializeAuth()
  }, [initializeAuth])

  return (
    <BrowserRouter>
      <AppRoutes />
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3500,
          style: { color: 'var(--text)', background: 'var(--card)', border: '1px solid var(--border)' },
        }}
      />
    </BrowserRouter>
  )
}

export default App
