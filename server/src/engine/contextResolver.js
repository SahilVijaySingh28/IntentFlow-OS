import mongoose from 'mongoose'
import { z } from 'zod'
import { customerId } from '../validators/customer.validators.js'
import { investigationSchema, snapshotReferenceSchema } from '../validators/investigation.validators.js'

const supportedRoutes = ['/dashboard','/orders','/inventory','/customers','/reports','/workflows','/action-history','/profile','/analytics']

export const contextSnapshotSchema = z.object({
  currentPage: z.enum(supportedRoutes).optional().default('/dashboard'),
  selectedProductIds: z.array(z.string().refine((value) => mongoose.Types.ObjectId.isValid(value))).max(5).default([]),
  selectedOrderIds: z.array(z.string().refine((value) => mongoose.Types.ObjectId.isValid(value))).max(5).default([]),
  selectedCustomerIds: z.array(customerId).max(5).default([]),
  activeCustomerId: customerId.nullable().default(null),
  activeInvestigationRef: snapshotReferenceSchema.nullable().default(null),
  currentInvestigation: investigationSchema.nullable().default(null),
  activeFilters: z.record(z.string(), z.union([z.string().max(120), z.number().finite(), z.boolean()])).refine((value) => Object.keys(value).length <= 20).default({}),
  activeProductId: z.string().refine((value) => mongoose.Types.ObjectId.isValid(value)).nullable().default(null),
  activeOrderId: z.string().refine((value) => mongoose.Types.ObjectId.isValid(value)).nullable().default(null),
  activeReportId: z.string().refine((value) => mongoose.Types.ObjectId.isValid(value)).nullable().default(null),
  recentReportId: z.string().refine((value) => mongoose.Types.ObjectId.isValid(value)).nullable().default(null),
  previousWorkflowId: z.string().refine((value) => mongoose.Types.ObjectId.isValid(value)).nullable().default(null),
  comparisonProductIds: z.array(z.string().refine((value) => mongoose.Types.ObjectId.isValid(value))).max(5).default([]),
}).strict()

export function validateContextSnapshot(context = {}) {
  return contextSnapshotSchema.parse(context)
}

export function resolveIntentContext(context, interpretedGoal) {
  const snapshot = validateContextSnapshot(context)
  const parameters = interpretedGoal.parameters || {}
  const result = { ...parameters }
  const customerIds = [...new Set(snapshot.selectedCustomerIds)]
  if (parameters.reference === 'selected_customers' && !result.customerIds) {
    if (customerIds.length < 2) return { clarification: { question: 'Select two to five customers in the Customers workspace.', missingFields: ['selectedCustomers'] } }
    result.customerIds = customerIds
    delete result.reference
  }
  if (['this_customer', 'selected_customer'].includes(parameters.reference) && !result.customerId && !result.customerCode && !result.customerName) {
    if (snapshot.activeCustomerId) result.customerId = snapshot.activeCustomerId
    else if (customerIds.length === 1) result.customerId = customerIds[0]
    if (!result.customerId) return { clarification: { question: 'Which customer should I use? Enter the customer code shown in Customers.', missingFields: ['customerReference'] } }
    delete result.reference
  }

  if (parameters.reference === 'selected_products' || parameters.reference === 'these_products') {
    const distinct = [...new Set(snapshot.selectedProductIds.map((id) => id.toLowerCase()))]
    if (distinct.length < 2) {
      return { clarification: { question: 'Which products would you like to compare? Select between two and five products.', missingFields: ['productReference'] } }
    }
    result.productIds = distinct
  }

  if (parameters.reference === 'selected_product' || parameters.reference === 'this_product' || parameters.reference === 'current_product') {
    const candidates = []
    if (snapshot.activeProductId) candidates.push(snapshot.activeProductId)
    else if (snapshot.selectedProductIds.length === 1) candidates.push(snapshot.selectedProductIds[0])
    const unique = [...new Set(candidates)]
    if (unique.length === 1) result.productId = unique[0]
    else if (snapshot.selectedProductIds.length > 1) {
      return { clarification: { question: 'Which product would you like to update or inspect?', missingFields: ['productReference'] } }
    } else {
      return { clarification: { question: 'Which product would you like to use? Select a product or provide a SKU.', missingFields: ['productReference'] } }
    }
    delete result.reference
  }

  if (parameters.reference === 'selected_order' || parameters.reference === 'this_order' || parameters.reference === 'current_order') {
    const candidates = []
    if (snapshot.activeOrderId) candidates.push(snapshot.activeOrderId)
    else if (snapshot.selectedOrderIds.length === 1) candidates.push(snapshot.selectedOrderIds[0])
    const unique = [...new Set(candidates)]
    if (unique.length === 1) result.orderId = unique[0]
    else if (snapshot.selectedOrderIds.length > 1) {
      return { clarification: { question: 'Which order would you like to inspect or change?', missingFields: ['orderReference'] } }
    } else {
      return { clarification: { question: 'Which order would you like to use? Select an order or provide an order number.', missingFields: ['orderReference'] } }
    }
    delete result.reference
  }

  if (parameters.reference === 'active_report' || parameters.reference === 'recent_report') {
    const id = parameters.reference === 'recent_report' ? snapshot.recentReportId : snapshot.activeReportId
    if (!id) return { clarification: { question: 'Which report would you like to open?', missingFields: ['reportReference'] } }
    result.reportId = id.toLowerCase()
    delete result.reference
  }

  return { parameters: result }
}
