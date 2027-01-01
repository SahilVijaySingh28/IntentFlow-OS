import { useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import AuthLayout from '../components/common/AuthLayout.jsx'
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
      const safeDestination =
        typeof requested === 'string' && requested.startsWith('/') && !requested.startsWith('//')
          ? requested
          : '/dashboard'
      navigate(safeDestination, { replace: true })
    } catch {}
  }

  function clearFeedback() {
    setValidationError('')
    if (error) clearError()
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your IntentFlow workspace.">
      {sessionStatus === 'network-error' && (
        <div className="mt-5 rounded-xl bg-[var(--surface)] p-4 text-sm" role="alert">
          We couldn’t restore your session.{' '}
          <button type="button" className="font-semibold underline" onClick={() => initializeAuth()}>
            Try again
          </button>
        </div>
      )}
      <form className="mt-8 space-y-5" onSubmit={submit} onChange={clearFeedback} noValidate>
        <div>
          <label htmlFor="email">Email address</label>
          <div className="auth-input">
            <Mail size={18} />
            <input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="password">Password</label>
            <Link to="/forgot-password" state={{ email }} className="text-sm">Forgot password?</Link>
          </div>
          <div className="auth-input">
            <LockKeyhole size={18} />
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-1 grid size-10 place-items-center rounded-lg hover:bg-[var(--hover)]"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {(validationError || error) && (
          <p className="auth-error" role="alert">
            {validationError || error.message}
          </p>
        )}
        <button type="submit" disabled={isLoading}>
          {isLoading ? (
            'Signing in…'
          ) : (
            <>
              Sign in <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>
      <p className="mt-7 text-center text-sm text-[var(--text-muted)]">
        {publicRegistration ? (
          <>
            New to IntentFlow? <Link to="/register">Create account</Link>
          </>
        ) : (
          'Need access? Contact your workspace admin.'
        )}
      </p>
    </AuthLayout>
  )
}
