import { useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Eye, EyeOff, Workflow, BrainCircuit, Boxes, ShieldCheck } from 'lucide-react'
import SystemStatus from '../components/common/SystemStatus.jsx'
import { useAuthStore } from '../stores/authStore.js'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [validationError, setValidationError] = useState('')
  const login = useAuthStore((state) => state.login)
  const isLoading = useAuthStore((state) => state.isLoading)
  const error = useAuthStore((state) => state.error)
  const sessionStatus = useAuthStore((state) => state.sessionStatus)
  const initializeAuth = useAuthStore((state) => state.initializeAuth)
  const clearError = useAuthStore((state) => state.clearError)
  const navigate = useNavigate()
  const location = useLocation()
  const publicRegistration = import.meta.env.VITE_ALLOW_PUBLIC_REGISTRATION === 'true'

  async function submit(event) {
    event.preventDefault()
    clearError()

    if (!email.trim() || !password) {
      setValidationError('Enter your email and password.')
      return
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setValidationError('Enter a valid email address.')
      return
    }

    setValidationError('')
    try {
      await login({ email: email.trim(), password })
      setPassword('')
      toast.success('Signed in successfully')
      const requested = location.state?.from
      const safeDestination = typeof requested === 'string' && requested.startsWith('/') && !requested.startsWith('//') ? requested : '/dashboard'
      navigate(safeDestination, { replace: true })
    } catch {}
  }

  return (
    <main className="grid min-h-screen bg-[var(--bg)] text-[var(--text)] lg:grid-cols-[minmax(0,1.2fr)_480px]">
      <section className="hidden flex-col justify-between border-r border-[var(--border)] px-12 py-9 lg:flex xl:px-16">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-indigo-600 text-white"><Workflow className="h-5 w-5" /></div>
          <div><p className="font-semibold">IntentFlow OS</p><p className="text-xs text-[var(--text-muted)]">WebIntentOS</p></div>
        </div>
        <div className="max-w-xl">
          <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-indigo-400">Operating system for business intent</p>
          <h1 className="text-5xl font-semibold leading-[1.05]">Think it. Say it. Execute it.</h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-[var(--text-muted)]">Convert natural-language objectives into secure, verifiable business workflows.</p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[['Intelligent intent', BrainCircuit], ['Dynamic planning', Boxes], ['Secure actions', ShieldCheck]].map(([label, Icon]) => (
              <div key={label} className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
                <Icon className="h-5 w-5 text-indigo-400" />
                <p className="mt-3 text-sm font-medium">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-[var(--text-muted)]">Filter orders, compare inventory, and generate reports from one instruction.</p>
        </div>
        <p className="text-xs text-[var(--text-muted)]">Spectov Hackathon 2026 · SNH-WD-05</p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-600 text-white"><Workflow className="h-5 w-5" /></div>
            <p className="font-semibold">IntentFlow OS</p>
          </div>
          <p className="text-xs font-semibold uppercase text-indigo-500">Workspace access</p>
          <h2 className="mt-2 text-3xl font-semibold">Welcome back</h2>
          <p className="mt-2 text-sm text-[var(--text-muted)]">Filter orders, compare products, and run verified workflows. Judges can sign in with the evaluation credentials supplied privately.</p>
          {sessionStatus === 'network-error' && <div className="mt-3 rounded-md border border-[var(--border)] p-3 text-xs text-[var(--text-muted)]">
            The demo backend may still be starting. Your session can be restored when it is available.
            <button type="button" className="mt-2 block font-medium text-indigo-500" onClick={initializeAuth}>Retry session</button>
          </div>}

          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium">Email</label>
              <input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20" />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium">Password</label>
              <div className="relative">
                <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-3 pr-11 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20" />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-[var(--text-muted)] hover:bg-[var(--hover)]" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {(validationError || error) && <p className="rounded-md border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-500" role="alert">{validationError || error.message}</p>}

            <button type="submit" disabled={isLoading} className="h-11 w-full rounded-md bg-indigo-600 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60">{isLoading ? 'Signing in...' : 'Sign in'}</button>
          </form>

          {publicRegistration && <p className="mt-5 text-center text-sm text-[var(--text-muted)]">Need an account? <Link to="/register" className="font-medium text-indigo-500">Create account</Link></p>}
          <div className="mt-5"><SystemStatus /></div>
        </div>
      </section>
    </main>
  )
}
