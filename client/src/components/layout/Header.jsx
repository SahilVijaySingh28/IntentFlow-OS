import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Menu, Moon, Sun, Command, LogOut, UserRound, ChevronDown } from 'lucide-react'
import toast from 'react-hot-toast'
import { useUiStore } from '../../stores/uiStore.js'
import SystemStatus from '../common/SystemStatus.jsx'
import { useAuthStore } from '../../stores/authStore.js'

export default function Header({ title }) {
  const theme = useUiStore((state) => state.theme)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const setMobile = useUiStore((state) => state.setMobileSidebarOpen)
  const setIntent = useUiStore((state) => state.setIntentPaletteOpen)
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    function dismiss(event) { if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false) }
    document.addEventListener('mousedown', dismiss)
    return () => document.removeEventListener('mousedown', dismiss)
  }, [])

  function signOut() {
    logout()
    toast.success('Signed out')
    navigate('/login', { replace: true })
  }

  const initials = user?.name?.split(' ').map((part)=>part[0]).join('').slice(0,2).toUpperCase() || 'IO'

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--sidebar)] px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setMobile(true)} className="grid h-9 w-9 place-items-center rounded-md border border-[var(--border)] md:hidden" aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
        <div><p className="text-xs text-[var(--text-muted)]">IntentFlow OS</p><h1 className="text-sm font-semibold sm:text-base">{title}</h1></div>
      </div>

      <div className="flex items-center gap-2">
        <div className="hidden xl:block"><SystemStatus compact /></div>
        <button type="button" onClick={() => setIntent(true)} className="flex h-9 items-center gap-2 rounded-md border border-[var(--border)] px-3 text-xs text-[var(--text-muted)] hover:text-[var(--text)]" aria-label="Open intent command"><Command className="h-4 w-4"/><span className="hidden sm:inline">Ask IntentFlow</span><kbd className="hidden rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] sm:inline">Ctrl K</kbd></button>
        <button type="button" onClick={toggleTheme} className="grid h-9 w-9 place-items-center rounded-md border border-[var(--border)] text-[var(--text-muted)]" aria-label="Toggle theme">{theme==='dark'?<Sun className="h-4 w-4"/>:<Moon className="h-4 w-4"/>}</button>
        <div className="relative" ref={menuRef}>
          <button type="button" onClick={() => setMenuOpen((value)=>!value)} className="flex h-9 items-center gap-2 rounded-md px-1.5 hover:bg-[var(--hover)]" aria-label="Account menu" aria-haspopup="menu" aria-expanded={menuOpen}>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-600 text-xs font-semibold text-white">{initials}</span>
            <ChevronDown className="hidden h-4 w-4 text-[var(--text-muted)] sm:block" />
          </button>
          {menuOpen && <div className="absolute right-0 z-40 mt-2 w-64 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl" role="menu">
            <div className="border-b border-[var(--border)] px-2 pb-2"><p className="truncate text-sm font-semibold">{user?.name}</p><p className="truncate text-xs text-[var(--text-muted)]">{user?.email}</p><p className="mt-1 text-xs capitalize text-indigo-500">{user?.role}</p></div>
            <button type="button" onClick={()=>{setMenuOpen(false);navigate('/profile')}} className="mt-2 flex h-9 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-[var(--hover)]" role="menuitem"><UserRound className="h-4 w-4"/>Profile</button>
            <button type="button" onClick={signOut} className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-sm text-rose-500 hover:bg-[var(--hover)]" role="menuitem"><LogOut className="h-4 w-4"/>Log out</button>
          </div>}
        </div>
      </div>
    </header>
  )
}
