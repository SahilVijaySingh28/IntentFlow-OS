import { useState } from 'react'
import toast from 'react-hot-toast'
import {
  CheckCircle2,
  ChevronDown,
  KeyRound,
  Laptop,
  MonitorSmartphone,
  PencilLine,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { useAuthStore } from '../stores/authStore.js'
import { useWorkspaceObservation, useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import { fetchSessions } from '../services/auth.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime } from '../utils/formatters.js'
import ProfileDialog from './ProfileDialog.jsx'

const groups = {
  Dashboard: ['dashboard:read'],
  Orders: ['orders:read', 'orders:create', 'orders:update', 'orders:cancel'],
  Inventory: ['inventory:read', 'inventory:update', 'inventory:manage_catalog', 'inventory:compare'],
  Customers: [
    'customers:read',
    'customers:read_sensitive',
    'customers:orders:read',
    'customers:activity:read',
    'customers:compare',
    'customers:create',
    'customers:update',
    'customers:status:update',
  ],
  Reports: ['reports:read_own', 'reports:read_all', 'reports:generate', 'reports:download'],
  Automation: [
    'intents:execute',
    'workflows:read_own',
    'workflows:read_all',
    'workflows:cancel_own',
    'workflows:cancel_all',
  ],
  Audit: ['audit:read_own', 'audit:read_all'],
  Analytics: ['analytics:read'],
  Users: ['users:manage'],
}

const card = 'rounded-2xl border border-[var(--border)] bg-[var(--card)]'
const button =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-sm font-semibold hover:bg-[var(--hover)] disabled:opacity-50'
const muted = 'text-sm text-[var(--text-muted)]'

function AccessDetails({ permissions }) {
  return (
    <details className={card + ' group'}>
      <summary className="flex list-none items-center gap-3 px-5 py-4 sm:px-6">
        <ShieldCheck size={20} className="text-[var(--accent)]" />
        <span className="font-semibold">Your access</span>
        <span className="text-xs text-[var(--text-muted)]">{permissions.length} permissions</span>
        <ChevronDown size={18} className="ml-auto group-open:rotate-180" />
      </summary>
      <div className="grid gap-3 border-t border-[var(--border)] p-5 sm:grid-cols-2 sm:p-6">
        {Object.entries(groups).map(([group, ids]) => {
          const granted = ids.filter((id) => permissions.includes(id))
          return granted.length ? (
            <div key={group} className="rounded-xl border border-[var(--border)] p-3">
              <h3 className="text-sm font-semibold">{group}</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {granted.map((permission) => (
                  <span
                    key={permission}
                    className="rounded-full bg-[var(--tint)] px-2.5 py-1 text-xs font-medium capitalize text-[var(--accent)]"
                  >
                    {permission
                      .replace(/^(?!(?:workflows|intents):)[^:]+:/, '')
                      .replaceAll(':', ' · ')
                      .replaceAll('_', ' ')}
                  </span>
                ))}
              </div>
            </div>
          ) : null
        })}
      </div>
    </details>
  )
}

function SessionRow({ session, onSelect }) {
  const Device = /Android|iOS/.test(session.device) ? Smartphone : Laptop
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-4 sm:px-6">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)]">
        <Device size={20} />
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{session.device}</span>
          {session.current && (
            <span className="rounded-full bg-[var(--tint)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
              This session
            </span>
          )}
        </div>
        <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs leading-5 text-[var(--text-muted)]">
          <span>Signed in {formatDateTime(session.signedInAt)}</span>
          <span className="hidden lg:inline" aria-hidden>
            ·
          </span>
          <span>Expires {formatDateTime(session.expiresAt)}</span>
        </p>
      </div>
      <button
        type="button"
        className="ml-auto rounded-lg px-2.5 py-2 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--hover)]"
        aria-label={
          session.current
            ? 'Sign out of this session'
            : 'Sign out of ' + session.device + ' from ' + formatDateTime(session.signedInAt)
        }
        onClick={onSelect}
      >
        Sign out
      </button>
    </li>
  )
}

export default function Profile() {
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)
  const refresh = useAuthStore((state) => state.refreshCurrentUser)
  const [loading, setLoading] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [revision, setRevision] = useState(0)
  const reload = () => setRevision((value) => value + 1)
  const { data: sessions, loading: loadingSessions, error } = useWorkspaceRequest(fetchSessions, {}, { revision })
  useWorkspaceObservation('/profile', { data: Boolean(user) && !loading })

  async function refreshProfile() {
    setLoading(true)
    reload()
    try {
      if (await refresh()) toast.success('Account details refreshed', { id: 'profile-refresh' })
    } catch (reason) {
      toast.error(getApiError(reason).message)
    } finally {
      setLoading(false)
    }
  }
  if (!user) return null
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold sm:text-3xl">My profile</h1>
        <p className="col-span-2 row-start-2 text-sm text-[var(--text-muted)] sm:col-span-1">
          Manage your account and where you’re signed in.
        </p>
        <button
          type="button"
          onClick={refreshProfile}
          disabled={loading || loadingSessions}
          className={button + ' col-start-2 row-start-1 sm:row-span-2'}
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>
      <section aria-label="Account details" className={card + ' overflow-hidden'}>
        <div className="flex items-center gap-3 p-4 sm:gap-4 sm:p-6">
          <div
            aria-hidden
            className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--tint)] text-lg font-bold text-[var(--accent)] sm:size-16"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-xl font-bold">{user.name}</h2>
            <p className={muted + ' mt-0.5 break-all'}>{user.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold">
              <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 capitalize">{user.role}</span>
              <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                <CheckCircle2 size={14} />
                {user.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
          </div>
          <button
            className={button + ' self-start max-sm:px-2.5 sm:self-auto'}
            type="button"
            title="Edit name"
            onClick={() => setDialog({ kind: 'name' })}
          >
            <PencilLine size={15} />
            <span className="max-sm:sr-only">Edit name</span>
          </button>
        </div>
        <div className="grid gap-3 border-t border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2 sm:px-6">
          <div>
            <p className="text-xs font-semibold text-[var(--text-muted)]">Last sign-in</p>
            <p className="mt-1 text-sm font-medium">
              {user.lastLoginAt ? formatDateTime(user.lastLoginAt) + ' IST' : 'Not recorded'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--text-muted)]">Password</p>
              <p className="mt-1 text-sm font-medium">
                {user.passwordChangedAt
                  ? 'Changed ' + formatDateTime(user.passwordChangedAt) + ' IST'
                  : 'No recorded changes'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDialog({ kind: 'password' })}
              className={button + ' max-sm:w-full'}
            >
              <KeyRound size={15} />
              Change password
            </button>
          </div>
        </div>
      </section>
      <section aria-labelledby="sessions-heading" className={card}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4 sm:px-6">
          <div>
            <h2 id="sessions-heading" className="flex items-center gap-2 text-base font-bold">
              <MonitorSmartphone size={20} className="text-[var(--accent)]" />
              Active sessions
              {sessions && (
                <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs tabular-nums">
                  {sessions.length}
                </span>
              )}
            </h2>
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              Each sign-in creates a session. Times are shown in IST.
            </p>
          </div>
          {sessions?.length > 1 && (
            <button type="button" className={button} onClick={() => setDialog({ kind: 'others' })}>
              Sign out other sessions
            </button>
          )}
        </header>
        {loadingSessions && (
          <p role="status" className={muted + ' p-6'}>
            Loading sessions…
          </p>
        )}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 p-5 text-sm">
            <p>{error.message}</p>
            <button type="button" onClick={reload} className={button}>
              Try again
            </button>
          </div>
        )}
        {sessions && (
          <ul className="divide-y divide-[var(--border)]">
            {sessions.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                onSelect={() => setDialog({ kind: session.current ? 'current' : 'single', session })}
              />
            ))}
          </ul>
        )}
      </section>
      <AccessDetails permissions={permissions} />
      {dialog && <ProfileDialog {...dialog} user={user} onClose={() => setDialog(null)} onReload={reload} />}
    </div>
  )
}
