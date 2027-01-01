import { useEffect, useRef, useState } from 'react'
import { Command, Sparkles, X } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions.js'
import { useUiStore } from '../../stores/uiStore.js'
import { useIntentStore } from '../../stores/intentStore.js'
import { useProductSelectionStore } from '../../stores/productSelectionStore.js'
import { useCustomerSelectionStore } from '../../stores/customerSelectionStore.js'
import IntentResultPanel from './IntentResultPanel.jsx'
import { Link, useLocation } from 'react-router-dom'
import { useWorkflowStore } from '../../stores/workflowStore.js'
import WorkflowPanel from './WorkflowPanel.jsx'
import { captureApplicationContext } from '../../stores/contextStore.js'
import { useAuthStore } from '../../stores/authStore.js'
import SavedRequests from './SavedRequests.jsx'

const examples = [
  { category: 'Orders', text: 'Show all failed orders', permissions: ['orders:read'] },
  { category: 'Orders', text: 'Show failed orders from last month', permissions: ['orders:read'] },
  { category: 'Orders', text: 'Open this order', permissions: ['orders:read'], order: true },
  {
    category: 'Inventory',
    text: 'Show products requiring restocking, excluding discontinued products',
    permissions: ['inventory:read'],
  },
  {
    category: 'Inventory',
    text: 'Compare these selected products',
    permissions: ['inventory:read', 'inventory:compare'],
    selection: true,
  },
  { category: 'Customers', text: 'Show active customers', permissions: ['customers:read'] },
  {
    category: 'Customers',
    text: "Show this customer's failed orders",
    permissions: ['customers:read', 'customers:orders:read', 'orders:read'],
    customer: true,
  },
  {
    category: 'Customers',
    text: 'Compare these selected customers',
    permissions: [
      'customers:read',
      'customers:orders:read',
      'orders:read',
      'analytics:read',
      'customers:activity:read',
      'customers:compare',
    ],
    customerSelection: true,
  },
  {
    category: 'Analytics',
    text: 'Find the top three products by merchandise sales and compare them',
    permissions: ['analytics:read', 'orders:read', 'inventory:read', 'inventory:compare'],
  },
  {
    category: 'Reports',
    text: 'Analyze failed orders and generate a PDF report',
    permissions: ['orders:read', 'reports:generate', 'reports:read_own', 'reports:download'],
  },
  {
    category: 'Conditional',
    text: 'If this product has fewer than 10 units, show its details',
    permissions: ['inventory:read'],
    product: true,
  },
  {
    category: 'Conditional',
    text: 'If this product has fewer than 10 units, increase its stock by 50',
    permissions: ['inventory:read', 'inventory:update'],
    product: true,
  },
  { category: 'Follow-up', text: 'Show the same results for last month instead', permissions: [], followup: true },
]

export default function IntentCommandBar() {
  const open = useUiStore((state) => state.intentPaletteOpen)
  const setOpen = useUiStore((state) => state.setIntentPaletteOpen)
  const { hasPermission } = usePermissions()
  const location = useLocation()
  const objective = useIntentStore((state) => state.objective)
  const setObjective = useIntentStore((state) => state.setObjective)
  const reused = useIntentStore((state) => state.reused)
  const reuse = useIntentStore((state) => state.reuse)
  const finishReuse = useIntentStore((state) => state.finishReuse)
  const selectedProductIdsSet = useProductSelectionStore((state) => state.selectedIds)
  const selectedCustomerIds = useCustomerSelectionStore((state) => state.selectedIds)
  const workflow = useWorkflowStore((state) => state.workflow)
  const workflowLoading = useWorkflowStore((state) => state.loading)
  const workflowError = useWorkflowStore((state) => state.error)
  const outcome = useWorkflowStore((state) => state.outcome)
  const startWorkflow = useWorkflowStore((state) => state.start)
  const clarify = useWorkflowStore((state) => state.clarify)
  const recover = useWorkflowStore((state) => state.recover)
  const confirm = useWorkflowStore((state) => state.confirm)
  const execute = useWorkflowStore((state) => state.execute)
  const cancel = useWorkflowStore((state) => state.cancel)
  const refresh = useWorkflowStore((state) => state.refresh)
  const userId = useAuthStore((state) => state.user?.id ?? state.user?._id)
  const inputRef = useRef(null)
  const dialogRef = useRef(null)
  const [ignorePrevious, setIgnorePrevious] = useState(false)

  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (hasPermission('intents:execute')) setOpen(true)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [hasPermission, setOpen])

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement
    inputRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleDialogKeys(event) {
      if (event.key === 'Escape') setOpen(false)
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = Array.from(
        dialogRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], summary'),
      ).filter((control) => control.getClientRects().length)
      const first = focusable[0]
      const last = focusable.at(-1)
      const boundary = event.shiftKey ? first : last
      if (boundary && document.activeElement === boundary) {
        event.preventDefault()
        const destination = event.shiftKey ? last : first
        destination.focus()
      }
    }
    window.addEventListener('keydown', handleDialogKeys)
    return () => {
      window.removeEventListener('keydown', handleDialogKeys)
      document.body.style.overflow = previousOverflow
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [open, setOpen])

  function contextSnapshot() {
    return captureApplicationContext(
      location,
      userId,
      selectedProductIdsSet,
      reused || ignorePrevious ? null : workflow,
    )
  }

  async function submitWorkflow(preview = false) {
    if (!objective.trim() || workflowLoading) return
    const result = await startWorkflow(objective.trim(), contextSnapshot(), preview)
    if (result && reused) {
      finishReuse()
      setIgnorePrevious(!result.outcome?.workflow)
    }
    if (!preview && ['awaiting_client', 'running'].includes(result?.workflow?.status)) setOpen(false)
  }

  if (!open || !hasPermission('intents:execute')) return null
  const search = new URLSearchParams(location.search)
  const visibleExamples = examples.filter(
    ({ permissions, selection, product, customer, customerSelection, order, followup }) =>
      permissions.every(hasPermission) &&
      (!selection || (location.pathname === '/inventory' && selectedProductIdsSet.size >= 2)) &&
      (!product || (location.pathname === '/inventory' && search.has('productId'))) &&
      (!customer || (location.pathname === '/customers' && search.has('customerId'))) &&
      (!customerSelection || (location.pathname === '/customers' && selectedCustomerIds.length >= 2)) &&
      (!order || (location.pathname === '/orders' && search.has('orderId'))) &&
      (!followup ||
        (!reused &&
          !ignorePrevious &&
          workflow?.plan?.some(
            (step) =>
              step.actionId === 'orders.list' && step.status === 'completed' && step.resultSummary?.verified,
          ))),
  )
  const categories = [...new Set(visibleExamples.map((item) => item.category))]

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 px-4 pt-[4dvh] sm:pt-[9dvh] backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false)
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="intent-title"
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl sm:max-h-[85dvh] border border-[var(--border)] bg-[var(--card)] shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-4">
          <Sparkles className="h-5 w-5 text-indigo-500" />
          <div className="min-w-0 flex-1">
            <h2 id="intent-title" className="text-lg font-semibold">
              Ask IntentFlow
            </h2>
            <p className="text-xs text-[var(--text-muted)]">Ask a question or describe a task to get started.</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="grid h-8 w-8 place-items-center rounded-xl hover:bg-[var(--hover)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form
          className="p-4 sm:p-5"
          onSubmit={(event) => {
            event.preventDefault()
            submitWorkflow()
          }}
        >
          <label htmlFor="intent-input" className="sr-only">
            What would you like to accomplish?
          </label>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 focus-within:ring-2 focus-within:ring-indigo-500">
            <Command className="h-4 w-4 text-[var(--text-muted)]" />
            <input
              ref={inputRef}
              id="intent-input"
              value={objective}
              onChange={(event) => setObjective(event.target.value)}
              maxLength={1000}
              placeholder="What would you like to accomplish?"
              className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--text-muted)]">
            Preview the steps first, or run now. IntentFlow will pause if it needs your approval.
          </p>
          {reused && (
            <p className="mt-2 rounded-lg bg-[var(--tint)] p-2 text-xs text-[var(--accent)]">
              New request. Check the text and current selection before running.
              <button
                type="button"
                className="ml-2 font-semibold underline"
                disabled={workflowLoading}
                onClick={() => {
                  finishReuse()
                  setObjective(workflow?.originalIntent || '')
                  setIgnorePrevious(false)
                  inputRef.current?.focus()
                }}
              >
                {workflow ? 'Back to workflow' : 'Clear'}
              </button>
            </p>
          )}
          {workflow && !reused && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span>
                {ignorePrevious
                  ? 'Previous workflow context cleared.'
                  : 'Follow-ups can use the current workflow.'}
              </span>
              <button type="button" onClick={() => setIgnorePrevious((value) => !value)}>
                {ignorePrevious ? 'Use previous workflow' : 'Clear previous context'}
              </button>
              {!ignorePrevious && (
                <button type="button" onClick={() => setObjective('Show the same results for last month instead')}>
                  Change reporting period
                </button>
              )}
              {!ignorePrevious && workflow.status === 'awaiting_confirmation' && (
                <button type="button" onClick={() => setObjective('Change the quantity to 20')}>
                  Correct stock quantity
                </button>
              )}
            </div>
          )}
          {!reused && !outcome?.workflow && <IntentResultPanel result={outcome?.interpretation} />}
          {!reused && outcome?.status === 'permission_denied' && (
            <p role="alert" className="mt-3 text-sm text-red-500">
              Workflow denied. Missing{' '}
              {(outcome.permissionIssues || []).flatMap((issue) => issue.missingPermissions).join(', ')}.
            </p>
          )}
          {!reused && outcome?.status === 'restricted' && (
            <p role="alert" className="mt-3 text-sm text-red-500">
              {outcome.message ||
                outcome.workflow?.error?.message ||
                'This combination cannot run as one workflow.'}
            </p>
          )}
          {(!workflow || reused) && workflowError && (
            <p role="alert" className="mt-3 text-sm text-red-500">
              {workflowError.message}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={workflowLoading || !objective.trim()}
              onClick={() => submitWorkflow(true)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm disabled:opacity-50"
            >
              Preview plan
            </button>
            <button
              type="submit"
              disabled={workflowLoading || !objective.trim()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {workflowLoading ? 'Working…' : 'Run objective'}
            </button>
          </div>
          <SavedRequests
            key={userId}
            objective={objective}
            disabled={workflowLoading}
            onReuse={(text) => {
              reuse(text)
              inputRef.current?.focus()
              dialogRef.current?.scrollTo?.(0, 0)
            }}
          />
          {categories.length > 0 && (
            <details
              key={objective.trim() || workflow ? 'compact' : 'expanded'}
              open={!objective.trim() && !workflow}
              className="mt-5 border-t border-[var(--border)] pt-4"
            >
              <summary className="text-sm font-semibold text-[var(--accent)]">Example requests</summary>
              <div className="mt-3 space-y-4">
                {categories.map((category) => (
                  <div key={category}>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      {category}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {visibleExamples
                        .filter((item) => item.category === category)
                        .map(({ text }) => (
                          <button
                            type="button"
                            key={text}
                            onClick={() => {
                              setObjective(text)
                              inputRef.current?.focus()
                            }}
                            className="rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-left text-xs text-[var(--text-muted)] hover:bg-[var(--tint)] hover:text-[var(--accent)]"
                          >
                            {text}
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </form>
        {!reused && workflow && (!outcome || outcome.workflow) && (
          <div className="space-y-2 px-4 pb-4">
            <p className="text-sm font-medium">{workflow.originalIntent}</p>
            <WorkflowPanel
              key={workflow.id}
              workflow={workflow}
              busy={workflowLoading}
              error={workflowError}
              onConfirm={confirm}
              onExecute={execute}
              onCancel={cancel}
              onRefresh={refresh}
              onClarify={clarify}
              onResume={recover}
            />
            <Link
              to={`/workflows?workflow=${workflow.id}`}
              onClick={() => setOpen(false)}
              className="inline-block text-sm text-indigo-500"
            >
              View in workflow history
            </Link>
          </div>
        )}
      </section>
    </div>
  )
}
