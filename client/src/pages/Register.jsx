import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Eye, EyeOff, Workflow } from 'lucide-react'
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

  function update(field, value) { setForm((current) => ({ ...current, [field]: value })) }

  async function submit(event) {
    event.preventDefault()
    clearError()
    const utf8Length = new TextEncoder().encode(form.password).length
    if (form.name.trim().length < 2) { setValidationError('Enter your full name.'); return }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) { setValidationError('Enter a valid email address.'); return }
    if (form.password.length < 12) { setValidationError('Password must be at least 12 characters.'); return }
    if (utf8Length > 72) { setValidationError('Password must not exceed 72 UTF-8 bytes.'); return }
    if (form.password !== form.confirmPassword) { setValidationError('Passwords do not match.'); return }

    setValidationError('')
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password })
      toast.success('Account registered. Sign in to continue.')
      navigate('/login', { replace: true })
    } catch {}
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--bg)] px-5 py-10 text-[var(--text)]">
      <section className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-600 text-white"><Workflow className="h-5 w-5" /></div>
          <p className="font-semibold">IntentFlow OS</p>
        </div>
        <h1 className="text-2xl font-semibold">Create account</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Public accounts receive the employee role.</p>

        <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
          {[['name','Full name','text','name'],['email','Email','email','username']].map(([field,label,type,autocomplete]) => (
            <div key={field}><label htmlFor={field} className="mb-2 block text-sm font-medium">{label}</label><input id={field} type={type} autoComplete={autocomplete} value={form[field]} onChange={(event)=>update(field,event.target.value)} className="h-11 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-indigo-500" /></div>
          ))}
          {['password','confirmPassword'].map((field) => (
            <div key={field} className="relative"><label htmlFor={field} className="mb-2 block text-sm font-medium">{field === 'password' ? 'Password' : 'Confirm password'}</label><input id={field} type={showPassword?'text':'password'} autoComplete="new-password" value={form[field]} onChange={(event)=>update(field,event.target.value)} className="h-11 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 pr-11 text-sm outline-none focus:border-indigo-500" />{field === 'password' && <button type="button" onClick={()=>setShowPassword((value)=>!value)} className="absolute bottom-1.5 right-2 grid h-8 w-8 place-items-center" aria-label={showPassword?'Hide passwords':'Show passwords'}>{showPassword?<EyeOff className="h-4 w-4"/>:<Eye className="h-4 w-4"/>}</button>}</div>
          ))}
          <p className="text-xs text-[var(--text-muted)]">Use at least 12 characters and no more than 72 UTF-8 bytes.</p>
          {(validationError || error) && <p className="rounded-md border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-500" role="alert">{validationError || error.message}</p>}
          <button type="submit" disabled={isLoading} className="h-11 w-full rounded-md bg-indigo-600 text-sm font-semibold text-white disabled:opacity-60">{isLoading?'Creating account...':'Create account'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-[var(--text-muted)]">Already have an account? <Link to="/login" className="font-medium text-indigo-500">Sign in</Link></p>
      </section>
    </main>
  )
}
