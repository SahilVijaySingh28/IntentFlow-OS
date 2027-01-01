export default function Brand({ collapsed = false }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[21px] font-bold tracking-[-0.05em]">
      <img src="/favicon.svg" alt={collapsed ? 'IntentFlow OS' : ''} width="36" height="36" />
      {!collapsed && (
        <span>
          IntentFlow <span className="text-[var(--accent)]">OS</span>
        </span>
      )}
    </span>
  )
}
