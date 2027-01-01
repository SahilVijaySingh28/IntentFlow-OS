import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, Search, UserRoundPlus, UsersRound } from 'lucide-react'
import { useAuthStore } from '../stores/authStore.js'
import { useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import { fetchMembers } from '../services/user.service.js'
import { formatDateTime, statusLabel } from '../utils/formatters.js'
import MemberEditor from './MemberEditor.jsx'

const filterStyle = 'rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm'
const outline =
  'rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:bg-[var(--hover)] disabled:opacity-40'
const groups = { all: 'Everyone', active: 'Active', pending: 'Invitations', inactive: 'Inactive' }
const grid =
  'grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 sm:px-5 lg:grid-cols-[minmax(0,2.25fr)_1fr_1fr_1.35fr_6rem]'

function Member({ member, self, edit }) {
  const { name, status, email, role, pendingInvite, lastLoginAt, inviteExpiresAt } = member
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const badge =
    status === 'active'
      ? 'bg-[var(--tint)] text-[var(--accent)]'
      : status === 'invited'
        ? 'bg-sky-500/10 text-[var(--text)]'
        : 'bg-[var(--surface)] text-[var(--text-muted)]'
  return (
    <li className={grid + ' py-4 text-sm hover:bg-[var(--hover)]'}>
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className="hidden size-10 shrink-0 place-items-center rounded-full bg-[var(--surface)] font-semibold text-[var(--accent)] sm:grid"
        >
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold" title={name}>
            {name}
            {self && <span className="ml-2 text-xs text-[var(--accent)]">You</span>}
          </p>
          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]" title={email}>
            {email}
          </p>
        </div>
      </div>
      <span className="col-start-1 row-start-2 text-xs font-medium lg:col-auto lg:row-auto lg:text-sm">
        {statusLabel(role)}
      </span>
      <span
        className={
          'col-start-2 row-start-2 inline-flex items-center gap-1.5 justify-self-end rounded-full px-2.5 py-1 text-xs font-semibold lg:col-auto lg:row-auto lg:justify-self-start ' +
          badge
        }
      >
        <span className="size-1.5 rounded-full bg-current" />
        {statusLabel(status)}
      </span>
      <span className="col-span-2 text-xs text-[var(--text-muted)] lg:col-span-1">
        {pendingInvite ? (
          inviteExpiresAt ? (
            (status === 'expired' ? 'Expired ' : 'Expires ') + formatDateTime(inviteExpiresAt)
          ) : (
            'Link revoked'
          )
        ) : lastLoginAt ? (
          <>
            <span className="lg:hidden">Last sign-in · </span>
            {formatDateTime(lastLoginAt)}
          </>
        ) : (
          'No sign-ins yet'
        )}
      </span>
      <div className="col-start-2 row-start-1 justify-self-end lg:col-auto lg:row-auto">
        {self ? (
          <span className="text-xs text-[var(--text-muted)]">Your account</span>
        ) : (
          <button type="button" className={outline} aria-label={'Manage ' + name} onClick={edit}>
            Manage
          </button>
        )}
      </div>
    </li>
  )
}

export default function Team() {
  const userId = useAuthStore((state) => state.user?.id)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [editor, setEditor] = useState(null)
  useEffect(() => {
    if (search.trim() === query) return
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [search, query])
  const { data, loading, error } = useWorkspaceRequest(
    fetchMembers,
    {
      search: query || undefined,
      role: role || undefined,
      status: status === 'all' ? undefined : status,
      page,
    },
    { revision },
  )
  const counts = data?.counts
  const pagination = data?.pagination
  const refresh = () => setRevision((value) => value + 1)
  function clear() {
    setRole('')
    setSearch('')
    setQuery('')
    setPage(1)
    setStatus('all')
  }
  function saved(updated) {
    if (!editor?.member) clear()
    else if (page > 1 && data?.users.length === 1) {
      const group = updated.pendingInvite ? 'pending' : updated.status
      if ((role && updated.role !== role) || (status !== 'all' && group !== status)) setPage(page - 1)
    }
    refresh()
  }
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Team members</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Invite teammates and manage workspace access.</p>
        </div>
        <button
          type="button"
          onClick={() => setEditor({})}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:brightness-95"
        >
          <UserRoundPlus size={17} />
          Add member
        </button>
      </header>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)]">
        <div
          className="grid grid-cols-2 gap-1 border-b border-[var(--border)] p-3 sm:flex sm:flex-wrap"
          aria-label="Member status"
          role="group"
        >
          {Object.entries(groups).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={status === key}
              onClick={() => {
                setPage(1)
                setStatus(key)
              }}
              className={
                'flex grow items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold sm:grow-0 ' +
                (status === key
                  ? 'bg-[var(--tint)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--hover)]')
              }
            >
              {label}
              <span className="text-xs tabular-nums opacity-80">
                {counts ? (key === 'all' ? counts.active + counts.pending + counts.inactive : counts[key]) : '–'}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 p-4 sm:px-5">
          <div className="relative w-full sm:max-w-md sm:flex-1">
            <Search aria-hidden className="absolute top-3 left-3 text-[var(--text-muted)]" size={17} />
            <input
              aria-label="Search by name or email"
              type="search"
              placeholder="Search by name or email"
              value={search}
              maxLength={120}
              onChange={(e) => setSearch(e.target.value)}
              className={filterStyle + ' w-full pl-10'}
            />
          </div>
          <select
            aria-label="Filter by role"
            value={role}
            onChange={(e) => {
              setPage(1)
              setRole(e.target.value)
            }}
            className={filterStyle + ' min-w-36'}
          >
            <option value="">All roles</option>
            <option value="admin">Admin</option>
            <option value="manager">Manager</option>
            <option value="employee">Employee</option>
          </select>
          <button
            onClick={refresh}
            type="button"
            aria-label="Refresh members"
            title="Refresh members"
            className={filterStyle + ' ml-auto hover:bg-[var(--hover)]'}
          >
            <RefreshCw size={17} />
          </button>
        </div>
        <div
          aria-hidden
          className={
            grid + ' hidden bg-[var(--surface)] py-3 text-xs font-semibold text-[var(--text-muted)] lg:grid'
          }
        >
          <span>Member</span>
          <span>Role</span>
          <span>Status</span>
          <span>Last sign-in / expiry</span>
          <span />
        </div>
        {error && (
          <div role="alert" className="space-y-3 p-8 text-center">
            <p>{error.message}</p>
            <button onClick={refresh} className={outline}>
              Try again
            </button>
          </div>
        )}
        {loading && (
          <p role="status" className="p-10 text-center text-sm text-[var(--text-muted)]">
            Loading team…
          </p>
        )}
        {data &&
          (data.users.length ? (
            <ul aria-label="Team members" className="divide-y divide-[var(--border)]">
              {data.users.map((member) => (
                <Member
                  key={member.id}
                  member={member}
                  self={member.id === userId}
                  edit={() => setEditor({ member })}
                />
              ))}
            </ul>
          ) : (
            <div className="space-y-3 p-10 text-center">
              <UsersRound className="mx-auto text-[var(--text-muted)]" size={28} />
              <p className="font-semibold">No members match these filters</p>
              <button type="button" onClick={clear} className={outline}>
                Show everyone
              </button>
            </div>
          ))}
        {pagination && pagination.totalPages > 1 && (
          <footer className="flex items-center gap-2 border-t border-[var(--border)] p-4 text-sm">
            <span className="mr-auto">
              Page {page} of {pagination.totalPages}
            </span>
            <button
              aria-label="Previous page"
              className={outline}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              aria-label="Next page"
              className={outline}
              disabled={page >= pagination.totalPages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </footer>
        )}
      </div>
      {editor && (
        <MemberEditor member={editor.member} onSaved={saved} onRefresh={refresh} onClose={() => setEditor(null)} />
      )}
    </section>
  )
}
