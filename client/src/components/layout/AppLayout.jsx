import { Outlet, useLocation } from 'react-router-dom'
import { X } from 'lucide-react'
import Sidebar from './Sidebar.jsx'
import Header from './Header.jsx'
import IntentCommandBar from '../intent/IntentCommandBar.jsx'
import { useUiStore } from '../../stores/uiStore.js'

const titles = {
  '/dashboard': 'Dashboard', '/orders': 'Orders', '/inventory': 'Inventory', '/customers': 'Customers', '/reports': 'Reports', '/workflows': 'Workflows', '/action-history': 'Action History', '/profile': 'Profile',
}

export default function AppLayout() {
  const location = useLocation()
  const mobileOpen = useUiStore((state)=>state.mobileSidebarOpen)
  const setMobile = useUiStore((state)=>state.setMobileSidebarOpen)
  const title = titles[location.pathname] || 'Workspace'

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <div className="hidden md:block"><Sidebar /></div>
      {mobileOpen && <div className="fixed inset-0 z-50 flex md:hidden"><button type="button" aria-label="Close navigation overlay" className="absolute inset-0 bg-slate-950/70" onClick={()=>setMobile(false)} /><div className="relative z-10 h-full"><button type="button" onClick={()=>setMobile(false)} className="absolute right-2 top-3 z-20 grid h-8 w-8 place-items-center rounded-md bg-[var(--card)]" aria-label="Close navigation"><X className="h-4 w-4"/></button><Sidebar mobile /></div></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={title} />
        <main className="flex-1 overflow-y-auto"><div className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8"><Outlet /></div></main>
      </div>
      <IntentCommandBar />
    </div>
  )
}
