import { z } from 'zod'
import { outputReference } from '../engine/workflowValidator.js'
import * as customers from '../services/customer.service.js'
import {
  customerRead, customerOrdersRead, customerActivityRead, customerCompare,
  customerCreate, customerUpdate, customerStatus,
} from '../policies/customer.policy.js'
import {
  customerId, customerCode, customerListSchema, customerOrdersSchema, customerActivitySchema,
  customerCompareSchema, customerCreateSchema, customerUpdateSchema, customerStatusSchema,
  customerIdsSchema, customerPeriodFields, validCustomerPeriod,
} from '../validators/customer.validators.js'

const sampleId = '507f1f77bcf86cd799439011'
const count = z.number().int().nonnegative()
const customer = z.strictObject({
  id: customerId, customerCode, name: z.string(), city: z.string(), state: z.string(), country: z.string(),
  status: z.enum(['active', 'inactive']), customerSince: z.date(), createdAt: z.date().optional(), updatedAt: z.date().optional(),
  expectedVersion: count,
})
const pagination = z.strictObject({ page: count, limit: count, totalRecords: count, totalPages: count })
const activity = z.looseObject({
  customer, totalOrders: count, deliveredOrders: count, failedOrders: count, cancelledOrders: count,
  realizedSalesPaise: count, realizedOrders: count, attemptedValuePaise: count, averageRealizedOrderValuePaise: count.nullable(),
  statusDistribution: z.record(z.string(), count), range: z.looseObject({ preset: z.string(), start: z.iso.datetime(), end: z.iso.datetime() }),
})
const lookup = z.strictObject({ customerId: customerId.optional(), customerCode: customerCode.optional(), includeContacts: z.literal(true).optional() })
  .refine((parameters) => Boolean(parameters.customerId) !== Boolean(parameters.customerCode))
const refs = { id: sampleId, expectedVersion: 0, status: 'active' }
const defaults = { publicOnly: true }
export const customerActivityReportFact = z.looseObject({
  ...activity.shape,
  customer: customer.extend({ customerSince: z.union([z.date(), z.iso.datetime()]),
    createdAt: z.union([z.date(), z.iso.datetime()]).optional(), updatedAt: z.union([z.date(), z.iso.datetime()]).optional() }),
})
const activityRef = {
  customer: { id: sampleId, customerCode: 'IFC-SAMPLE', name: 'Sample', city: 'Sample', state: 'Sample', country: 'India', status: 'active',
    customerSince: '2026-01-01T00:00:00.000Z', expectedVersion: 0 },
  totalOrders: 0, deliveredOrders: 0, failedOrders: 0, cancelledOrders: 0, attemptedValuePaise: 0, realizedSalesPaise: 0, realizedOrders: 0,
  averageRealizedOrderValuePaise: null, statusDistribution: {},
  range: { preset: 'all_time', start: '1970-01-01T00:00:00.000Z', end: '2026-01-01T00:00:00.000Z' },
}

function withCustomer({ parameters }) {
  const { customerId: id, customerCode: code, ...values } = parameters
  return {
    requires: [{ type: 'customer_details', parameters: id ? { customerId: id } : { customerCode: code } }],
    parameters: ([source]) => ({ ...values, customerId: outputReference(source, 'id') }),
  }
}

function mutationPlan(outcome) {
  const plan = withCustomer(outcome)
  return {
    ...plan,
    parameters: ([source]) => ({ ...plan.parameters([source]), expectedVersion: outputReference(source, 'expectedVersion') }),
  }
}

function readBack(_p, auth, result) {
  return customers.getCustomerById(result.id, auth)
}

export function registerCustomerActions({ backend, frontend, presentation }) {
  backend('customers.list', 'Retrieve filtered customers', customerRead, customerListSchema,
    z.strictObject({ customers: z.array(customer), pagination, summary: z.object({ totalMatchingCustomers: count, activeCustomers: count, inactiveCustomers: count }) }),
    customers.listCustomers, { fact: 'customer_results' })
  backend('customers.get', 'Retrieve customer profile', customerRead, lookup, customer,
    (p, auth) => p.customerId ? customers.getCustomerById(p.customerId, auth, defaults) : customers.getCustomerByCode(p.customerCode, auth, defaults),
    { fact: 'customer_details', referenceFields: refs })
  backend('customers.getOrders', 'Retrieve customer order history', customerOrdersRead,
    customerOrdersSchema.safeExtend({ customerId }), z.looseObject({ customer, orders: z.array(z.object({ id: customerId }).passthrough()), pagination }),
    ({ customerId, ...p }, auth) => customers.getCustomerOrders(customerId, p, auth, auth.workflowReferenceTime),
    { fact: 'customer_orders', requires: ['customer_details'], plan: withCustomer, referenceFields: refs })
  backend('customers.analyzeActivity', 'Calculate customer purchasing activity', customerActivityRead,
    customerActivitySchema.safeExtend({ customerId }), activity,
    ({ customerId, ...p }, auth) => customers.getCustomerActivity(customerId, p, auth, auth.workflowReferenceTime),
    { fact: 'customer_activity', requires: ['customer_details'], plan: withCustomer,
      referenceFields: { ...refs, activity: activityRef }, estimatedCost: 3 })
  backend('customers.compare', 'Compare customer purchasing activity', customerCompare, customerCompareSchema,
    z.looseObject({ customerIds: customerIdsSchema, customers: z.array(activity.omit({ range: true })).min(2).max(5) }),
    ({ customerIds, ...p }, auth) => customers.compareCustomers(customerIds, auth, p, auth.workflowReferenceTime),
    { fact: 'customer_comparison', estimatedCost: 3 })
  backend('customers.create', 'Create customer profile', customerCreate, customerCreateSchema.extend({ customerCode }), customer,
    ({ customerCode, ...p }, auth) => customers.createCustomer(p, auth, customerCode), {
      fact: 'created_customer', estimatedCost: 5, requiresConfirmation: true, referenceFields: refs, verify: readBack,
      plan: ({ parameters }) => ({ parameters: { ...parameters, customerCode: customers.generateCustomerCode() } }),
    })
  backend('customers.update', 'Edit customer profile', customerUpdate, customerUpdateSchema.safeExtend({ customerId }), customer,
    ({ customerId, ...p }, auth) => customers.updateCustomer(customerId, p, auth), {
      fact: 'updated_customer', requires: ['customer_details'], plan: mutationPlan,
      estimatedCost: 5, requiresConfirmation: true, referenceFields: refs, verify: readBack,
    })
  backend('customers.updateStatus', 'Change customer account status', customerStatus, customerStatusSchema.extend({ customerId }), customer,
    ({ customerId, ...p }, auth) => customers.updateCustomerStatus(customerId, p, auth), {
      fact: 'changed_customer_status', requires: ['customer_details'], plan: mutationPlan,
      estimatedCost: 5, requiresConfirmation: true, referenceFields: refs, verify: readBack,
    })

  const versioned = { expectedVersion: count.optional(), expectedStatus: z.enum(['active', 'inactive']).optional() }
  const browserPeriod = { ...customerPeriodFields, status: customerOrdersSchema.shape.status, paymentStatus: customerOrdersSchema.shape.paymentStatus }
  for (const [key, command, label, fact, permissions, section] of [
    ['Details', 'openCustomerDetails', 'Open customer details', 'customer_detail_command', customerRead, 'profile'],
    ['Orders', 'openCustomerOrders', 'Open customer order history', 'customer_orders_command', customerOrdersRead, 'orders'],
    ['Activity', 'openCustomerActivity', 'Open customer activity', 'customer_activity_command', customerActivityRead, 'activity'],
  ]) {
    frontend('ui.openCustomer' + key, label, permissions,
      section === 'profile' ? z.strictObject({ customerId, ...versioned }) : z.strictObject({
        customerId, filters: z.strictObject(section === 'orders' ? browserPeriod : customerPeriodFields).refine(validCustomerPeriod).default({}),
      }),
      command, fact, presentation(({ mutation, customerId: _id, customerCode: _code, ...filters }, source) => ({
        customerId: outputReference(source, 'id'),
        ...(section !== 'profile' ? { filters } : {}),
        ...(mutation ? { expectedVersion: outputReference(source, 'expectedVersion'), expectedStatus: outputReference(source, 'status') } : {}),
      })), '/customers')
  }
  frontend('ui.showCustomerComparison', 'Show customer comparison', customerCompare,
    z.strictObject({ customerIds: customerIdsSchema, ...customerPeriodFields }).refine(validCustomerPeriod),
    'showCustomerComparison', 'customer_comparison_command', presentation(({ mutation: _mutation, ...p }) => p), '/customers')
}
