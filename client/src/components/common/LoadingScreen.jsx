import { LoaderCircle } from 'lucide-react'

export default function LoadingScreen({ label = 'Loading' }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--bg)] text-[var(--text)]" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm">
        <LoaderCircle className="h-5 w-5 animate-spin text-indigo-500" aria-hidden="true" />
        {label}
      </div>
    </main>
  )
}
