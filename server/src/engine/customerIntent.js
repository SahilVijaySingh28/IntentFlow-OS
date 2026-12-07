import { z } from 'zod'
import {
  customerCode, customerId, customerName, customerIdsSchema, customerListSchema, customerPeriodFields,
  customerCreateSchema, customerUpdateSchema, customerStatusSchema, validCustomerPeriod,
} from '../validators/customer.validators.js'
import {
  customerRead, customerOrdersRead, customerActivityRead, customerCompare, customerCreate, customerUpdate, customerStatus,
} from '../policies/customer.policy.js'
import { findCustomersByName } from '../services/customer.service.js'

export const customerReference = z.enum(['this_customer', 'selected_customer', 'selected_customers'])
export const customerScope = {
  customerId: customerId.optional(), customerCode: customerCode.optional(), customerName: customerName.optional(),
  reference: customerReference.optional(),
}
export const customerGoals = {
  inspect_customers: customerListSchema,
  inspect_customer: z.strictObject({ ...customerScope, includeContacts: z.literal(true).optional() }),
  inspect_customer_orders: z.strictObject({
    ...customerScope, ...customerPeriodFields,
    status: z.enum(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'failed', 'cancelled']).optional(),
  }).refine(validCustomerPeriod),
  analyze_customer_activity: z.strictObject({ ...customerScope, ...customerPeriodFields }).refine(validCustomerPeriod),
  compare_customers: z.strictObject({ customerIds: customerIdsSchema.optional(), reference: z.literal('selected_customers').optional(), ...customerPeriodFields }).refine(validCustomerPeriod),
  create_customer: customerCreateSchema,
  update_customer: z.strictObject({
    ...customerScope, ...Object.fromEntries(Object.entries(customerUpdateSchema.shape).filter(([key]) => key !== 'expectedVersion')),
  }).refine((values) => Object.keys(values).some((key) => !Object.hasOwn(customerScope, key))),
  update_customer_status: customerStatusSchema.omit({ expectedVersion: true }).extend(customerScope),
}
export const customerGoalPermissions = {
  inspect_customers: customerRead, inspect_customer: customerRead, inspect_customer_orders: customerOrdersRead,
  analyze_customer_activity: customerActivityRead, compare_customers: customerCompare,
  create_customer: customerCreate, update_customer: customerUpdate, update_customer_status: customerStatus,
}

export function requiresCustomerIdentity(goal) {
  return ['inspect_customer', 'inspect_customer_orders', 'analyze_customer_activity', 'update_customer', 'update_customer_status'].includes(goal.type) ||
    (goal.type === 'generate_report' && goal.parameters.reportType === 'customer_activity')
}

export const isCustomerWrite = (type) => ['create_customer', 'update_customer', 'update_customer_status'].includes(type)
const codePattern = /\bIFC-[A-Z0-9-]{3,36}\b/i
export const extractCustomerCode = (text) => text.match(codePattern)?.[0]?.toUpperCase()
export const containsCustomerContact = (text) => /@|(?:^|[^\w-])\+?\d(?:[ ()-]*\d){7,}(?![\w-])/.test(text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ''))
export const customerWriteObjective = (text) => /\b(?:add|create|edit|update|change|set|activate|deactivate)\b.*\bcustomers?\b/i.test(text) && !/\breport\b/i.test(text)
export const displayObjective = (text) => containsCustomerContact(text) && /\bcustomers?\b/i.test(text) ? 'Customer objective' : text

export function publicCustomerIntent(intent, auth) {
  if (!intent) return intent
  const clarification = intent.clarification
  const publicClarification = clarification ? Object.fromEntries(Object.entries(clarification).filter(([key]) => !['draftGoals', 'customerGoalIndex', 'ordered'].includes(key))) : clarification
  const authorized = auth.permissions.includes('customers:read_sensitive')
  return { ...intent, clarification: publicClarification, goals: intent.goals?.map((goal) =>
    authorized || !isCustomerWrite(goal.type) ? goal : { ...goal, parameters: {} }) }
}

function matchIdentity(text, name) {
  const customerCode = extractCustomerCode(text)
  if (customerCode) return { customerCode }
  if (name && !/^((this|selected|current) customer|customer)$/i.test(name)) return { customerName: name }
  return { reference: 'this_customer' }
}

function record(type, parameters) {
  return { schemaVersion: 1, status: 'understood', goals: [{ type, parameters }] }
}
function ask(question, field) {
  return { schemaVersion: 1, status: 'needs_clarification', goals: [], clarification: { question, missingFields: [field] } }
}

export function parseCustomerObjective(text, period, context = {}) {
  const normalized = text.toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?]$/, '')
  const value = text.replace(/[.!?]$/, '')
  if (/^(?:open|go to|navigate to) (?:the )?customers(?: workspace)?$/.test(normalized)) {
    return record('navigate_workspace', { route: '/customers', filters: {} })
  }
  if (/^(?:show|list|display) (?:customers (?:with|using) (?:the )?current filters|(?:the )?current customer results)$/.test(normalized)) {
    const source = context.currentPage === '/customers' ? context.activeFilters || {} : {}
    const fields = ['search', 'city', 'state', 'status', 'customerSinceFrom', 'customerSinceTo', 'sortBy', 'sortOrder']
    const allowed = Object.fromEntries(Object.entries(source).filter(([key, value]) => fields.includes(key) && typeof value === 'string' &&
      (key !== 'search' || !containsCustomerContact(value))))
    return record('inspect_customers', allowed)
  }
  if (/\b(?:generate|create|make|prepare|export|download)\b.*\bcustomer\b.*\b(?:activity|purchasing)\b.*\breport\b/.test(normalized)) {
    return record('generate_report', { reportType: 'customer_activity', format: /\bcsv\b/.test(normalized) ? 'csv' : 'pdf',
      ...matchIdentity(text), ...period, download: /\b(?:pdf|export|download)\b/.test(normalized) })
  }
  const mutation = value.match(/^(add|create|edit|update)\s+(?:a\s+|the\s+)?(new customer|this customer|customer)(?:\s+(IFC-[A-Z0-9-]{3,36}))?\s*(?::|with\s+|set\s+)\s*(.+)$/i)
  if (mutation) {
    const [, verb, , code, raw] = mutation
    const creating = /^(?:add|create)$/i.test(verb)
    const pairs = raw.split(/\s*;\s*/).map((part) => part.match(/^(name|email|phone|city|state|country)\s*=\s*(.+)$/i))
    if (pairs.some((entry) => !entry) || new Set(pairs.map((entry) => entry[1].toLowerCase())).size !== pairs.length) {
      return ask('Use one approved field per entry, such as city=Pune; state=Maharashtra.', 'customerFields')
    }
    const fields = Object.fromEntries(pairs.map(([, field, content]) => [field.toLowerCase(), field.toLowerCase() === 'phone' && /^clear$/i.test(content) ? null : content.trim()]))
    const parameters = creating ? fields : { ...matchIdentity(code || text), ...fields }
    const type = creating ? 'create_customer' : 'update_customer'
    const parsed = customerGoals[type].safeParse(parameters)
    return parsed.success ? record(type, parsed.data) : ask('Check the customer fields. New profiles need name, email, city and state.', 'customerFields')
  }
  const status = value.match(/^(activate|deactivate)\s+(?:the\s+)?(this customer|customer(?:\s+IFC-[A-Z0-9-]{3,36})?)\s*(?:because|reason\s*[:=])\s*(.{3,500})$/i)
  if (status) return record('update_customer_status', { ...matchIdentity(status[2]), status: /^deactivate$/i.test(status[1]) ? 'inactive' : 'active', reason: status[3] })
  if (/^(?:activate|deactivate)\b.*\bcustomer\b/.test(normalized)) return ask('Provide the customer and a reason for the status change.', 'customerStatusReason')
  if (/\bcompare\b.*\bcustomers\b/.test(normalized)) {
    const codes = [...new Set((text.match(/\bIFC-[A-Z0-9-]{3,36}\b/ig) || []).map((code) => code.toUpperCase()))]
    if (codes.length) return ask('Select the two to five customers in the Customers workspace and run the comparison.', 'selectedCustomers')
    return record('compare_customers', { reference: 'selected_customers', ...period })
  }
  if (/\borders?\b/.test(normalized) && /\b(?:customer(?:'s)?|their)\b/.test(normalized) &&
      (/\b(?:this|selected|current) customer\b/.test(normalized) || /\bcustomer's\b/.test(normalized) || extractCustomerCode(text) ||
      (context.currentPage === '/customers' && /\btheir\b/.test(normalized)))) {
    const status = normalized.match(/\b(failed|delivered|cancelled|pending|shipped|processing|confirmed) orders?\b/)?.[1]
    return record('inspect_customer_orders', { ...matchIdentity(text), ...period, ...(status ? { status } : {}) })
  }
  if (/\b(?:analy[sz]e|show|view|summarize)\b.*\b(?:purchasing activity|customer activity|customer sales|customer's activity)\b/.test(normalized) &&
      (/\bcustomer\b/.test(normalized) || (context.currentPage === '/customers' && (context.activeCustomerId || context.selectedCustomerIds?.length)))) {
    return record('analyze_customer_activity', { ...matchIdentity(text), ...period })
  }
  if (/^(?:show|view|find|open|get|display)\b/.test(normalized) && /\bcustomers?(?:'s)?\b/.test(normalized) &&
      /\b(?:e-?mail(?: address)?|phone(?: number)?|contact (?:details|information))\b/.test(normalized) &&
      !/\bcustomers? (?:from|in)\b/.test(normalized)) {
    return record('inspect_customer', { ...matchIdentity(text), includeContacts: true })
  }
  const open = value.match(/^(?:open|inspect|view|show|find)\s+(?:(?:this|selected|current) customer|(?:the\s+)?customer(?:\s+(.+))?)$/i)
  if (open) return record('inspect_customer', matchIdentity(text, open[1]))
  const list = value.match(/^(?:show|find|list|display)\s+(?:(?:all|the)\s+)?(?:(active|inactive)\s+)?customers(?:\s+(?:from|in)(?:\s+(city|state))?\s+(.+))?$/i)
  if (list) {
    const [, status, field, location] = list
    const state = location && /^(?:maharashtra|karnataka|tamil nadu|telangana|uttar pradesh|gujarat|rajasthan|kerala|punjab|west bengal)$/i.test(location)
    const place = field?.toLowerCase() || (state ? 'state' : 'city')
    return record('inspect_customers', { ...(status ? { status: status.toLowerCase() } : {}), ...(location ? { [place]: location } : {}) })
  }
  return null
}

export async function resolveNamedCustomers(intent, auth) {
  if (intent.status !== 'understood' || intent.permissionIssues?.length) return intent
  for (const [index, goal] of intent.goals.entries()) {
    if (!requiresCustomerIdentity(goal) || !goal.parameters.customerName) continue
    const { customerName: name, ...scope } = goal.parameters
    const matches = await findCustomersByName(name, auth)
    if (matches.length === 1) {
      goal.parameters = { ...scope, customerId: matches[0].id }
      continue
    }
    return {
      ...intent, status: 'needs_clarification', goals: [],
      clarification: {
        question: matches.length ? 'Several customers share that name. Choose the customer code.' : 'No exact name matched. Enter the customer code shown in Customers.',
        missingFields: ['customerReference'], choices: matches.slice(0, 5).map(({ customerCode, name, city, state }) => ({ customerCode, name, city, state })),
        customerGoalIndex: index, draftGoals: intent.goals, ordered: intent.ordered,
      },
    }
  }
  return intent
}
