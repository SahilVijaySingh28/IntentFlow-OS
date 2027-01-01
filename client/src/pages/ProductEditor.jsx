import { useEffect, useRef, useState } from 'react'
import { PackagePlus, Pencil, X } from 'lucide-react'
import { createProduct, editProduct } from '../services/product.service.js'
import { getApiError } from '../services/api.js'
import { formatPaise, toPaise } from '../utils/formatters.js'

const labels = {
  name: 'Product name',
  sku: 'SKU',
  category: 'Category',
  brand: 'Brand',
  description: 'Description',
  pricePaise: 'Selling price (₹)',
  costPricePaise: 'Unit cost (₹)',
  stock: 'Opening stock',
  reorderLevel: 'Reorder level',
}

function readDraft(form, product) {
  const values = Object.fromEntries(new FormData(form))
  const fields = {}
  for (const [key, raw] of Object.entries(values)) {
    let value = raw.trim()
    if (key === 'costPricePaise' && product && !value) continue
    if (key !== 'brand' && !value) return { field: key, message: labels[key] + ' is required.' }
    if (key === 'sku') {
      if (!/^[a-z0-9][a-z0-9._/-]*$/i.test(value)) {
        return {
          field: key,
          message:
            'Start the SKU with a letter or number. Use letters, numbers, dots, slashes, underscores or hyphens.',
        }
      }
      value = value.toUpperCase()
    }
    if (key.endsWith('Paise')) {
      value = toPaise(value)
      if (value === null)
        return { field: key, message: 'Enter a non-negative price with up to two decimal places.' }
    }
    if (key === 'stock' || key === 'reorderLevel') {
      if (!/^\d+$/.test(value) || Number(value) > 1000000) {
        return { field: key, message: 'Enter a whole number between 0 and 1,000,000.' }
      }
      value = Number(value)
    }
    if (!product || value !== (product[key] ?? '')) fields[key] = value
  }
  if (!Object.keys(fields).length) return { message: 'Make a change before reviewing.' }
  return { fields }
}

function display(key, value) {
  return key.endsWith('Paise') ? formatPaise(value) : value || (value === 0 ? '0' : 'None')
}

const button = 'rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--hover)]'

export default function ProductEditor({ product, onClose, onSaved, onReload }) {
  const dialog = useRef(null)
  const request = useRef(null)
  const [changes, setChanges] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const title = product ? 'Edit product' : 'Add product'
  const Icon = product ? Pencil : PackagePlus

  useEffect(() => {
    const modal = dialog.current
    modal.showModal()
    return () => {
      request.current?.abort()
      modal.close()
    }
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    if (!changes) {
      const draft = readDraft(event.currentTarget, product)
      if (draft.message) {
        setError(draft)
        if (draft.field) event.currentTarget.elements.namedItem(draft.field).focus()
        return
      }
      setError(null)
      setChanges(draft.fields)
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(null)
    try {
      const saved = product
        ? await editProduct(
            product.id,
            { ...changes, expectedVersion: product.expectedVersion },
            controller.signal,
          )
        : await createProduct(changes, controller.signal)
      if (!controller.signal.aborted) onSaved(saved)
    } catch (reason) {
      if (controller.signal.aborted) return
      const failure = getApiError(reason)
      if (failure.code === 'SKU_ALREADY_EXISTS') {
        setChanges(null)
        failure.field = 'sku'
      }
      setError(failure)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function field(name, maxLength, placeholder) {
    const price = name.endsWith('Paise')
    const number = ['stock', 'reorderLevel'].includes(name)
    const optional = name === 'brand' || (name === 'costPricePaise' && product)
    const value = product?.[name]
    const Control = name === 'description' ? 'textarea' : 'input'
    return (
      <label className="block min-w-0 text-sm font-semibold">
        {labels[name]}
        {optional && <span className="font-normal text-[var(--text-muted)]"> (optional)</span>}
        <Control
          name={name}
          required={!optional}
          rows={Control === 'textarea' ? 2 : undefined}
          inputMode={price ? 'decimal' : number ? 'numeric' : 'text'}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-invalid={error?.field === name}
          aria-describedby={error?.field === name ? 'product-error' : undefined}
          defaultValue={price && value != null ? (value / 100).toFixed(2) : (value ?? '')}
          className="mt-1.5 block w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-base font-normal aria-invalid:border-rose-500 sm:text-sm"
        />
      </label>
    )
  }

  const conflict = error?.code === 'PRODUCT_STATE_CONFLICT'
  return (
    <dialog
      ref={dialog}
      aria-labelledby="product-editor-title"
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
      className="m-auto max-h-[94dvh] w-[min(94vw,580px)] max-w-none overflow-hidden rounded-2xl bg-[var(--card)] text-[var(--text)] shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm"
    >
      <form onSubmit={submit} noValidate className="flex max-h-[94dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-[var(--border)] p-4 sm:px-6">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--tint)] text-[var(--accent)]">
            <Icon size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="product-editor-title" className="text-xl font-bold">
              {changes ? 'Review changes' : title}
            </h2>
            <p className="truncate text-xs text-[var(--text-muted)]">
              {product ? product.sku + ' · ' + product.name : 'New catalog entry'}
            </p>
          </div>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-lg hover:bg-[var(--hover)]"
            aria-label="Close product editor"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div hidden={Boolean(changes)} className="min-h-0 overflow-y-auto">
          <div className="space-y-4 p-4 sm:p-6" onChange={() => setError(null)}>
            {field('name', 160, 'e.g. Wireless keyboard')}
            <div className="grid grid-cols-1 gap-4 min-[460px]:grid-cols-2">
              {!product && field('sku', 80, 'e.g. KB-001')}
              {field('category', 80, 'e.g. Accessories')}
              {field('brand', 80)}
              <div className={product ? 'min-[460px]:col-span-2' : ''}>{field('description', 1000)}</div>
            </div>
            <div className="grid grid-cols-2 gap-4 border-t border-[var(--border)] pt-4">
              {field('pricePaise', 20, '0.00')}
              {field('costPricePaise', 20, product ? 'Keep existing cost' : '0.00')}
              {!product && field('stock', 7, '0')}
              {field('reorderLevel', 7, '0')}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Stock at or below the reorder level needs attention.
              {product && ' Use Update stock to change the quantity.'}
            </p>
          </div>
        </div>
        {changes && (
          <dl className="min-h-0 divide-y divide-[var(--border)] overflow-y-auto px-5 py-2 text-sm">
            {Object.entries(changes).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-3 py-3">
                <dt className="shrink-0 text-[var(--text-muted)]">{labels[key]}</dt>
                <dd className="min-w-0 text-right font-semibold wrap-anywhere">
                  {product && key !== 'costPricePaise' && (
                    <del className="block font-normal text-[var(--text-muted)]">{display(key, product[key])}</del>
                  )}
                  {display(key, value)}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {error && (
          <p role="alert" id="product-error" className="px-5 py-2 text-sm text-[var(--danger)]">
            {error.message}
          </p>
        )}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] p-4 sm:px-6">
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() => {
              if (!changes) return onClose()
              setChanges(null)
              setError(null)
            }}
          >
            {changes ? 'Back' : 'Cancel'}
          </button>
          {conflict ? (
            <button type="button" onClick={onReload} className={button}>
              Reload product
            </button>
          ) : (
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busy ? 'Saving…' : !changes ? 'Review changes' : product ? 'Save changes' : 'Create product'}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}
