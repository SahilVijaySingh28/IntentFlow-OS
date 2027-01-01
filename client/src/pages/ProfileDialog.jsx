import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { KeyRound, LogOut, PencilLine, X } from 'lucide-react'
import { useSignOut } from '../hooks/useSignOut.js'
import { useAuthStore } from '../stores/authStore.js'
import { revokeSessions } from '../services/auth.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime } from '../utils/formatters.js'

const actions = {
  name: { title: 'Edit display name', button: 'Save name', icon: PencilLine },
  password: { title: 'Change password', button: 'Change password and sign out', icon: KeyRound },
  current: { title: 'Sign out here?', button: 'Sign out', icon: LogOut },
  single: { title: 'End this session?', button: 'End session', icon: LogOut },
  others: { title: 'Sign out other sessions?', button: 'Sign out others', icon: LogOut },
}
const input = 'mt-2 block w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 font-normal'
const passwordFields = [
  ['currentPassword', 'Current password'],
  ['newPassword', 'New password'],
  ['confirm', 'Confirm new password'],
]

function validatePassword({ currentPassword, newPassword, confirm }) {
  if (!currentPassword) return 'Enter your current password.'
  if (newPassword.length < 12) return 'Use at least 12 characters for your new password.'
  if (new TextEncoder().encode(newPassword).length > 72) return 'Use no more than 72 UTF-8 bytes.'
  if (newPassword === currentPassword) return 'Choose a password different from your current password.'
  if (newPassword !== confirm) return 'New passwords do not match.'
}

export default function ProfileDialog({ kind, user, session, onClose, onReload }) {
  const { title, button, icon: Icon } = actions[kind]
  const modal = useRef(null)
  const request = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [visible, setVisible] = useState(false)
  const changePassword = useAuthStore((state) => state.changePassword)
  const updateName = useAuthStore((state) => state.updateName)
  const { signOut } = useSignOut()
  const navigate = useNavigate()

  useEffect(() => {
    const dialog = modal.current
    dialog.showModal()
    dialog.querySelector('input:not([type=hidden])')?.focus()
    return () => {
      request.current?.abort()
      dialog.close()
    }
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (kind === 'name') {
      if (fields.name.trim().length < 2) return setError('Enter a name with at least two characters.')
      if (fields.name.trim() === user.name) return setError('Enter a different display name.')
    }
    if (kind === 'password') {
      const problem = validatePassword(fields)
      if (problem) return setError(problem)
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      if (kind === 'current') return await signOut()
      if (kind === 'password') {
        await changePassword(
          { currentPassword: fields.currentPassword, newPassword: fields.newPassword },
          controller.signal,
        )
        toast.success('Password changed. Sign in again with your new password.')
        navigate('/login', { replace: true })
        return
      }
      if (kind === 'name') {
        await updateName(fields.name.trim(), controller.signal)
      } else {
        await revokeSessions(kind === 'others' ? 'others' : session.id, controller.signal)
      }
      if (controller.signal.aborted) return
      if (kind !== 'name') onReload()
      toast.success(
        kind === 'name' ? 'Name updated' : kind === 'others' ? 'Other sessions signed out' : 'Session ended',
      )
      onClose()
    } catch (reason) {
      if (controller.signal.aborted) return
      const failure = getApiError(reason)
      if (failure.code === 'SESSION_NOT_FOUND') {
        onReload()
        onClose()
        toast('This session has already ended.')
        return
      }
      const unknown = ['REQUEST_TIMEOUT', 'NETWORK_ERROR'].includes(failure.code)
      setError(
        unknown
          ? 'Could not confirm this change. Check your connection and refresh your profile.'
          : failure.message,
      )
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <dialog
      ref={modal}
      aria-labelledby="profile-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
      className="m-auto max-h-[94dvh] w-[min(94vw,480px)] max-w-none overflow-auto rounded-2xl bg-[var(--card)] text-[var(--text)] shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm"
    >
      <header className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-4">
        <span className="rounded-xl bg-[var(--tint)] p-2 text-[var(--accent)]">
          <Icon size={19} />
        </span>
        <h2 className="flex-1 text-lg font-bold" id="profile-dialog-title">
          {title}
        </h2>
        <button
          type="button"
          disabled={busy}
          aria-label="Close"
          className="rounded-xl p-2 hover:bg-[var(--hover)]"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>
      <form className="space-y-4 p-5 text-sm sm:p-6" noValidate onSubmit={submit} onChange={() => setError('')}>
        <fieldset className="space-y-4" disabled={busy}>
          {kind === 'name' && (
            <label className="block font-semibold">
              Display name
              <input
                name="name"
                className={input}
                defaultValue={user.name}
                required
                maxLength={120}
                autoComplete="name"
              />
            </label>
          )}
          {kind === 'password' && (
            <>
              <input type="hidden" name="username" value={user.email} autoComplete="username" />
              {passwordFields.map(([name, label]) => (
                <label key={name} className="block font-semibold">
                  {label}
                  <input
                    name={name}
                    className={input}
                    type={visible ? 'text' : 'password'}
                    autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'}
                    required
                    maxLength={72}
                  />
                </label>
              ))}
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
                Show passwords
              </label>
              <p className="text-xs text-[var(--text-muted)]">
                Use at least 12 characters and no more than 72 UTF-8 bytes.
              </p>
              <p className="rounded-xl bg-[var(--surface)] p-3">
                Changing your password signs you out of every session, including this one.
              </p>
            </>
          )}
          {kind === 'current' && <p>You’ll need to sign in again here. Your other sessions will stay active.</p>}
          {kind === 'others' && (
            <p>Only this session will stay active. You’ll need to sign in again everywhere else.</p>
          )}
          {kind === 'single' && (
            <p>
              Sign out of <strong>{session.device}</strong> from {formatDateTime(session.signedInAt)} IST? You’ll
              stay signed in here.
            </p>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="text-[var(--danger)]">
            {error}
          </p>
        )}
        <footer className="flex flex-col-reverse justify-end gap-2 border-t sm:flex-row border-[var(--border)] pt-4">
          <button
            type="button"
            className="rounded-xl border border-[var(--border)] px-4 py-2.5 font-semibold hover:bg-[var(--hover)]"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:brightness-95 disabled:opacity-50"
          >
            {busy ? 'Please wait…' : button}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
