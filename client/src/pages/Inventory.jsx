import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { comparisonIds } from '../engine/workspaceRoutes.js'
import { useWorkspaceObservation, useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import toast from 'react-hot-toast'
import ProductEditor from './ProductEditor.jsx'
import { AlertCircle, RefreshCw, Search, X, GitCompareArrows, Plus, Pencil } from 'lucide-react'
import { useInventory } from '../hooks/useInventory.js'
import { usePermissions } from '../hooks/usePermissions.js'
import { useUiStore } from '../stores/uiStore.js'
import { useProductSelectionStore } from '../stores/productSelectionStore.js'
import { compareProducts, updateProductStock } from '../services/product.service.js'
import { getApiError } from '../services/api.js'
import { formatNumber, formatPaise, statusLabel } from '../utils/formatters.js'

const stockColors = {
  healthy: 'text-emerald-400',
  low_stock: 'text-amber-400',
  out_of_stock: 'text-red-400',
}

export default function Inventory() {
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('inventory:manage_catalog')
  const [editor, setEditor] = useState(null)
  const canUpdate = hasPermission('inventory:update')
  const {
    filters,
    applied,
    editorKey,
    updateFilters,
    data,
    loading,
    error,
    detail,
    detailLoading,
    detailError,
    openDetail,
    closeDetail,
    refresh,
  } = useInventory()
  const selectedIds = useProductSelectionStore((state) => state.selectedIds)
  const toggleSelected = useProductSelectionStore((state) => state.toggleSelected)
  const clearSelection = useProductSelectionStore((state) => state.clearSelection)
  const [params, setParams] = useSearchParams()
  const comparisonKey = params.get('compare')
  const requestedComparison = comparisonIds(comparisonKey)
  const canCompare = hasPermission('inventory:compare')
  const comparisonOpen = Boolean(requestedComparison && canCompare)
  const {
    data: comparison,
    error: comparisonError,
    loading: comparisonLoading,
  } = useWorkspaceRequest(compareProducts, requestedComparison, { enabled: comparisonOpen })
  const [draft, setDraft] = useState(null)
  const search = draft?.key === editorKey && draft ? draft.value : filters.search
  const setSearch = (value) => setDraft({ key: editorKey, value })
  const [stockOpen, setStockOpen] = useState(false)
  const [operation, setOperation] = useState('increase')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState(null)
  const drawerRef = useRef(null)

  useWorkspaceObservation('/inventory', {
    filters: applied,
    data: Boolean(data),
    error,
    detailError,
    detailLoading,
    comparisonError,
    comparisonLoading,
    detail: detail && { id: detail.id, recordVersion: detail.expectedVersion, stock: detail.stock },
    comparison: comparisonOpen && comparison?.products.map((product) => product.id),
  })

  useEffect(() => {
    const ids = comparisonIds(comparisonKey)
    if (ids && canCompare) useProductSelectionStore.getState().setSelectedIds(ids)
  }, [comparisonKey, canCompare])

  useEffect(() => {
    if (search === filters.search) return
    const timeout = setTimeout(() => updateFilters({ search }), 350)
    return () => clearTimeout(timeout)
  }, [filters.search, search, updateFilters])

  useEffect(() => {
    if (detail || stockOpen || comparisonOpen) drawerRef.current?.focus()
  }, [detail, stockOpen, comparisonOpen])

  const proposedStock = detail
    ? operation === 'increase'
      ? detail.stock + Number(quantity || 0)
      : operation === 'decrease'
        ? detail.stock - Number(quantity || 0)
        : Number(quantity || detail.stock)
    : 0

  async function submitStockUpdate() {
    if (!detail || reason.trim().length < 3) {
      setActionError({
        code: 'VALIDATION_ERROR',
        message: 'Enter a stock update reason of at least 3 characters.',
      })
      return
    }
    const numericQuantity = Number(quantity)
    if (
      !quantity.trim() ||
      !Number.isSafeInteger(numericQuantity) ||
      numericQuantity < (operation === 'set' ? 0 : 1)
    ) {
      setActionError({ code: 'VALIDATION_ERROR', message: 'Enter a valid quantity.' })
      return
    }
    if (proposedStock < 0) {
      setActionError({ code: 'INVALID_STOCK_RESULT', message: 'The resulting stock cannot be negative.' })
      return
    }
    setActionLoading(true)
    setActionError(null)
    try {
      await updateProductStock(detail.id, {
        operation,
        quantity: numericQuantity,
        expectedVersion: detail.expectedVersion,
        reason: reason.trim(),
      })
      setStockOpen(false)
      setQuantity('')
      setReason('')
      await openDetail(detail.id)
      refresh()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally {
      setActionLoading(false)
    }
  }

  function setComparison(ids) {
    const next = new URLSearchParams(params)
    if (ids) {
      next.set('compare', ids.join(','))
      next.delete('productId')
    } else next.delete('compare')
    setParams(next)
  }

  function productSaved(product) {
    const creating = !editor.product
    setEditor(null)
    toast.success(creating ? 'Product added' : 'Product updated')
    if (creating) {
      clearSelection()
      setParams({ search: product.sku, productId: product.id })
    } else {
      refresh()
    }
  }

  const products = data?.products || []
  const pagination = data?.pagination
  const inventory = data?.summary?.inventoryHealth

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Inventory</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Monitor stock levels and compare products.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--text-muted)]">
            {selectedIds.size
              ? `${selectedIds.size} selected`
              : `${pagination?.totalRecords ?? 0} matching records`}
          </span>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={clearSelection}
              className="h-9 rounded-md border border-[var(--border)] px-3 text-xs"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={refresh}
            className="grid h-10 w-10 place-items-center rounded-md border border-[var(--border)] bg-[var(--card)]"
            aria-label="Refresh inventory"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {canManage && (
            <button
              type="button"
              className="flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white"
              onClick={() => setEditor({ product: null })}
            >
              <Plus size={17} /> Add product
            </button>
          )}
        </div>
      </header>
      {canManage && editor && (
        <ProductEditor
          product={editor.product}
          onClose={() => setEditor(null)}
          onSaved={productSaved}
          onReload={() => {
            setEditor(null)
            refresh()
          }}
        />
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Inventory health summary">
        {[
          ['Active', inventory?.activeProductCount],
          ['Healthy', inventory?.healthyStockCount],
          ['Low stock', inventory?.lowStockCount],
          ['Out of stock', inventory?.outOfStockCount],
          ['Reorder needed', inventory?.reorderNeededCount],
        ].map(([label, value], index) => (
          <div key={label} className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
            <p className="text-xs text-[var(--text-muted)]">{label}</p>
            <p
              className={`mt-2 text-2xl font-semibold ${index === 2 ? 'text-amber-400' : index === 3 ? 'text-red-400' : ''}`}
            >
              {formatNumber(value)}
            </p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap">
          <label className="flex h-10 min-w-0 flex-1 items-center lg:min-w-40 gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3">
            <Search className="h-4 w-4 text-[var(--text-muted)]" />
            <span className="sr-only">Search inventory</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, SKU, category or brand"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <input
            aria-label="Category"
            value={filters.category}
            onChange={(event) => updateFilters({ category: event.target.value })}
            placeholder="Category"
            className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          />
          <select
            aria-label="Product status"
            value={filters.status}
            onChange={(event) => updateFilters({ status: event.target.value })}
            className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="discontinued">Discontinued</option>
          </select>
          <select
            aria-label="Stock status"
            value={filters.stockStatus}
            onChange={(event) => updateFilters({ stockStatus: event.target.value })}
            className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          >
            <option value="">All stock</option>
            <option value="healthy">Healthy</option>
            <option value="low_stock">Low stock</option>
            <option value="out_of_stock">Out of stock</option>
            <option value="reorder_needed">Reorder needed</option>
          </select>
          <button
            type="button"
            onClick={() => {
              setSearch('')
              updateFilters({ category: '', status: '', stockStatus: '', minPricePaise: '', maxPricePaise: '' })
            }}
            className="h-10 rounded-md border border-[var(--border)] px-3 text-sm"
          >
            Clear filters
          </button>
        </div>
      </section>

      {canCompare && selectedIds.size >= 2 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setComparison([...selectedIds])}
            className="flex h-10 items-center gap-2 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white"
          >
            <GitCompareArrows className="h-4 w-4" />
            Compare selected
          </button>
        </div>
      )}

      {loading ? (
        <div className="h-96 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--card)]" />
      ) : error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6">
          <div className="flex gap-3">
            <AlertCircle className="h-5 w-5 text-red-400" />
            <div>
              <h2 className="font-semibold">Inventory unavailable</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">{error.message}</p>
              <button
                type="button"
                onClick={refresh}
                className="mt-4 rounded-md border border-[var(--border)] px-3 py-2 text-sm"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : (
        <article className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="w-12 px-4 py-3">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Reorder</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {products.length ? (
                  products.map((product) => (
                    <tr key={product.id} className="border-t border-[var(--border)]">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${product.name}`}
                          checked={selectedIds.has(product.id)}
                          disabled={!selectedIds.has(product.id) && selectedIds.size >= 5}
                          onChange={() => toggleSelected(product.id)}
                        />
                      </td>
                      <td className="px-4 py-3 font-medium">
                        <button
                          type="button"
                          className="text-left text-indigo-400 hover:underline"
                          onClick={() => openDetail(product.id)}
                        >
                          {product.name}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)]">{product.sku}</td>
                      <td className="px-4 py-3">{product.category}</td>
                      <td className="px-4 py-3">{formatPaise(product.pricePaise)}</td>
                      <td className="px-4 py-3">{formatNumber(product.stock)}</td>
                      <td className="px-4 py-3">{formatNumber(product.reorderLevel)}</td>
                      <td className={`px-4 py-3 ${stockColors[product.stockClassification] || ''}`}>
                        {statusLabel(product.stockClassification)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openDetail(product.id)}
                          className="rounded-md border border-[var(--border)] px-2 py-1 text-xs"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="9" className="px-4 py-12 text-center text-[var(--text-muted)]">
                      No products match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {pagination && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-[var(--text-muted)]">
            Page {pagination.page} of {pagination.totalPages || 1}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => updateFilters({ page: pagination.page - 1 })}
              className="h-9 rounded-md border border-[var(--border)] px-3 text-sm disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => updateFilters({ page: pagination.page + 1 })}
              className="h-9 rounded-md border border-[var(--border)] px-3 text-sm disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {(detail || detailLoading || detailError) && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-slate-950/60"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDetail()
          }}
        >
          <aside
            ref={drawerRef}
            tabIndex={-1}
            role="dialog"
            aria-label="Product details"
            aria-modal="true"
            className="h-full w-full max-w-xl overflow-y-auto border-l border-[var(--border)] bg-[var(--card)] p-5"
          >
            <div className="flex justify-between">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Product details</p>
                <h2 className="mt-1 wrap-anywhere text-xl font-semibold">{detail?.name || 'Loading'}</h2>
              </div>
              <button
                type="button"
                onClick={closeDetail}
                className="grid h-9 w-9 place-items-center rounded-md"
                aria-label="Close product details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {detailLoading ? (
              <p className="mt-8 text-sm text-[var(--text-muted)]">Loading product…</p>
            ) : detailError ? (
              <p className="mt-8 text-sm text-red-400">{detailError.message}</p>
            ) : (
              detail && (
                <div className="mt-5 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-md bg-[var(--surface)] p-3">
                      <p className="text-xs text-[var(--text-muted)]">SKU</p>
                      <p className="mt-1 wrap-anywhere font-medium">{detail.sku}</p>
                    </div>
                    <div className="rounded-md bg-[var(--surface)] p-3">
                      <p className="text-xs text-[var(--text-muted)]">Selling price</p>
                      <p className="mt-1 font-medium">{formatPaise(detail.pricePaise)}</p>
                    </div>
                    <div className="rounded-md bg-[var(--surface)] p-3">
                      <p className="text-xs text-[var(--text-muted)]">Available stock</p>
                      <p className="mt-1 font-medium">{detail.stock}</p>
                    </div>
                    <div className="rounded-md bg-[var(--surface)] p-3">
                      <p className="text-xs text-[var(--text-muted)]">Reorder level</p>
                      <p className="mt-1 font-medium">{detail.reorderLevel}</p>
                    </div>
                  </div>
                  <p className="wrap-anywhere text-sm font-medium">
                    {[detail.category, detail.brand].filter(Boolean).join(' · ')}
                  </p>
                  <p className="wrap-anywhere text-sm text-[var(--text-muted)]">{detail.description}</p>
                  <p className="text-sm">
                    <span className="text-[var(--text-muted)]">Stock health:</span>{' '}
                    <span className={stockColors[detail.stockClassification]}>
                      {statusLabel(detail.stockClassification)}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {hasPermission('intents:execute') && (
                      <button
                        type="button"
                        onClick={() => useUiStore.getState().setIntentPaletteOpen(true)}
                        className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
                      >
                        Ask about this product
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        className="flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold"
                        onClick={() => setEditor({ product: detail })}
                      >
                        <Pencil size={15} /> Edit product
                      </button>
                    )}
                    {canUpdate && detail.status !== 'discontinued' && (
                      <button
                        type="button"
                        onClick={() => {
                          setStockOpen(true)
                          setActionError(null)
                          setQuantity('')
                          setReason('')
                        }}
                        className="h-10 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white"
                      >
                        Update stock
                      </button>
                    )}
                  </div>
                </div>
              )
            )}
          </aside>
        </div>
      )}

      {stockOpen && detail && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--card)] p-5">
            <h2 className="text-lg font-semibold">Confirm stock update</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">Current stock: {detail.stock}</p>
            <div className="mt-4 grid gap-3">
              <select
                aria-label="Stock operation"
                value={operation}
                onChange={(event) => setOperation(event.target.value)}
                className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="increase">Increase</option>
                <option value="decrease">Decrease</option>
                <option value="set">Set exact quantity</option>
              </select>
              <input
                aria-label="Quantity"
                type="number"
                min="0"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="Quantity"
                className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              />
              <p className="text-sm text-[var(--text-muted)]">
                Proposed stock:{' '}
                <strong className="text-[var(--text)]">
                  {Number.isFinite(proposedStock) ? proposedStock : 0}
                </strong>
              </p>
              <textarea
                aria-label="Reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                placeholder="Reason"
                className="h-20 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-sm"
              />
            </div>
            {actionError && <p className="mt-3 text-sm text-red-400">{actionError.message}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setStockOpen(false)}
                className="h-9 rounded-md border border-[var(--border)] px-3 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={submitStockUpdate}
                className="h-9 rounded-md bg-indigo-600 px-3 text-sm font-medium text-white"
              >
                Confirm update
              </button>
            </div>
          </div>
        </div>
      )}

      {comparisonOpen && (
        <div
          role="dialog"
          aria-label="Product comparison"
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 p-4"
        >
          <div className="mx-auto max-w-5xl rounded-lg border border-[var(--border)] bg-[var(--card)] p-5">
            <div className="flex justify-between">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Selected products</p>
                <h2 className="mt-1 text-xl font-semibold">Product comparison</h2>
              </div>
              <button
                type="button"
                onClick={() => setComparison(null)}
                className="grid h-9 w-9 place-items-center rounded-md"
                aria-label="Close comparison"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {comparisonLoading ? (
              <p className="mt-6 text-sm text-[var(--text-muted)]">Loading comparison…</p>
            ) : comparisonError ? (
              <p className="mt-6 text-sm text-red-400">{comparisonError.message}</p>
            ) : (
              comparison && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-3">Metric</th>
                        {comparison.products.map((product) => (
                          <th key={product.id} className="px-3 py-3">
                            {product.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ['SKU', 'sku'],
                        ['Category', 'category'],
                        ['Selling price', 'pricePaise'],
                        ['Available stock', 'stock'],
                        ['Reorder level', 'reorderLevel'],
                        ['Stock health', 'stockClassification'],
                      ].map(([label, key]) => (
                        <tr key={key} className="border-t border-[var(--border)]">
                          <td className="px-3 py-3 text-[var(--text-muted)]">{label}</td>
                          {comparison.products.map((product) => (
                            <td key={product.id} className="px-3 py-3">
                              {key === 'pricePaise'
                                ? formatPaise(product[key])
                                : key === 'stockClassification'
                                  ? statusLabel(product[key])
                                  : product[key]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  )
}
