import { useEffect, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus, Search, UserRound } from 'lucide-react'
import { fetchCustomers } from '../services/customer.service.js'
import { fetchProducts } from '../services/product.service.js'
import { useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import { formatPaise } from '../utils/formatters.js'

export default function OrderPicker({ kind, lines, onChoose }) {
  const customers = kind === 'customers'
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const typing = query.trim() !== search

  useEffect(() => {
    if (!typing) return
    const timer = setTimeout(() => {
      setPage(1)
      setSearch(query.trim())
    }, 275)
    return () => clearTimeout(timer)
  }, [query, typing])

  const { data, error, loading } = useWorkspaceRequest(
    customers ? fetchCustomers : fetchProducts,
    { status: 'active', page, limit: 6, ...(search && { search }) },
    { revision, enabled: !typing },
  )
  const rows = data?.[kind] ?? []
  const pages = data?.pagination?.totalPages || 1

  return (
    <section aria-label={customers ? 'Choose customer' : 'Choose products'} className="space-y-3">
      <label className="block text-sm font-semibold">
        {customers ? 'Customer' : 'Add products'}
        <span className="mt-2 flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 focus-within:ring-2 focus-within:ring-[var(--accent)]">
          <Search size={16} className="text-[var(--text-muted)]" />
          <input
            className="h-11 min-w-0 flex-1 bg-transparent text-base font-normal outline-none sm:text-sm"
            type="search"
            placeholder={customers ? 'Search by name or customer code' : 'Search by product name or SKU'}
            maxLength={120}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
      </label>
      {typing || loading ? (
        <p role="status" className="py-5 text-center text-sm text-[var(--text-muted)]">
          Searching…
        </p>
      ) : error ? (
        <div role="alert" className="text-sm text-[var(--danger)]">
          {error.message}{' '}
          <button type="button" className="underline" onClick={() => setRevision((v) => v + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)] sm:max-h-96">
            {!rows.length && (
              <p className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">
                {search
                  ? 'No matching ' + kind + '. Try a different search.'
                  : 'No active ' + kind + ' available.'}
              </p>
            )}
            {rows.map((row) => {
              const added = !customers && lines.some((line) => line.product.id === row.id)
              const unavailable = !customers && (added || !row.stock || lines.length >= 25)
              return (
                <button
                  key={row.id}
                  type="button"
                  disabled={unavailable}
                  onClick={() => onChoose(row)}
                  className="flex min-h-16 w-full items-center gap-3 p-3 text-left text-sm enabled:hover:bg-[var(--tint)] focus-visible:-outline-offset-2"
                >
                  {customers && <UserRound className="shrink-0 text-[var(--accent)]" size={18} />}
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold wrap-anywhere">{row.name}</span>
                    <span className="block text-xs text-[var(--text-muted)] wrap-anywhere">
                      {customers
                        ? row.customerCode + ' · ' + row.city
                        : row.sku + ' · ' + (row.stock ? row.stock + ' in stock' : 'Out of stock')}
                    </span>
                  </span>
                  {customers ? (
                    <ChevronRight size={16} />
                  ) : (
                    <>
                      <span className="text-right font-medium tabular-nums">{formatPaise(row.pricePaise)}</span>
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--tint)] text-[var(--accent)]">
                        {added ? (
                          <>
                            <Check size={16} />
                            <span className="sr-only">Added</span>
                          </>
                        ) : (
                          <Plus size={16} opacity={unavailable ? 0.35 : 1} />
                        )}
                      </span>
                    </>
                  )}
                </button>
              )
            })}
          </div>
          {(pages > 1 || page > 1) && (
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((v) => v - 1)}
                className="flex h-8 items-center gap-1 disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <span>
                Page {page} of {pages}
              </span>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((v) => v + 1)}
                className="flex h-8 items-center gap-1 disabled:opacity-40"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
