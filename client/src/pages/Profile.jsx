import { useState } from 'react'
import toast from 'react-hot-toast'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { useAuthStore } from '../stores/authStore.js'
import { useWorkspaceObservation } from '../hooks/useWorkspaceState.js'

const groups = {
  Dashboard: ['dashboard:read'],
  Orders: ['orders:read','orders:update','orders:cancel'],
  Inventory: ['inventory:read','inventory:update','inventory:compare'],
  Customers: ['customers:read','customers:read_sensitive','customers:orders:read','customers:activity:read','customers:compare','customers:create','customers:update','customers:status:update'],
  Reports: ['reports:read_own','reports:read_all','reports:generate','reports:download'],
  Intelligence: ['intents:execute','workflows:read_own','workflows:read_all','workflows:cancel_own','workflows:cancel_all'],
  Audit: ['audit:read_own','audit:read_all'],
  Administration: ['users:manage','analytics:read'],
}

export default function Profile() {
  const user = useAuthStore((state)=>state.user)
  const permissions = useAuthStore((state)=>state.permissions)
  const refresh = useAuthStore((state)=>state.refreshCurrentUser)
  const [loading,setLoading]=useState(false)
  useWorkspaceObservation('/profile', { data: Boolean(user) && !loading })

  async function refreshProfile(){setLoading(true);try{await refresh();toast.success('Profile refreshed')}catch{}finally{setLoading(false)}}

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase text-indigo-500">Account</p><h1 className="mt-2 text-2xl font-semibold">Profile</h1></div><button type="button" onClick={refreshProfile} disabled={loading} className="flex h-9 items-center gap-2 rounded-md border border-[var(--border)] px-3 text-sm disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Refresh</button></div>
      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <article className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-5"><div className="grid h-12 w-12 place-items-center rounded-full bg-indigo-600 text-sm font-semibold text-white">{user?.name?.split(' ').map((part)=>part[0]).join('').slice(0,2).toUpperCase()}</div><h2 className="mt-4 text-lg font-semibold">{user?.name}</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{user?.email}</p><p className="mt-3 inline-flex rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-medium capitalize text-indigo-500">{user?.role}</p></article>
        <article className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-5"><div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-500"/><h2 className="text-sm font-semibold">Account status</h2></div><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-4"><dt className="text-[var(--text-muted)]">Status</dt><dd>{user?.isActive?'Active':'Inactive'}</dd></div><div className="flex justify-between gap-4"><dt className="text-[var(--text-muted)]">Last login</dt><dd>{user?.lastLoginAt?new Date(user.lastLoginAt).toLocaleString():'Not recorded'}</dd></div></dl></article>
      </section>
      <section className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--card)] p-5"><h2 className="text-sm font-semibold">Your access</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{Object.entries(groups).map(([group,identifiers])=>{const granted=identifiers.filter((permission)=>permissions.includes(permission));return granted.length?<div key={group} className="rounded-md border border-[var(--border)] p-3"><p className="text-xs font-semibold uppercase text-[var(--text-muted)]">{group}</p><div className="mt-2 flex flex-wrap gap-1.5">{granted.map((permission)=><span key={permission} className="rounded-full bg-[var(--hover)] px-2 py-1 text-[11px]">{permission.replace(':',' · ').replaceAll('_',' ')}</span>)}</div></div>:null})}</div></section>
    </div>
  )
}
