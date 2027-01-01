import { useEffect, useRef, useState } from 'react'
import { Bookmark, Check, ChevronDown, LoaderCircle, Trash2 } from 'lucide-react'
import { api, getApiError } from '../../services/api.js'

const endpoint = '/saved-requests'
const buttonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold hover:bg-[var(--hover)] disabled:opacity-60'

export default function SavedRequests({ objective, onReuse, disabled }) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(null)
  const pending = useRef(null)
  const text = objective.trim()
  const saved = list?.requests.some((entry) => entry.objective === text)

  useEffect(() => () => pending.current?.abort(), [])

  async function update(action, id) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(true)
    setError('')
    setRemoving(null)
    try {
      const response = await api.request({
        method: action,
        url: id ? endpoint + '/' + id : endpoint,
        data: action === 'post' ? { objective: text } : undefined,
        signal,
      })
      if (!signal.aborted) {
        setList(response.data.data)
        if (action === 'post') setOpen(true)
      }
    } catch (reason) {
      if (!signal.aborted) setError(getApiError(reason).message)
    } finally {
      pending.current = null
      if (!signal.aborted) setBusy(false)
    }
  }

  function toggle() {
    if (!open) update('get')
    setRemoving(null)
    setOpen(!open)
  }

  return (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={toggle}
          className="flex min-h-9 items-center gap-2 text-sm font-semibold text-[var(--accent)]"
        >
          <Bookmark size={16} /> Saved requests
          {list && (
            <span className="text-xs font-normal">
              {list.requests.length}/{list.limit}
            </span>
          )}
          {busy ? (
            <LoaderCircle size={14} className="animate-spin" />
          ) : (
            <ChevronDown size={14} className={open ? 'rotate-180' : ''} />
          )}
        </button>
        {text && (
          <button
            type="button"
            className={buttonClass + ' bg-[var(--tint)] text-[var(--accent)]'}
            disabled={disabled || busy || saved}
            onClick={() => update('post')}
          >
            {saved ? (
              <>
                <Check size={14} /> Saved
              </>
            ) : (
              'Save request'
            )}
          </button>
        )}
      </div>
      {error && (
        <div role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {error}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setOpen(true)
              update('get')
            }}
          >
            Refresh list
          </button>
        </div>
      )}
      {open && list && (
        <>
          <p role="status" className="my-2 text-xs text-[var(--text-muted)]">
            {list.requests.length
              ? 'Choose a request to edit it before running. Only the text is saved.'
              : 'Enter a request above and choose Save request to keep it in your account.'}
          </p>
          <ul
            aria-label="Your saved requests"
            className="max-h-52 divide-y divide-[var(--border)] overflow-y-auto rounded-xl bg-[var(--surface)]"
          >
            {list.requests.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-1 p-1">
                <button
                  type="button"
                  disabled={disabled || busy}
                  onClick={() => {
                    onReuse(entry.objective)
                    setOpen(false)
                    setRemoving(null)
                  }}
                  className="min-w-32 flex-1 rounded-lg p-2 text-left text-sm wrap-anywhere hover:bg-[var(--hover)]"
                >
                  {entry.objective}
                </button>
                {removing === entry.id ? (
                  <div className="flex">
                    <button type="button" className={buttonClass} onClick={() => setRemoving(null)}>
                      Keep
                    </button>
                    <button
                      type="button"
                      className={buttonClass + ' text-[var(--danger)]'}
                      onClick={() => update('delete', entry.id)}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={'Remove ' + entry.objective}
                    className={buttonClass + ' text-[var(--text-muted)] hover:text-[var(--danger)]'}
                    onClick={() => setRemoving(entry.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
