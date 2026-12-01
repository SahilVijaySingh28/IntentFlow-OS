import { ShieldX } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function Forbidden() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <ShieldX className="mx-auto h-10 w-10 text-rose-500" aria-hidden="true" />
        <h1 className="mt-5 text-2xl font-semibold">Access denied</h1>
        <p className="mt-2 max-w-md text-sm text-[var(--text-muted)]">Your current role does not include the permission required for this page.</p>
        <Link to="/dashboard" className="mt-6 inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Return to dashboard</Link>
      </div>
    </div>
  )
}
