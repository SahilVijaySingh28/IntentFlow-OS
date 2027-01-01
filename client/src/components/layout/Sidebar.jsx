import { NavLink } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import Brand from '../common/Brand.jsx'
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
    <aside
      className={`${mobile ? 'w-72' : collapsed ? 'w-[76px]' : 'w-64'} flex h-full flex-col border-r border-[var(--border)] bg-[var(--sidebar)] transition-[width] duration-200`}
    >
      <div className="flex h-[72px] shrink-0 items-center overflow-hidden border-b border-[var(--border)] px-5">
        <Brand collapsed={collapsed} />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Primary navigation">
        {NAVIGATION.map((group) => {
          const visibleItems = group.items.filter(isVisible)
          if (!visibleItems.length) return null
          return (
            <div key={group.label} className="mb-5">
              {!collapsed && (
                <p className="mb-2 px-2 text-[11px] font-semibold tracking-[.09em] uppercase text-[var(--text-muted)]">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {visibleItems.map(({ label, path, icon: Icon }) => (
                  <NavLink
                    key={path}
                    to={path}
                    aria-label={label}
                    title={collapsed ? label : undefined}
                    onClick={() => mobile && setMobile(false)}
                    className={({ isActive }) =>
                      `flex h-11 items-center rounded-xl px-3 text-sm transition-colors ${collapsed ? 'justify-center' : ''} ${
                        isActive
                          ? 'bg-[var(--tint)] font-bold text-[var(--accent)]'
                          : 'font-medium text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]'
                      }`
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {!collapsed && <span className="ml-3">{label}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      {!mobile && (
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="flex h-14 shrink-0 items-center gap-3 border-t border-[var(--border)] px-7 text-sm text-[var(--text-muted)] hover:bg-[var(--hover)]"
        >
          {collapsed ? (
            <PanelLeftOpen size={18} />
          ) : (
            <>
              <PanelLeftClose size={18} /> Collapse sidebar
            </>
          )}
        </button>
      )}
    </aside>
  )
}
