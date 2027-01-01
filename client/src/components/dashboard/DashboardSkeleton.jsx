export default function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-label="Loading dashboard analytics">
      <div className="grid gap-3 min-[370px]:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-32 rounded-2xl bg-[var(--card)]" />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="h-80 rounded-2xl bg-[var(--card)]" />
        <div className="h-80 rounded-2xl bg-[var(--card)]" />
      </div>
    </div>
  )
}
