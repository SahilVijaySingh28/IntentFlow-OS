import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, UserRound, X } from 'lucide-react'
import { createOrder } from '../services/order.service.js'
import { fetchProduct } from '../services/product.service.js'
import { getApiError } from '../services/api.js'
import { formatPaise, toPaise } from '../utils/formatters.js'
import OrderPicker from './OrderPicker.jsx'

const methods = {
  cash_on_delivery: 'Cash on delivery',
  upi: 'UPI',
  card: 'Card',
  net_banking: 'Net banking',
  wallet: 'Wallet',
}
const extras = { discountPaise: 'Discount', shippingPaise: 'Shipping', taxPaise: 'Tax' }
const borderButton =
  'rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm font-semibold hover:bg-[var(--hover)]'
const textButton = 'text-sm font-semibold text-[var(--accent)] hover:underline'
const stepButton = 'grid size-8 place-items-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-35'

function validQuantity({ quantity, product }) {
  const count = Number(quantity)
  return Number.isInteger(count) && count > 0 && count <= product.stock
}

function totalsFor(lines, amounts) {
  const charges = Object.fromEntries(Object.keys(extras).map((key) => [key, toPaise(amounts[key]?.trim() || '0')]))
  const subtotal = lines.reduce((sum, line) => sum + line.product.pricePaise * Number(line.quantity), 0)
  const gross = subtotal + charges.taxPaise + charges.shippingPaise
  let issue
  if (!lines.every(validQuantity)) issue = 'Check the available quantity for each product.'
  else if (Object.values(charges).includes(null))
    issue = 'Enter non-negative amounts with up to two decimal places.'
  else if (!Number.isSafeInteger(gross)) issue = 'The order amount exceeds the supported range.'
  else if (charges.discountPaise > subtotal) issue = 'The discount cannot exceed the subtotal.'
  return { charges, subtotal, issue, total: issue ? null : gross - charges.discountPaise }
}

function OrderLine({ line, review, change, remove }) {
  const { product, quantity } = line
  const valid = validQuantity(line)
  const count = Number(quantity)
  const amount = count * product.pricePaise
  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{product.name}</p>
          <p className="text-xs text-[var(--text-muted)] wrap-anywhere">
            {product.sku} · {review && quantity + ' × '}
            {formatPaise(product.pricePaise)}
          </p>
        </div>
        <span className="font-semibold tabular-nums">
          {valid && Number.isSafeInteger(amount) ? formatPaise(amount) : '—'}
        </span>
      </div>
      {!review && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-[var(--border)]">
            <button
              type="button"
              aria-label={'Decrease ' + product.name}
              disabled={count <= 1}
              onClick={() => change(String(count - 1))}
              className={stepButton}
            >
              <Minus size={14} />
            </button>
            <input
              aria-label={'Quantity for ' + product.name}
              inputMode="numeric"
              maxLength={7}
              value={quantity}
              aria-invalid={!valid}
              className="h-8 w-[4.4rem] text-center tabular-nums aria-invalid:text-[var(--danger)]"
              onChange={(event) => {
                if (/^\d*$/.test(event.target.value)) change(event.target.value)
              }}
            />
            <button
              type="button"
              aria-label={'Increase ' + product.name}
              disabled={count >= product.stock}
              onClick={() => change(String(count + 1))}
              className={stepButton}
            >
              <Plus size={14} />
            </button>
          </div>
          <span className={valid ? 'text-xs text-[var(--text-muted)]' : 'text-xs text-[var(--danger)]'}>
            {product.stock} available
          </span>
          <button
            type="button"
            aria-label={'Remove ' + product.name}
            className={stepButton + ' ml-auto text-[var(--danger)]'}
            onClick={remove}
          >
            <Trash2 size={15} />
          </button>
        </div>
      )}
    </li>
  )
}

export default function NewOrder({ onClose, onSaved }) {
  const dialog = useRef(null)
  const body = useRef(null)
  const pending = useRef(null)
  const attempt = useRef(null)
  const [customer, setCustomer] = useState(null)
  const [lines, setLines] = useState([])
  const [method, setMethod] = useState('')
  const [amounts, setAmounts] = useState({})
  const [review, setReview] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const totals = totalsFor(lines, amounts)
  const canSubmit = customer && lines.length && method && !totals.issue

  useEffect(() => {
    const modal = dialog.current
    modal.showModal()
    return () => {
      pending.current?.abort()
      modal.close()
    }
  }, [])

  function showReview(value) {
    setReview(value)
    setError(null)
    body.current.scrollTop = 0
  }

  function pick(row) {
    if (!customer) setCustomer(row)
    else setLines((current) => [...current, { product: row, quantity: '1' }])
  }

  async function save() {
    if (!canSubmit || !review || pending.current) return
    const payload = {
      customerId: customer.id,
      paymentMethod: method,
      ...totals.charges,
      items: lines.map(({ product, quantity }) => ({
        productId: product.id,
        expectedVersion: product.expectedVersion,
        quantity: Number(quantity),
      })),
    }
    // Keep the same key when retrying an unchanged request after a network interruption.
    const signature = JSON.stringify(payload)
    if (signature !== attempt.current?.signature) attempt.current = { signature, key: crypto.randomUUID() }
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError(null)
    try {
      const order = await createOrder({ ...payload, idempotencyKey: attempt.current.key }, controller.signal)
      if (!controller.signal.aborted) onSaved(order)
    } catch (reason) {
      if (controller.signal.aborted) return
      const failure = getApiError(reason)
      const id = reason.response?.data?.details?.productId
      if (failure.code === 'CUSTOMER_UNAVAILABLE') {
        setCustomer(null)
        showReview(false)
      } else if (id && lines.some((line) => line.product.id === id)) {
        showReview(false)
        if (failure.code === 'PRODUCT_UNAVAILABLE') {
          setLines((rows) => rows.filter((row) => row.product.id !== id))
          failure.message += ' It was removed from the order.'
        } else {
          try {
            const product = await fetchProduct(id, controller.signal)
            if (controller.signal.aborted) return
            setLines((rows) => rows.map((row) => (row.product.id === id ? { ...row, product } : row)))
            failure.message += ' The product details have been refreshed.'
          } catch {
            failure.message += ' Remove and reselect the product to refresh it.'
          }
        }
      } else if (failure.code === 'ORDER_TRANSACTIONS_UNAVAILABLE') {
        failure.message = 'No order was created. Ask your administrator to enable MongoDB transactions.'
      } else if (!reason.response || reason.response.status >= 500) {
        failure.message =
          'The order could not be confirmed. Retry this same order or check Orders before starting another.'
      }
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="new-order-heading"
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
      className="m-auto w-[min(96vw,940px)] max-w-none max-h-[96dvh] overflow-hidden rounded-2xl bg-[var(--card)] text-[var(--text)] shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[96dvh] flex-col">
        <header className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] p-4 sm:px-6">
          <span className="grid size-10 place-items-center rounded-xl bg-[var(--tint)] text-[var(--accent)]">
            <ShoppingBag size={20} />
          </span>
          <div className="flex-1">
            <h2 id="new-order-heading" className="text-xl font-bold">
              {review ? 'Review order' : 'New order'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {review ? 'Check the customer, quantities and total.' : 'Choose a customer and up to 25 products.'}
            </p>
          </div>
          <button
            type="button"
            className={stepButton}
            disabled={busy}
            aria-label="Close order editor"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div ref={body} className="min-h-0 overflow-y-auto">
          <div className="grid md:grid-cols-[1.1fr_1fr]">
            <div className="space-y-4 p-4 sm:p-6">
              {customer && (
                <section className="flex items-center gap-3 rounded-xl border border-[var(--border)] p-3 text-sm">
                  <UserRound size={18} className="shrink-0 text-[var(--accent)]" />
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-semibold">{customer.name}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {customer.customerCode} · {customer.city}
                    </p>
                  </div>
                  {!review && (
                    <button type="button" className={textButton} onClick={() => setCustomer(null)}>
                      Change
                    </button>
                  )}
                </section>
              )}
              {review ? (
                <div className="space-y-3 text-sm">
                  <p>
                    Payment method <strong>{methods[method]}</strong>
                  </p>
                  <p className="rounded-xl bg-[var(--tint)] p-4 leading-relaxed text-[var(--accent)]">
                    Creating this order deducts the quantities from inventory. Payment stays pending. No payment
                    will be collected here.
                  </p>
                </div>
              ) : (
                <OrderPicker
                  kind={customer ? 'products' : 'customers'}
                  key={customer ? 'products' : 'customers'}
                  lines={lines}
                  onChoose={pick}
                />
              )}
            </div>
            <div className="min-w-0 border-t border-[var(--border)] bg-[var(--bg)] p-4 sm:p-6 md:border-t-0 md:border-l">
              <div className="flex items-center justify-between">
                <h3 className="font-bold">Order summary</h3>
                <span className="text-xs text-[var(--text-muted)]">{lines.length} / 25 products</span>
              </div>
              {!lines.length && (
                <div className="my-4 rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                  {customer ? 'Select a product to add it here.' : 'Choose a customer to start adding products.'}
                </div>
              )}
              <ul aria-label="Order items" className="divide-y divide-[var(--border)]">
                {lines.map((line) => (
                  <OrderLine
                    key={line.product.id}
                    line={line}
                    review={review}
                    change={(quantity) =>
                      setLines((rows) => rows.map((row) => (row === line ? { ...row, quantity } : row)))
                    }
                    remove={() => setLines((rows) => rows.filter((row) => row !== line))}
                  />
                ))}
              </ul>
              {!review && (
                <div className="space-y-4 border-t border-[var(--border)] py-4">
                  <label className="block text-sm font-semibold">
                    Payment method
                    <select
                      className="mt-2 block w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 font-normal"
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                    >
                      <option value="">Select payment method</option>
                      {Object.entries(methods).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <details>
                    <summary className={textButton}>Discount, shipping and tax</summary>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {Object.entries(extras).map(([key, label]) => (
                        <label className="min-w-0 text-xs font-medium" key={key}>
                          {label} (₹)
                          <input
                            inputMode="decimal"
                            maxLength={20}
                            value={amounts[key] ?? ''}
                            placeholder="0.00"
                            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] p-2 text-sm"
                            onChange={(event) => setAmounts({ ...amounts, [key]: event.target.value })}
                          />
                        </label>
                      ))}
                    </div>
                  </details>
                </div>
              )}
              <dl className="space-y-1.5 border-t border-[var(--border)] pt-3 text-sm tabular-nums">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd>
                    {lines.every(validQuantity) && Number.isSafeInteger(totals.subtotal)
                      ? formatPaise(totals.subtotal)
                      : '—'}
                  </dd>
                </div>
                {Object.entries(extras).map(
                  ([key, label]) =>
                    (review || totals.charges[key] > 0) && (
                      <div key={key} className="flex justify-between">
                        <dt>{label}</dt>
                        <dd>
                          {key === 'discountPaise' && totals.charges[key] > 0 ? '−' : ''}
                          {formatPaise(totals.charges[key])}
                        </dd>
                      </div>
                    ),
                )}
              </dl>
            </div>
          </div>
        </div>
        {(totals.issue || error) && (
          <p role="alert" className="shrink-0 px-5 py-2 text-sm text-[var(--danger)]">
            {[error, totals.issue].filter(Boolean).join(' ')}
          </p>
        )}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-4 sm:px-6">
          <div aria-live="polite">
            <p className="text-xs text-[var(--text-muted)]">Total</p>
            <strong className="text-lg tabular-nums">
              {totals.total == null ? '—' : formatPaise(totals.total)}
            </strong>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className={borderButton}
              disabled={busy}
              onClick={() => (review ? showReview(false) : onClose())}
            >
              {review ? 'Back' : 'Cancel'}
            </button>
            <button
              type="button"
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:px-4"
              disabled={busy || !canSubmit}
              onClick={() => (review ? save() : showReview(true))}
            >
              {busy ? 'Creating…' : review ? 'Create order' : 'Review order'}
              {!review && <ArrowRight className="hidden sm:block" size={16} />}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
