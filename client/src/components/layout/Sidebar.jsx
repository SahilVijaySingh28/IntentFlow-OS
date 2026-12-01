import { NavLink } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Workflow } from 'lucide-react'
import { NAVIGATION } from '../../constants/navigation.js'
import { usePermissions } from '../../hooks/usePermissions.js'
import { useUiStore } from '../../stores/uiStore.js'

export default function Sidebar({ mobile = false }) {
  const collapsed = useUiStore((state) => state.sidebarCollapsed) && !mobile
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)
  const setMobile = useUiStore((state) => state.setMobileSidebarOpen)
  const permission = usePermissions()

  function isVisible(item) {
    if (item.permission) return permission.hasPermission(item.permission)
    if (item.anyOf) return permission.hasAnyPermission(item.anyOf)
    return true
  }

  return (
    <aside className={`${mobile ? 'w-72' : collapsed ? 'w-[76px]' : 'w-64'} flex h-full flex-col border-r border-[var(--border)] bg-[var(--sidebar)] transition-[width] duration-200`}>
      <div className="flex h-16 items-center border-b border-[var(--border)] px-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-indigo-600 text-white"><Workflow className="h-5 w-5" /></div>
        {(!collapsed || mobile) && <div className="ml-3 min-w-0"><p className="truncate text-sm font-semibold">IntentFlow OS</p><p className="text-xs text-[var(--text-muted)]">Workspace</p></div>}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Primary navigation">
        {NAVIGATION.map((group) => {
          const visibleItems = group.items.filter(isVisible)
          if (!visibleItems.length) return null
          return (
            <div key={group.label} className="mb-5">
              {(!collapsed || mobile) && <p className="mb-2 px-2 text-[10px] font-semibold uppercase text-[var(--text-muted)]">{group.label}</p>}
              <div className="space-y-1">
                {visibleItems.map(({ label, path, icon: Icon }) => (
                  <NavLink key={path} to={path} title={collapsed ? label : undefined} onClick={() => mobile && setMobile(false)} className={({ isActive }) => isActive ? 'flex h-10 items-center rounded-md px-2.5 text-sm transition bg-indigo-600/15 text-indigo-500' : 'flex h-10 items-center rounded-md px-2.5 text-sm transition text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]'}>
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {(!collapsed || mobile) && <span className="ml-3">{label}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      {!mobile && <button type="button" onClick={toggleSidebar} className="m-3 grid h-9 w-9 place-items-center self-end rounded-md border border-[var(--border)] text-[var(--text-muted)]" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}>{collapsed?<ChevronRight className="h-4 w-4"/>:<ChevronLeft className="h-4 w-4"/>}</button>}
    </aside>
  )
}
