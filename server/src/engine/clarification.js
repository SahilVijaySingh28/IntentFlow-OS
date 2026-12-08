import crypto from 'node:crypto'
import AppError from '../utils/AppError.js'
import { extractSku, parseLocalIntent } from './localIntentParser.js'
import { semanticValidateIntent } from './intentValidator.js'
import { customerCode } from '../validators/customer.validators.js'

const stockOperation = /\b(increase|decrease|set)\b/i
const stockQuantity = /\b(?:by|to)\s+(\d+)\b/i
const compound = /\b(?:and|then|before|after)\s+(?:open|show|list|find|generate|create|increase|decrease|set|update|cancel|compare|analy[sz]e)\b/i
const fail = (message) => { throw new AppError(400, 'CLARIFICATION_ANSWER_INVALID', message) }

export function clarificationRecord(question, original, version) {
  const missing = question?.missingFields ?? []
  let kind = 'unsupported'
  if (missing.includes('customerReference') && question.draftGoals?.length) kind = 'customer'
  if (missing.includes('productReference') && question.draftGoals?.length) kind = 'product'
  if (missing.includes('reportReference') && question.draftGoals?.length) kind = 'report_title'
  if (!compound.test(original)) {
    if (kind !== 'product' && /\bstock\b/i.test(original) && missing.some((field) => ['productReference', 'operation', 'quantity'].includes(field))) kind = 'stock'
    if (missing.includes('orderReference')) kind = 'order'
    if (missing.includes('reportType')) kind = 'report'
  }
  return {
    id: crypto.randomUUID(), kind, question: question?.question ?? 'What should this workflow do?',
    missingFields: missing, status: 'pending', planVersion: version,
    expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
    ...(['customer', 'product', 'report_title'].includes(kind) ? { choices: question.choices || [], draftGoals: question.draftGoals, customerGoalIndex: question.customerGoalIndex, productGoalIndex: question.productGoalIndex, reportGoalIndex: question.reportGoalIndex, ordered: Boolean(question.ordered) } : {}),
    answerHint: { stock: 'Enter a SKU, such as SKU IF-OFF-0004, and include any requested quantity.', order: 'Enter the order number, such as IFO-000001.', report: 'Choose sales, failed orders, inventory, or low stock.', report_title: 'Enter a report number from the offered choices.', customer: 'Enter the exact customer code shown in the workspace.', product: 'Enter an offered SKU or the exact SKU shown in Inventory.', unsupported: 'This question requires a newly phrased objective.' }[kind],
  }
}

export function applyClarification(workflow, answer, auth) {
  const original = workflow.originalIntent
  const { kind } = workflow.clarification
  const context = workflow.contextSnapshot
  let parsed
  if (kind === 'stock') {
    const oldOperation = original.match(stockOperation)?.[1]?.toLowerCase()
    const oldQuantity = original.match(stockQuantity)?.[1] ?? original.match(/\b(\d+)\s+units?\b/i)?.[1]
    const oldSku = extractSku(original)
    const text = answer.trim().replace(/[.!]$/, '')
    const full = text.match(/^(?:(increase|decrease|set)\s+(?:(?:the\s+)?stock\s+(?:of\s+)?)?)?(?:SKU\s+)?([A-Z\d]+[-_][A-Z\d._/-]+)(?:\s+(?:by|to)\s+(\d+)(?:\s+units?)?)?$/i)
    const amountOnly = text.match(/^(?:by\s+|to\s+)?(\d+)(?:\s+units?)?$/i)
    const operationOnly = text.match(/^(increase|decrease|set)(?: it| stock| the stock)?$/i)
    if (!full && !amountOnly && !operationOnly) fail('Provide only the requested SKU, stock operation or quantity.')
    const suppliedOperation = (full?.[1] || operationOnly?.[1])?.toLowerCase()
    const suppliedSku = full?.[2]?.toUpperCase()
    const suppliedQuantity = full?.[3] ?? amountOnly?.[1]
    if ((oldOperation && suppliedOperation && oldOperation !== suppliedOperation) ||
        (oldQuantity && suppliedQuantity && Number(oldQuantity) !== Number(suppliedQuantity)) ||
        (oldSku && suppliedSku && oldSku !== suppliedSku)) {
      fail('The answer changes a detail already specified. Submit a new objective for a different change.')
    }
    const resolved = workflow.clarification.resolved || {}
    for (const [key, value] of Object.entries({ operation: suppliedOperation, sku: suppliedSku, quantity: suppliedQuantity === undefined ? undefined : Number(suppliedQuantity) })) {
      if (value !== undefined && resolved[key] !== undefined && resolved[key] !== value) fail('This answer changes an earlier answer. Use an objective correction instead.')
    }
    const operation = oldOperation ?? resolved.operation ?? suppliedOperation
    const sku = oldSku ?? resolved.sku ?? suppliedSku
    const rawQuantity = oldQuantity ?? resolved.quantity ?? suppliedQuantity
    const quantity = rawQuantity === undefined ? undefined : Number(rawQuantity)
    if (quantity !== undefined && (!Number.isSafeInteger(quantity) || quantity < (operation === 'set' ? 0 : 1) || quantity > 1_000_000)) {
      fail('Provide the stock operation, exact SKU and a valid whole-unit quantity.')
    }
    const missingFields = [!sku && 'productReference', !operation && 'operation', quantity === undefined && 'quantity'].filter(Boolean)
    if (missingFields.length) return { schemaVersion: 1, status: 'needs_clarification', goals: [], source: 'clarification',
      clarification: { question: { productReference: 'Which product should be updated? Enter its SKU.', operation: 'Should stock be increased, decreased or set?', quantity: 'How many units?' }[missingFields[0]],
        missingFields, resolved: Object.fromEntries(Object.entries({ operation, sku, quantity }).filter(([, value]) => value !== undefined)) } }
    parsed = { schemaVersion: 1, status: 'understood', goals: [{ type: 'update_stock', parameters: { operation, sku, quantity } }] }
  } else if (kind === 'order') {
    const orderNumber = answer.trim().match(/^(?:(?:the )?order\s+)?((?:IFO|IF-ORD|ORD)-[A-Z\d_-]+)[.!]?$/i)?.[1]?.toUpperCase()
    if (!orderNumber) fail('Provide the order number shown in Orders.')
    const effective = /\bwhy\b/i.test(original) && !/\b(?:cancel|update|change|set)\b/i.test(original)
      ? `Open order ${orderNumber}` : original.replace(/\b(?:(?:my|the) (?:last|latest|most recent)|this|current|selected|the) order\b/i, `order ${orderNumber}`)
    parsed = parseLocalIntent(effective, context, workflow.referenceTime)
  } else if (kind === 'customer') {
    const code = customerCode.safeParse(answer)
    const { draftGoals, customerGoalIndex, choices, ordered } = workflow.clarification
    if (!code.success || (choices.length && !choices.some((choice) => choice.customerCode === code.data))) fail('Enter a customer code from the offered choices.')
    const goals = draftGoals.map((goal, index) => {
      if (index !== customerGoalIndex) return goal
      const { reference: _reference, customerName: _name, customerId: _id, ...parameters } = goal.parameters
      return { ...goal, parameters: { ...parameters, customerCode: code.data } }
    })
    parsed = { schemaVersion: 1, status: 'understood', ordered, goals }
  } else if (kind === 'product') {
    const sku = answer.trim().replace(/^SKU\s+/i, '').replace(/[.!]$/, '').toUpperCase()
    const { draftGoals, productGoalIndex, choices, ordered } = workflow.clarification
    if (!/^[A-Z0-9][A-Z0-9._/-]{0,79}$/.test(sku) || (choices.length && !choices.some((choice) => choice.sku === sku))) {
      fail('Enter a SKU from the offered choices.')
    }
    const goals = draftGoals.map((goal, index) => {
      if (index !== productGoalIndex) return goal
      const { productName: _name, productId: _id, reference: _reference, ...parameters } = goal.parameters
      return { ...goal, parameters: { ...parameters, sku } }
    })
    parsed = { schemaVersion: 1, status: 'understood', ordered, goals }
  } else if (kind === 'report_title') {
    const number = answer.trim().replace(/[.!]$/, '').toUpperCase()
    const { draftGoals, reportGoalIndex, choices, ordered } = workflow.clarification
    if (!/^IFR-[A-Z0-9]+-[A-F0-9]{6}$/.test(number) || (choices.length && !choices.some((choice) => choice.reportNumber === number))) {
      fail('Enter a report number from the offered choices.')
    }
    const goals = draftGoals.map((goal, index) => index === reportGoalIndex
      ? { ...goal, parameters: { reportNumber: number } } : goal)
    parsed = { schemaVersion: 1, status: 'understood', ordered, goals }
  } else if (kind === 'report') {
    const type = answer.trim().toLowerCase().replace(/\s+report[.!]?$/, '')
    if (!['sales', 'failed orders', 'inventory', 'low stock'].includes(type)) fail('Choose sales, failed orders, inventory, or low stock.')
    parsed = parseLocalIntent(original.replace(/\breport\b/i, `${type} report`), context, workflow.referenceTime)
  } else {
    fail('This clarification needs a new objective in Ask IntentFlow.')
  }
  if (parsed.status !== 'understood' || !parsed.goals.length) fail('The answer did not identify the missing information.')
  return { ...semanticValidateIntent(parsed, context, auth), source: 'clarification' }
}
