import { Construction } from 'lucide-react'

export default function DevelopmentPage({ title, description }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-indigo-500">Development stage</p>
      <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">{description}</p>
      <div className="mt-8 grid min-h-64 place-items-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--card)] text-center"><div><Construction className="mx-auto h-8 w-8 text-[var(--text-muted)]"/><h2 className="mt-4 text-sm font-semibold">Module not available yet</h2><p className="mt-2 max-w-sm text-sm text-[var(--text-muted)]">The navigation and permission foundation are ready for implementation in a later development step.</p></div></div>
    </div>
  )
}
