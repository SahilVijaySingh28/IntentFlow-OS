import { useState } from 'react'
import { getApiError } from '../../services/api.js'
import { saveCustomer } from '../../services/customer.service.js'

const fields = ['name', 'email', 'phone', 'city', 'state', 'country']
const inputClass = 'w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm'

export default function CustomerEditor({ customer, operation, onClose, onSaved, onConflict }) {
  const statusChange = operation === 'status'
  const title = statusChange ? (customer.status === 'active' ? 'Deactivate customer' : 'Activate customer') : (customer ? 'Edit customer' : 'Add customer')
  const [draft, setDraft] = useState(() => Object.fromEntries(fields.map((key) => [key, customer?.[key] ?? (key === 'country' ? 'India' : '')])))
  const [reason, setReason] = useState('')
  const [review, setReview] = useState(null)
  const [error, setError] = useState(null)
  const [pending, setPending] = useState(false)
  const [conflict, setConflict] = useState(false)

  function reviewChanges(event) {
    event.preventDefault()
    setError(null)
    if (statusChange) {
      if (reason.trim().length < 3) { setError('Enter a reason with at least three characters.'); return }
      setReview({ status: customer.status === 'active' ? 'inactive' : 'active', reason: reason.trim(), expectedVersion: customer.expectedVersion })
      return
    }
    const changes = Object.fromEntries(fields.map((key) => [key, draft[key].trim() || (key === 'phone' ? null : '')])
      .filter(([key, value]) => !customer || value !== (customer[key] ?? null)))
    if (!Object.keys(changes).length) { setError('Change a profile field to continue.'); return }
    if (fields.some((key) => key !== 'phone' && !draft[key].trim())) { setError('Complete all required profile fields.'); return }
    setReview({ ...changes, ...(customer ? { expectedVersion: customer.expectedVersion } : {}) })
  }

  async function submitChanges(event) {
    event.preventDefault()
    if (pending || conflict) return
    setPending(true)
    setError(null)
    try {
      onSaved(await saveCustomer({ id: customer?.id, operation, input: review }))
    } catch (failure) {
      const issue = getApiError(failure)
      setError(issue.message)
      setConflict(issue.code === 'CUSTOMER_STATE_CONFLICT')
    } finally {
      setPending(false)
    }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4">
    <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--card)] p-5 shadow-2xl">
      <h2 className="text-lg font-semibold">{title}</h2>
      <form className="mt-4 space-y-4" onSubmit={review ? submitChanges : reviewChanges}>
        {review ? <div className="space-y-2 text-sm">
          <h3 className="font-semibold">Review changes</h3>
          {statusChange ? <><p>{customer.name} will be marked {review.status}. Existing orders and user accounts are preserved.</p><p>Reason: {review.reason}</p></> :
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">{Object.entries(review).filter(([key]) => key !== 'expectedVersion').map(([key, value]) =>
              <div className="contents" key={key}><dt className="capitalize text-[var(--text-muted)]">{key}</dt><dd className="break-all">{value ?? 'Clear field'}</dd></div>)}</dl>}
        </div> : statusChange ? <label className="block space-y-1 text-sm">Reason<textarea className={inputClass} autoFocus value={reason} onChange={(event) => setReason(event.target.value)} required minLength={3} maxLength={500} /></label> :
          <div className="grid gap-3 sm:grid-cols-2">{fields.map((key) => <label key={key} className="space-y-1 text-sm capitalize">{key}
            <input className={inputClass} autoFocus={key === 'name'} type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
              value={draft[key]} required={key !== 'phone'} maxLength={{ name: 120, email: 254, phone: 30 }[key] || 80}
              pattern={key === 'phone' ? '\\+?[0-9 \\-]{8,30}' : undefined}
              onChange={(event) => setDraft((state) => ({ ...state, [key]: event.target.value }))} />
          </label>)}</div>}
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={pending} onClick={onClose} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm">Cancel</button>
          {review && !conflict && <button type="button" disabled={pending} onClick={() => { setReview(null); setError(null) }} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm">Back</button>}
          {conflict ? <button type="button" onClick={onConflict} className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white">Reload customer</button> :
            <button type="submit" disabled={pending} className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white disabled:opacity-50">{pending ? 'Saving…' : review ? 'Confirm and save' : 'Review changes'}</button>}
        </div>
      </form>
    </section>
  </div>
}
