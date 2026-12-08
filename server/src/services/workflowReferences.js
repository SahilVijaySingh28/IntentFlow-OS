import { buildDateRange, businessDateLabel, parseBusinessDate } from '../utils/dateRange.js'
import Workflow from '../models/Workflow.js'
import { evaluateWorkflowPermissions } from '../engine/permissionEngine.js'
import { getReportById } from './report.service.js'
import { semanticValidateIntent } from '../engine/intentValidator.js'
import { getInvestigationSnapshot } from './investigation.service.js'
import { investigationReferenceGoal, investigationReportGoal } from '../engine/investigationIntent.js'
import { investigationSchema } from '../validators/investigation.validators.js'

const clarify = (question, field) => ({
  schemaVersion: 1, status: 'needs_clarification', source: 'local', goals: [],
  clarification: { question, missingFields: [field] },
})

export async function resolveWorkflowReference(objective, context, auth) {
  const changePeriod = /^(?:show the same results for last month instead|make that last month|actually,? I meant last month)[.!]?$/i.test(objective)
  const precedingPeriod = /^(?:show (?:the )?same results for (?:the )?preceding reporting period|use (?:the )?preceding reporting period)[.!]?$/i.test(objective)
  const exclude = /^(?:exclude|do not include) (payment timeouts|discontinued products|cancelled orders)[.!]?$/i.exec(objective)
  if (changePeriod || precedingPeriod || exclude) {
    const previous = context.previousWorkflowId && await Workflow.findOne({ _id: context.previousWorkflowId, userId: auth.userId,
      updatedAt: { $gte: new Date(Date.now() - 60 * 60_000) } }).lean()
    if (!previous || !evaluateWorkflowPermissions(previous.plan, auth).allowed) return clarify('Open a recent authorized workflow before refining its results.', 'previousWorkflow')
    const sources = previous.plan.filter((step) => ['orders.list', 'inventory.list'].includes(step.actionId) && step.status === 'completed' && previous.stepResults?.[step.stepId]?.verification?.verified)
    if (sources.length !== 1) return clarify('Choose one verified order or inventory list to refine.', 'previousWorkflow')
    const source = sources[0]
    const type = source.actionId === 'orders.list' ? 'inspect_orders' : 'inspect_inventory'
    const parameters = { ...source.parameters }
    for (const key of ['page', 'limit']) delete parameters[key]
    if (type === 'inspect_inventory') for (const key of ['sortBy', 'sortOrder', 'status', 'minPricePaise', 'maxPricePaise']) {
      if (key === 'sortBy' || key === 'sortOrder') delete parameters[key]
      else if (parameters[key] !== undefined) return clarify('Specify the inventory scope explicitly before refining this result.', 'filters')
    }
    if (changePeriod || precedingPeriod) {
      if (type !== 'inspect_orders') return clarify('Choose an order result with a reporting period.', 'dateRange')
      let prior
      if (precedingPeriod) {
        try {
          const { range } = buildDateRange(parameters, previous.referenceTime)
          const start = new Date(range.start).getTime(), end = new Date(range.end).getTime()
          if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 366 * 86400000) throw new Error('Invalid period')
          prior = { range: 'custom', startDate: businessDateLabel(new Date(start - (end - start))),
            endDate: businessDateLabel(new Date(start - 1)) }
        } catch { return clarify('Specify a bounded reporting period before asking for its predecessor.', 'dateRange') }
      }
      delete parameters.startDate; delete parameters.endDate; delete parameters.asOf
      Object.assign(parameters, precedingPeriod ? prior : { range: 'last_month' })
    } else {
      const choice = exclude[1].toLowerCase()
      if ((choice === 'discontinued products') !== (type === 'inspect_inventory')) return clarify('That exclusion does not match the previous result type.', 'filters')
      parameters[choice === 'payment timeouts' ? 'excludeFailureCode' : 'excludeStatus'] = {
        'payment timeouts': 'PAYMENT_TIMEOUT', 'discontinued products': 'discontinued', 'cancelled orders': 'cancelled',
      }[choice]
    }
    return { ...semanticValidateIntent({ schemaVersion: 1, status: 'understood', goals: [{ type, parameters }] }, context, auth),
      source: 'workflow_reference', ...(!changePeriod && !precedingPeriod ? { scopeReference: previous.referenceTime } : {}) }
  }
  const restock = /^(?:show|identify|find)(?: me)? which of (?:these|those) products (?:currently )?require restocking[.!]?$/i.test(objective)
  const csv = /^export (?:this|the) investigation (?:as|to) csv[.!]?$/i.test(objective)
  const reportFromInvestigation = /^(?:generate|create|make) (?:an? )?(updated )?(?:pdf )?report (?:from|for) (?:this|the) investigation[.!]?$/i.exec(objective)
  if (restock || csv || reportFromInvestigation) {
    const ref = context.currentPage === '/analytics' ? context.activeInvestigationRef : null
    const previousId = ref ? ref.split(':')[0] : context.previousWorkflowId
    const workflow = previousId && await Workflow.findOne({
      _id: previousId, userId: auth.userId, updatedAt: { $gte: new Date(Date.now() - 60 * 60_000) },
    }).select('plan stepResults referenceTime').lean()
    const verified = (workflow?.plan || []).filter(({ stepId, status }) => status === 'completed' && workflow.stepResults[stepId]?.result?.reference &&
      workflow.stepResults[stepId]?.verification?.verified)
    const reference = ref && workflow ? ref : (!ref && verified.length === 1 ? workflow.stepResults[verified[0].stepId].result.reference : null)
    const snapshot = reference ? await getInvestigationSnapshot(reference, auth) : null
    const query = snapshot?.query || (context.currentPage === '/analytics' && !restock ? context.currentInvestigation : null)
    if (!query) return clarify('Open a verified investigation result before referring to its findings.', 'investigationReference')
    let goal
    if (restock) {
      if (!['inventory_related_failures', 'cross_module_investigation', 'product_performance'].includes(query.investigationType)) {
        return clarify('Run an investigation with associated products before filtering its restocking results.', 'investigationReference')
      }
      const refined = investigationSchema.parse({ ...query, filters: { ...query.filters, stockStatus: 'reorder_needed' } })
      goal = investigationReferenceGoal(refined)
    } else {
      goal = investigationReportGoal(query, { format: csv ? 'csv' : 'pdf', download: csv || /\bpdf\b/i.test(objective),
        ...(!reportFromInvestigation?.[1] && snapshot ? { snapshotRef: snapshot.reference } : {}) })
    }
    return { ...semanticValidateIntent({ schemaVersion: 1, status: 'understood', goals: [goal] }, context, auth),
      source: 'workflow_reference', ...(snapshot && workflow.referenceTime ? { scopeReference: workflow.referenceTime } : {}) }
  }
  const repeat = /^show (?:me )?the same orders for last month[.!]?$/i.test(objective)
  const report = /^(?:generate|create|make) (?:a )?(?:pdf )?report for these results[.!]?$/i.test(objective)
  const open = /^(?:show|open) (?:the )?report (?:we|i) just generated[.!]?$/i.test(objective)
  const sameCustomer = /^(?:open|show) (?:me )?(?:the )?same customer[.!]?$/i.test(objective)
  const customerPeriod = /^show (?:me )?(?:the )?same customer(?:'|’)s (?:failed )?orders for last month[.!]?$/i.test(objective)
  if (!repeat && !report && !open && !sameCustomer && !customerPeriod) return null

  const previous = context.previousWorkflowId && await Workflow.findOne({
    _id: context.previousWorkflowId, userId: auth.userId, updatedAt: { $gte: new Date(Date.now() - 60 * 60_000) },
  })
  if (!previous || !evaluateWorkflowPermissions(previous.plan, auth).allowed) {
    return clarify('Run the corresponding order or report workflow first, then refer to its verified result.', 'previousWorkflow')
  }
  const actions = previous.plan.filter(({ stepId, status }) => status === 'completed' && previous.stepResults[stepId]?.verification?.verified)
  const requireOne = (actionId) => {
    const matches = actions.filter((step) => step.actionId === actionId)
    return matches.length === 1 ? matches[0] : null
  }
  let goal
  let scopeReference
  const previousActivity = report && requireOne('customers.analyzeActivity')
  if (sameCustomer || customerPeriod || previousActivity) {
    const step = previousActivity || (customerPeriod ? requireOne('customers.getOrders') : requireOne('customers.get'))
    const stored = step && previous.stepResults[step.stepId].result
    const customerId = stored?.id
    if (!customerId) return clarify('Run the corresponding workflow with one customer first.', 'previousWorkflow')
    if (previousActivity) {
      const { range, startDate, endDate } = step.parameters
      scopeReference = previous.referenceTime
      goal = { type: 'generate_report', parameters: { reportType: 'customer_activity', format: 'pdf', customerId,
        range, startDate, endDate, download: /\bpdf\b/i.test(objective) } }
    } else if (customerPeriod) {
      goal = { type: 'inspect_customer_orders', parameters: { customerId, range: 'last_month',
        ...(/\bfailed\b/i.test(objective) || step.parameters.status === 'failed' ? { status: 'failed' } : {}) } }
    } else goal = { type: 'inspect_customer', parameters: { customerId } }
  } else if (open) {
    const step = requireOne('reports.generate')
    const reportId = step && previous.stepResults[step.stepId].result?.reportId
    if (!reportId) return clarify('Which generated report would you like to open?', 'reportReference')
    const authorized = await getReportById(reportId, auth, { ownerOnly: true })
    if (authorized.workflowId !== String(previous._id)) return clarify('Which generated report would you like to open?', 'reportReference')
    goal = { type: 'open_report', parameters: { reportId } }
  } else {
    const orders = requireOne('orders.list')
    const analysis = report && requireOne('orders.analyzeFailures')
    if (!orders && !analysis) return clarify('Which verified order result should I use?', 'previousWorkflow')
    const filters = orders ? previous.stepResults[orders.stepId].result?.filters : analysis.parameters
    if (!filters) return clarify('Run an order workflow with explicit filters first.', 'previousWorkflow')
    if (report) {
      const limited = ['failureCode','search','customerId','productId','paymentStatus','paymentMethod','minAmountPaise','maxAmountPaise'].some((key) => filters[key] != null)
      if (limited || orders && filters.status !== 'failed') {
        return clarify('Report generation supports failed orders for a date range. Specify a failed-order reporting period.', 'reportType')
      }
      scopeReference = filters.asOf ? parseBusinessDate(filters.asOf).start : previous.referenceTime
      const { range, startDate, endDate } = filters
      goal = { type: 'generate_report', parameters: { reportType: 'failed_orders', format: 'pdf', range, startDate, endDate, download: /\bpdf\b/i.test(objective) } }
    } else {
      const supported = ['status','failureCode','search','paymentStatus','customerId','productId','sortBy','sortOrder']
      goal = { type: 'inspect_orders', parameters: {
        ...Object.fromEntries(Object.entries(filters).filter(([key]) => supported.includes(key))), range: 'last_month', outputPreference: 'workspace',
      } }
    }
  }
  return { ...semanticValidateIntent({ schemaVersion: 1, status: 'understood', goals: [goal] }, context, auth), source: 'workflow_reference', ...(scopeReference ? { scopeReference } : {}) }
}
