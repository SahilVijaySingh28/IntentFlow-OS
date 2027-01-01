import Brand from './Brand.jsx'
import FlowArt from './FlowArt.jsx'
import SystemStatus from './SystemStatus.jsx'
import ThemeButton from './ThemeButton.jsx'
import './auth.css'

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <main className="auth-layout">
      <div className="auth-brand">
        <Brand />
      </div>
      <aside className="auth-story">
        <FlowArt />
        <h2>
          Your operations, <span>in sync.</span>
        </h2>
        <p>Track orders, manage inventory, and run workflows with a single request.</p>
      </aside>
      <section className="auth-panel" aria-labelledby="auth-heading">
        <div className="auth-connection">
          <SystemStatus />
        </div>
        <div className="auth-tools">
          <ThemeButton />
        </div>
        <div className="auth-content">
          <h1 id="auth-heading">{title}</h1>
          <p className="mt-2 text-[var(--text-muted)]">{subtitle}</p>
          {children}
        </div>
        <footer className="text-center text-xs text-[var(--text-muted)]">
          Built by <span className="font-semibold">Sahil Vijay Singh</span>
        </footer>
      </section>
    </main>
  )
}
