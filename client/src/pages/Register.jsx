import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Eye, EyeOff } from 'lucide-react'
import AuthLayout from '../components/common/AuthLayout.jsx'
import { useAuthStore } from '../stores/authStore.js'

export default function Register() {
  const publicRegistration = import.meta.env.VITE_ALLOW_PUBLIC_REGISTRATION === 'true'
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [validationError, setValidationError] = useState('')
  const register = useAuthStore((state) => state.register)
  const isLoading = useAuthStore((state) => state.isLoading)
  const error = useAuthStore((state) => state.error)
  const clearError = useAuthStore((state) => state.clearError)
  const navigate = useNavigate()

  if (!publicRegistration) return <Navigate to="/login" replace />

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    clearError()
    const utf8Length = new TextEncoder().encode(form.password).length
    if (form.name.trim().length < 2) {
      setValidationError('Enter your full name.')
      return
    }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) {
      setValidationError('Enter a valid email address.')
      return
    }
    if (form.password.length < 12) {
      setValidationError('Password must be at least 12 characters.')
      return
    }
    if (utf8Length > 72) {
      setValidationError('Password must not exceed 72 UTF-8 bytes.')
      return
    }
    if (form.password !== form.confirmPassword) {
      setValidationError('Passwords do not match.')
      return
    }

    setValidationError('')
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password })
      toast.success('Account registered. Sign in to continue.')
      navigate('/login', { replace: true })
    } catch {}
  }

  return (
    <AuthLayout title="Create account" subtitle="You’ll join the workspace as an employee.">
      <form
        onChange={() => {
          setValidationError('')
          clearError()
        }}
        className="mt-7 space-y-4"
        onSubmit={submit}
        noValidate
      >
        {[
          ['name', 'Full name', 'text', 'name'],
          ['email', 'Email address', 'email', 'username'],
        ].map(([field, label, type, autocomplete]) => (
          <div key={field}>
            <label htmlFor={field} className="mb-2 block text-sm font-medium">
              {label}
            </label>
            <input
              id={field}
              type={type}
              autoComplete={autocomplete}
              value={form[field]}
              onChange={(event) => update(field, event.target.value)}
            />
          </div>
        ))}
        {['password', 'confirmPassword'].map((field) => (
          <div key={field} className="relative">
            <label htmlFor={field} className="mb-2 block text-sm font-medium">
              {field === 'password' ? 'Password' : 'Confirm password'}
            </label>
            <input
              id={field}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={form[field]}
              onChange={(event) => update(field, event.target.value)}
            />
            {field === 'password' && (
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute bottom-1.5 right-2 grid h-8 w-8 place-items-center"
                aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </div>
        ))}
        <p className="text-xs text-[var(--text-muted)]">
          Use at least 12 characters and no more than 72 UTF-8 bytes.
        </p>
        {(validationError || error) && (
          <p className="auth-error" role="alert">
            {validationError || error.message}
          </p>
        )}
        <button type="submit" disabled={isLoading}>
          {isLoading ? 'Creating account...' : 'Create account'}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-[var(--text-muted)]">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-indigo-500">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
