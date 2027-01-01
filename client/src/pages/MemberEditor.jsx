import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Link2, ShieldCheck, UserRoundPlus, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { createMember, changeMember, emailInvite } from '../services/user.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime, statusLabel } from '../utils/formatters.js'

const roles = {
  employee: 'View operations and run permitted workflows.',
  manager: 'Manage orders, inventory and customers, and generate reports.',
  admin: 'Full workspace access, including team management and all activity logs.',
}
const actionLabels = {
  revoke: 'Confirm revocation',
  update: 'Confirm changes',
  reissue: 'Create new link',
  invite: 'Create link',
  password: 'Create account',
}
const field = 'mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 font-normal'
const button =
  'rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--hover)] disabled:opacity-50'
const primary =
  'rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:brightness-95 disabled:opacity-50'

function Invitation({ result, onClose }) {
  const link = window.location.origin + '/accept-invite#' + result.inviteToken
  const input = useRef(null)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const [emailState, setEmailState] = useState('ready')
  const [emailError, setEmailError] = useState('')
  async function send() {
    setEmailState('sending')
    setEmailError('')
    try {
      await emailInvite(result.user.id, result.inviteToken)
      setEmailState('sent')
    } catch (reason) {
      const failure = getApiError(reason)
      setEmailState('ready')
      setEmailError(
        failure.code === 'STALE_INVITATION'
          ? failure.message
          : 'Could not confirm delivery. Check the address and share the link privately if needed.',
      )
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setManual(false)
    } catch {
      input.current.select()
      setManual(true)
    }
  }
  return (
    <div className="space-y-5 p-5 text-sm sm:p-6">
      <p className="break-words">
        This invitation is for <strong>{result.user.email}</strong>. They’ll enter that email and choose their
        password.
      </p>
      {result.emailEnabled ? (
        <button type="button" disabled={emailState !== 'ready'} onClick={send} className={primary + ' w-full'}>
          {emailState === 'sending'
            ? 'Sending…'
            : emailState === 'sent'
              ? 'Email accepted for delivery'
              : 'Email invitation'}
        </button>
      ) : (
        <p className="text-[var(--text-muted)]">Email delivery is off. Share the link privately.</p>
      )}
      {emailError && (
        <p role="alert" className="text-[var(--danger)]">
          {emailError}
        </p>
      )}
      <label className="block font-semibold">
        One-time invitation link
        <input className={field} ref={input} readOnly onFocus={(e) => e.target.select()} value={link} />
      </label>
      <p className="text-[var(--text-muted)]">
        Expires {formatDateTime(result.user.inviteExpiresAt)} IST. You can generate a replacement later.
      </p>
      {manual && <p role="status">Copy the selected link using your device’s copy command.</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={button}>
          Done
        </button>
        <button type="button" className={primary + ' flex items-center gap-2'} onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </div>
  )
}

export default function MemberEditor({ member, onSaved, onClose, onRefresh }) {
  const modal = useRef(null)
  const request = useRef(null)
  const [role, setRole] = useState(member?.role ?? 'employee')
  const [active, setActive] = useState(member?.isActive ?? true)
  const [method, setMethod] = useState('invite')
  const [review, setReview] = useState(null)
  const [invitation, setInvitation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = member?.pendingInvite
  const actionLabel = review
    ? actionLabels[review]
    : member
      ? pending
        ? 'Replace link'
        : 'Review changes'
      : actionLabels[method]
  const changed = member && (role !== member.role || active !== member.isActive)
  const Icon = invitation ? Link2 : member ? ShieldCheck : UserRoundPlus
  const title = invitation
    ? 'Invitation ready'
    : review
      ? 'Review access'
      : member
        ? 'Manage access'
        : 'Add member'

  useEffect(() => {
    const dialog = modal.current
    dialog.showModal()
    return () => {
      request.current?.abort()
      dialog.close()
    }
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    setError('')
    const form = Object.fromEntries(new FormData(event.currentTarget))
    if (!member) {
      form.name = form.name.trim()
      form.email = form.email.trim()
      if (form.name.length < 2) return setError('Enter a full name with at least two characters.')
      if (!/^\S+@\S+\.\S+$/.test(form.email)) return setError('Enter a valid email address.')
      if (method === 'password' && new TextEncoder().encode(form.password).length > 72)
        return setError('Use no more than 72 UTF-8 bytes.')
    } else if (!review) {
      setReview(pending ? 'reissue' : 'update')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const result = member
        ? await changeMember(
            member.id,
            {
              expectedVersion: member.version,
              operation: review,
              ...(review !== 'revoke' && { role }),
              ...(review === 'update' && { isActive: active }),
            },
            controller.signal,
          )
        : await createMember({ ...form, role, method }, controller.signal)
      if (controller.signal.aborted) return
      onSaved(result.user)
      if (result.inviteToken) setInvitation(result)
      else {
        toast.success(!member ? 'Member added' : review === 'revoke' ? 'Invitation revoked' : 'Access updated', {
          id: 'team-change',
        })
        onClose()
      }
    } catch (reason) {
      if (controller.signal.aborted) return
      const failure = getApiError(reason)
      if (['STALE_ACCOUNT', 'USER_NOT_FOUND', 'NETWORK_ERROR', 'REQUEST_TIMEOUT'].includes(failure.code))
        onRefresh()
      setError(
        ['NETWORK_ERROR', 'REQUEST_TIMEOUT'].includes(failure.code)
          ? 'Could not confirm this change. Check the team list before trying again.'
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
      aria-labelledby="member-heading"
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
      className="m-auto max-h-[94dvh] w-[min(94vw,500px)] max-w-none overflow-auto rounded-2xl bg-[var(--card)] text-[var(--text)] shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm"
    >
      <header className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-4">
        <span className="rounded-xl bg-[var(--tint)] p-2 text-[var(--accent)]">
          <Icon size={19} />
        </span>
        <h2 id="member-heading" className="flex-1 text-lg font-bold">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          disabled={busy}
          className="rounded-xl p-2 hover:bg-[var(--hover)]"
        >
          <X size={18} />
        </button>
      </header>
      {invitation ? (
        <Invitation result={invitation} onClose={onClose} />
      ) : (
        <form onSubmit={submit} className="space-y-5 p-5 text-sm sm:p-6">
          {member && (
            <div className="break-words">
              <p className="font-semibold">{member.name}</p>
              <p className="text-[var(--text-muted)]">{member.email}</p>
            </div>
          )}
          <fieldset disabled={busy} className="space-y-4">
            {!member && (
              <>
                <label className="block font-semibold">
                  Full name
                  <input name="name" className={field} required autoComplete="off" minLength={2} maxLength={120} />
                </label>
                <label className="block font-semibold">
                  Email address
                  <input name="email" type="email" className={field} autoComplete="off" maxLength={254} required />
                </label>
              </>
            )}
            {!review && (
              <>
                <div>
                  <label className="block font-semibold">
                    Role
                    <select className={field} value={role} onChange={(event) => setRole(event.target.value)}>
                      {Object.keys(roles).map((key) => (
                        <option key={key} value={key}>
                          {statusLabel(key)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">{roles[role]}</p>
                </div>
                {!member ? (
                  <>
                    <label className="block font-semibold">
                      Account setup
                      <select className={field} value={method} onChange={(e) => setMethod(e.target.value)}>
                        <option value="invite">Create invitation link</option>
                        <option value="password">Set a password now</option>
                      </select>
                    </label>
                    {method === 'invite' ? (
                      <p className="rounded-xl bg-[var(--surface)] p-3 text-[var(--text-muted)]">
                        Create a private link valid for 48 hours. Choose how to share it in the next step.
                      </p>
                    ) : (
                      <label className="block font-semibold">
                        Password
                        <input
                          className={field}
                          type="password"
                          name="password"
                          minLength={12}
                          maxLength={72}
                          autoComplete="new-password"
                          required
                        />
                        <span className="mt-2 block text-xs font-normal text-[var(--text-muted)]">
                          12 characters minimum, up to 72 UTF-8 bytes. The account will be active immediately.
                        </span>
                      </label>
                    )}
                  </>
                ) : pending ? (
                  <p className="rounded-xl bg-[var(--surface)] p-3">
                    {statusLabel(member.status)} · Sign-in stays disabled until the invitation is accepted. A new
                    link replaces the previous one.
                  </p>
                ) : (
                  <label className="block font-semibold">
                    Sign-in access
                    <select
                      value={active ? 'active' : 'inactive'}
                      onChange={(e) => setActive(e.target.value === 'active')}
                      className={field}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </label>
                )}
              </>
            )}
            {review && (
              <div className="space-y-3 rounded-xl bg-[var(--surface)] p-4" role="status">
                {review !== 'revoke' && (
                  <p>
                    Role{' '}
                    <strong className="float-right">
                      {statusLabel(member.role)} → {statusLabel(role)}
                    </strong>
                  </p>
                )}
                {review === 'update' ? (
                  <>
                    <p>
                      Sign-in{' '}
                      <strong className="float-right">
                        {statusLabel(member.status)} → {active ? 'Active' : 'Inactive'}
                      </strong>
                    </p>
                    <p>
                      {active
                        ? 'They’ll need to sign in again to use this access.'
                        : 'They’ll lose access. Their records and activity history will stay in the workspace.'}
                    </p>
                  </>
                ) : (
                  <p>
                    {review === 'revoke'
                      ? 'This link will stop working. You can issue another invitation later.'
                      : 'Only the new link will work. Choose how to share it in the next step.'}
                  </p>
                )}
              </div>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="text-[var(--danger)]">
              {error}
            </p>
          )}
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-5">
            {!review && pending && member.status === 'invited' && (
              <button
                type="button"
                className="mr-auto py-2 font-semibold text-[var(--danger)]"
                onClick={() => {
                  setError('')
                  setReview('revoke')
                }}
              >
                Revoke link
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => {
                if (review) {
                  setReview(null)
                  setError('')
                } else onClose()
              }}
            >
              {review ? 'Back' : 'Cancel'}
            </button>
            <button type="submit" disabled={busy || (member && !pending && !changed)} className={primary}>
              {busy ? 'Saving…' : actionLabel}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
