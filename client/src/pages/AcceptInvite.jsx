import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import AuthLayout from '../components/common/AuthLayout.jsx'
import LoadingScreen from '../components/common/LoadingScreen.jsx'
import { useAuthStore } from '../stores/authStore.js'
import { acceptInvite } from '../services/user.service.js'
import { getApiError } from '../services/api.js'

export default function AcceptInvite() {
  const token = useLocation().hash.slice(1)
  const navigate = useNavigate()
  const checking = useAuthStore((state) => state.isInitializing)
  const signedIn = useAuthStore((state) => state.isAuthenticated)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const { email, password, confirm } = Object.fromEntries(new FormData(event.currentTarget))
    if (password !== confirm) return setError('Passwords do not match.')
    if (new TextEncoder().encode(password).length > 72) return setError('Use no more than 72 UTF-8 bytes.')
    setBusy(true)
    setError('')
    try {
      await acceptInvite({ token, email: email.trim(), password })
      toast.success('Account ready. Sign in with your new password.')
      navigate('/login', { replace: true })
    } catch (reason) {
      setError(getApiError(reason).message)
      setBusy(false)
    }
  }

  if (checking) return <LoadingScreen label="Checking session" />
  if (signedIn)
    return (
      <AuthLayout
        title="Already signed in"
        subtitle="Open the invitation in a private window to set up a different account."
      >
        <Link className="mt-6 block font-semibold text-indigo-500" to="/dashboard" replace>
          Return to dashboard
        </Link>
      </AuthLayout>
    )
  const valid = /^[a-f0-9]{64}$/.test(token)
  return (
    <AuthLayout
      title={valid ? 'Join your team' : 'Incomplete invitation'}
      subtitle={
        valid
          ? 'Enter the email your admin invited and choose a password.'
          : 'Open the full link from your admin or ask for a new invitation.'
      }
    >
      {valid && (
        <form onSubmit={submit} className="mt-7 space-y-4">
          <label className="block text-sm font-medium">
            Email address
            <input className="mt-2" type="email" name="email" autoComplete="username" maxLength={254} required />
          </label>
          <label className="block text-sm font-medium">
            New password
            <input
              className="mt-2"
              type="password"
              name="password"
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Confirm password
            <input
              className="mt-2"
              type="password"
              name="confirm"
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
              required
            />
          </label>
          <p className="text-xs text-[var(--text-muted)]">
            Use at least 12 characters and no more than 72 UTF-8 bytes.
          </p>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {busy ? 'Activating…' : 'Activate account'}
          </button>
        </form>
      )}
      <p className="mt-5 text-center text-sm">
        <Link to="/login" replace className="font-semibold text-indigo-500">
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
