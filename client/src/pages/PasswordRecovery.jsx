import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Mail, MailCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import AuthLayout from '../components/common/AuthLayout.jsx'
import LoadingScreen from '../components/common/LoadingScreen.jsx'
import { useAuthStore } from '../stores/authStore.js'
import { getApiError } from '../services/api.js'
import { requestReset, resetPassword } from '../services/auth.service.js'

function BackToLogin() {
  return (
    <Link className="mt-6 flex items-center justify-center gap-2 text-sm" to="/login" replace>
      <ArrowLeft size={16} />
      Back to sign in
    </Link>
  )
}

function ForgotPassword() {
  const { state } = useLocation()
  const [email, setEmail] = useState(state?.email || '')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await requestReset(email.trim())
      setSent(true)
    } catch (reason) {
      const failure = getApiError(reason)
      setError(
        failure.code === 'REQUEST_TIMEOUT'
          ? 'The request timed out. Check your inbox before trying again.'
          : failure.message,
      )
    } finally {
      setBusy(false)
    }
  }
  if (sent)
    return (
      <AuthLayout
        title="Check your inbox"
        subtitle="If your email matches an active account, you’ll receive a password reset link."
      >
        <div role="status" className="mt-6 flex items-start gap-3 rounded-2xl bg-[var(--surface)] p-4 text-sm">
          <MailCheck className="shrink-0 text-[var(--accent)]" size={21} />
          <div className="min-w-0">
            <p className="break-all font-semibold">{email.trim()}</p>
            <p className="mt-1 leading-5 text-[var(--text-muted)]">
              The link expires in 20 minutes. Check your spam folder and wait a minute before requesting another.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="mt-5 w-full text-sm font-semibold text-[var(--accent)]"
          onClick={() => setSent(false)}
        >
          Try again or change email
        </button>
        <BackToLogin />
      </AuthLayout>
    )
  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your workspace email and we’ll send a link to reset your password."
    >
      <form className="mt-7 space-y-5" onSubmit={submit}>
        <div>
          <label htmlFor="recovery-email">Email address</label>
          <div className="auth-input">
            <Mail size={18} />
            <input
              id="recovery-email"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              maxLength={254}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                setError('')
              }}
              required
              disabled={busy}
            />
          </div>
        </div>
        {error && (
          <p role="alert" className="auth-error">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? (
            'Requesting link…'
          ) : (
            <>
              Send reset link <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>
      <BackToLogin />
    </AuthLayout>
  )
}

function ResetPassword({ token }) {
  const checking = useAuthStore((state) => state.isInitializing)
  const signedIn = useAuthStore((state) => state.isAuthenticated)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState(!/^[a-f0-9]{64}$/.test(token))
  const navigate = useNavigate()
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const { password, confirm } = Object.fromEntries(new FormData(event.currentTarget))
    if (password !== confirm) return setError('Passwords do not match.')
    if (password.length < 12 || new TextEncoder().encode(password).length > 72)
      return setError('Use at least 12 characters and no more than 72 UTF-8 bytes.')
    setError('')
    setBusy(true)
    try {
      await resetPassword(token, password)
      toast.success('Password reset. Sign in with your new password.')
      navigate('/login', { replace: true })
    } catch (reason) {
      const failure = getApiError(reason)
      if (failure.code === 'INVALID_RESET') setInvalid(true)
      else
        setError(
          ['NETWORK_ERROR', 'REQUEST_TIMEOUT'].includes(failure.code)
            ? 'Could not confirm the reset. Try signing in with your new password before requesting another link.'
            : failure.message,
        )
      setBusy(false)
    }
  }
  if (checking) return <LoadingScreen label="Checking session" />
  if (signedIn)
    return (
      <AuthLayout
        title="Already signed in"
        subtitle="Change your password in Profile, or open your reset link in a private window."
      >
        <Link to="/profile" replace className="mt-6 block text-center text-sm">
          Go to Profile
        </Link>
      </AuthLayout>
    )
  if (invalid)
    return (
      <AuthLayout
        title="Link unavailable"
        subtitle="This link is incomplete, expired or already used. Request a fresh link to continue."
      >
        <Link to="/forgot-password" replace className="mt-6 block text-center text-sm">
          Request a new link
        </Link>
        <BackToLogin />
      </AuthLayout>
    )
  return (
    <AuthLayout title="Choose a new password" subtitle="Resetting your password signs you out of every session.">
      <form className="mt-7 space-y-4" noValidate onSubmit={submit} onChange={() => setError('')}>
        {['password', 'confirm'].map((name) => (
          <div key={name}>
            <label htmlFor={name}>{name === 'password' ? 'New password' : 'Confirm new password'}</label>
            <input
              id={name}
              type="password"
              name={name}
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={72}
              disabled={busy}
            />
          </div>
        ))}
        <p className="text-xs text-[var(--text-muted)]">
          Use at least 12 characters and no more than 72 UTF-8 bytes.
        </p>
        {error && (
          <p role="alert" className="auth-error">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Reset password'}
        </button>
      </form>
      <BackToLogin />
    </AuthLayout>
  )
}

export default function PasswordRecovery({ reset = false }) {
  const { hash } = useLocation()
  return reset ? <ResetPassword key={hash} token={hash.slice(1)} /> : <ForgotPassword />
}
