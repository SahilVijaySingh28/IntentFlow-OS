import { parseBusinessDate } from '../utils/dateRange.js'
import Workflow from '../models/Workflow.js'
import { evaluateWorkflowPermissions } from '../engine/permissionEngine.js'
import { getReportById } from './report.service.js'
import { semanticValidateIntent } from '../engine/intentValidator.js'

const clarify = (question, field) => ({
  schemaVersion: 1, status: 'needs_clarification', source: 'local', goals: [],
  clarification: { question, missingFields: [field] },
})

export async function resolveWorkflowReference(objective, context, auth) {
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
