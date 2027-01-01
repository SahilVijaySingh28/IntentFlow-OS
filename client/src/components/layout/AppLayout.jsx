import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { X } from 'lucide-react'
import Sidebar from './Sidebar.jsx'
import Header from './Header.jsx'
import IntentCommandBar from '../intent/IntentCommandBar.jsx'
import { useUiStore } from '../../stores/uiStore.js'
import { useWorkflowCommands } from '../../hooks/useWorkflowCommands.js'
import WorkflowStatus from '../intent/WorkflowStatus.jsx'
import { useProductSelectionStore } from '../../stores/productSelectionStore.js'
import { useWorkflowProgress } from '../../hooks/useWorkflowProgress.js'

const titles = {
  '/dashboard': 'Dashboard',
  '/orders': 'Orders',
  '/inventory': 'Inventory',
  '/customers': 'Customers',
  '/analytics': 'Analytics',
  '/reports': 'Reports',
  '/workflows': 'Workflows',
  '/action-history': 'Action History',
  '/profile': 'Profile',
  '/users': 'Team',
}

export default function AppLayout() {
  useWorkflowCommands()
  useWorkflowProgress()
  const location = useLocation()
  const mobileOpen = useUiStore((state) => state.mobileSidebarOpen)
  const setMobile = useUiStore((state) => state.setMobileSidebarOpen)
  const title = titles[location.pathname] || 'Workspace'
  useEffect(() => {
    if (
      !['/inventory', '/reports'].includes(location.pathname) &&
      useProductSelectionStore.getState().selectedIds.size
    ) {
      useProductSelectionStore.getState().clearSelection()
    }
  }, [location.pathname])

  useEffect(() => {
    if (!mobileOpen) return
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMobile(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen, setMobile])

  return (
    <div className="workspace flex h-dvh overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <div className="hidden shrink-0 md:block">
        <Sidebar />
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="absolute inset-0 bg-slate-950/70"
            onClick={() => setMobile(false)}
          />
          <div className="relative z-10 h-full">
            <button
              type="button"
              onClick={() => setMobile(false)}
              className="absolute right-2 top-5 z-20 grid h-8 w-8 place-items-center rounded-md bg-[var(--card)]"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            <Sidebar mobile />
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={title} />
        <WorkflowStatus />
        <main key={location.pathname} className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
            <Suspense
              fallback={
                <p role="status" className="text-sm text-[var(--text-muted)]">
                  Loading {title}…
                </p>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <IntentCommandBar />
    </div>
  )
}
