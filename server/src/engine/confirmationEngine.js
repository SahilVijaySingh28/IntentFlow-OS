import crypto from 'node:crypto'
import { evaluateCondition } from './conditions.js'
import AppError from '../utils/AppError.js'
import { stableSerialize } from './factStore.js'
import { getProductById } from '../services/product.service.js'
import { getOrderById } from '../services/order.service.js'
import { canTransition } from '../utils/orderTransitions.js'
import { previewCustomerMutation } from '../services/customer.service.js'

const stale = () => new AppError(409, 'CONFIRMATION_STATE_CHANGED', 'The target changed. Refresh the confirmation for a current preview.')

export async function previewMutation(actionId, parameters, auth) {
  if (actionId.startsWith('customers.')) {
    try {
      return await previewCustomerMutation(actionId, parameters, auth)
    } catch (error) {
      if (error.code === 'CUSTOMER_STATE_CONFLICT') throw stale()
      throw error
    }
  }
  if (actionId === 'inventory.updateStock') {
    const product = await getProductById(parameters.productId, auth)
    if (product.expectedVersion !== parameters.expectedVersion) throw stale()
    const { operation, quantity } = parameters
    const proposedStock = operation === 'set' ? quantity : product.stock + (operation === 'increase' ? quantity : -quantity)
    if (product.status === 'discontinued' || proposedStock < 0 || proposedStock > 1_000_000) {
      throw new AppError(400, 'STOCK_UPDATE_NOT_ALLOWED', 'This stock change is outside the supported product or stock limits.')
    }
    return {
      productId: product.id, productName: product.name, sku: product.sku, currentStock: product.stock,
      operation, quantity, proposedStock, recordVersion: product.expectedVersion,
    }
  }
  const order = await getOrderById(parameters.orderId, auth)
  if (order.expectedVersion !== parameters.expectedVersion) throw stale()
  const cancelling = actionId === 'orders.cancel'
  const proposedStatus = cancelling ? 'cancelled' : parameters.status
  const eligible = cancelling
    ? ['pending', 'confirmed', 'processing'].includes(order.status) && order.paymentStatus !== 'paid'
    : canTransition(order.status, proposedStatus) && (proposedStatus !== 'delivered' || order.paymentStatus === 'paid')
  if (!eligible) throw new AppError(400, 'ORDER_CHANGE_NOT_ALLOWED', 'The requested order change is unavailable for this status and payment state.')
  return {
    orderId: order.id, orderNumber: order.orderNumber, currentStatus: order.status, proposedStatus,
    paymentStatus: order.paymentStatus, recordVersion: order.expectedVersion,
    ...(cancelling ? { reason: parameters.reason, consequences: order.stockDeducted ? 'Cancels the order and restores stock. No refund is issued.' : 'Cancels the order. No refund is issued.' } : {}),
  }
}

function confirmationHash(workflow, confirmation) {
  return crypto.createHash('sha256').update(stableSerialize({
    workflowId: String(workflow._id), owner: String(workflow.userId), planVersion: workflow.planVersion,
    plan: workflow.plan.map(({ stepId, actionId, parameters, dependsOn, condition }) => ({ stepId, actionId, parameters, dependsOn: [...dependsOn], ...(condition ? { condition } : {}) })),
    id: confirmation.id, expiresAt: confirmation.expiresAt, preview: confirmation.preview,
  })).digest('hex')
}

export function createConfirmation(workflow, step, parameters, preview) {
  const confirmation = {
    id: crypto.randomUUID(), status: 'pending', planVersion: workflow.planVersion, approvingUserId: String(workflow.userId),
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    preview: [{ stepId: step.stepId, actionId: step.actionId, actionName: step.description, parameters, preview,
      ...(step.condition ? { condition: step.resultSummary.condition } : {}) }],
  }
  return { ...confirmation, canonicalHash: confirmationHash(workflow, confirmation) }
}

export async function checkConfirmation(workflow, auth, { checkTarget = true, step, parameters } = {}) {
  const confirmation = workflow.confirmation
  if (!confirmation || confirmation.approvingUserId !== String(auth.userId) || confirmation.planVersion !== workflow.planVersion ||
      confirmation.canonicalHash !== confirmationHash(workflow, confirmation)) {
    throw new AppError(409, 'CONFIRMATION_INVALID', 'This confirmation does not match the current plan.')
  }
  if (Date.now() >= Date.parse(confirmation.expiresAt)) throw new AppError(409, 'CONFIRMATION_EXPIRED', 'The confirmation has expired. Refresh the confirmation.')
  const entry = confirmation.preview[0]
  if (step && (entry.stepId !== step.stepId || entry.actionId !== step.actionId ||
      stableSerialize(entry.parameters) !== stableSerialize(parameters))) throw stale()
  if (checkTarget) {
    const current = await previewMutation(entry.actionId, entry.parameters, auth)
    const target = workflow.plan.find((item) => item.stepId === entry.stepId)
    if (target?.condition && !evaluateCondition(target.condition.predicate, {
      stock: current.currentStock, expectedVersion: current.recordVersion, id: current.productId,
    }).met) throw stale()
    if (stableSerialize(current) !== stableSerialize(entry.preview)) throw stale()
  }
  return confirmation
}
