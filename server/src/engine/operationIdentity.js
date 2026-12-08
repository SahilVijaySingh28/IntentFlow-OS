import crypto from 'node:crypto'
import { stableSerialize } from './factStore.js'

export function stockOperationIdentity(auth, productId) {
  if (auth?.source !== 'intent' || !auth.workflowId || !auth.stepId || !auth.userId) return null
  return crypto.createHash('sha256').update(stableSerialize({ workflowId: String(auth.workflowId), stepId: auth.stepId,
    userId: String(auth.userId), actionId: 'inventory.updateStock', productId: String(productId) })).digest('hex')
}

export function stockRequestHash(input) {
  return crypto.createHash('sha256').update(stableSerialize({ operation: input.operation, quantity: input.quantity,
    expectedVersion: input.expectedVersion, reason: input.reason })).digest('hex')
}

export function workflowOperationIdentity(auth, actionId, targetId) {
  if (auth?.source !== 'intent' || !auth.workflowId || !auth.stepId || !auth.userId) return null
  return crypto.createHash('sha256').update(stableSerialize({ workflowId: String(auth.workflowId), stepId: auth.stepId,
    userId: String(auth.userId), actionId, targetId: String(targetId) })).digest('hex')
}

export function operationRequestHash(input) {
  return crypto.createHash('sha256').update(stableSerialize(input)).digest('hex')
}
