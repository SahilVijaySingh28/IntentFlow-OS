import { SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <SearchX className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
        <h1 className="mt-5 text-2xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">The requested URL does not exist in this application.</p>
        <Link to="/dashboard" className="mt-6 inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Return to dashboard</Link>
      </div>
    </div>
  )
}
