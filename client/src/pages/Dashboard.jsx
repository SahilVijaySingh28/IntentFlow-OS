import { Boxes, ShoppingCart, Workflow } from 'lucide-react'
import { useAuthStore } from '../stores/authStore.js'

export default function Dashboard() {
  const user = useAuthStore((state)=>state.user)
  const items = [
    ['Business operations','Orders, inventory and customers are available in later development steps.',ShoppingCart],
    ['Intelligence','Workflow planning and verification are not executed yet.',Workflow],
    ['Synthetic workspace','Real records and account data are available through backend data models.',Boxes],
  ]
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-indigo-500">Workspace overview</p>
      <h1 className="mt-2 text-2xl font-semibold">Welcome, {user?.name}</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">Signed in with the {user?.role} role. Business analytics are not implemented in this step.</p>
      <section className="mt-8 grid gap-4 md:grid-cols-3" aria-label="Workspace foundations">{items.map(([title,description,Icon])=><article key={title} className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-5"><Icon className="h-5 w-5 text-indigo-500"/><h2 className="mt-4 text-sm font-semibold">{title}</h2><p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">{description}</p></article>)}</section>
    </div>
  )
}
