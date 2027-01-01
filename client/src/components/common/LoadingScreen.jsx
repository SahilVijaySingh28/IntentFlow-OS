import Brand from './Brand.jsx'
import { LoaderCircle } from 'lucide-react'

export default function LoadingScreen({ label = 'Loading' }) {
  return (
    <main
      className="grid min-h-screen place-items-center bg-[var(--bg)] text-[var(--text)]"
      role="status"
      aria-live="polite"
    >
      <div className="grid justify-items-center gap-5 text-sm">
        <Brand />
        <span className="flex items-center gap-2 text-[var(--text-muted)]">
          <LoaderCircle className="h-5 w-5 animate-spin text-indigo-500" aria-hidden="true" />
          {label}
        </span>
      </div>
    </main>
  )
}
