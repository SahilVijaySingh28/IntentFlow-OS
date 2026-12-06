export const ORDER_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['confirmed']),
  confirmed: Object.freeze(['processing']),
  processing: Object.freeze(['shipped']),
  shipped: Object.freeze(['delivered']),
  delivered: Object.freeze([]),
  cancelled: Object.freeze([]),
  failed: Object.freeze([]),
})

export function getAvailableTransitions(status) {
  return [...(ORDER_TRANSITIONS[status] || [])]
}

export function canTransition(status, nextStatus) {
  return getAvailableTransitions(status).includes(nextStatus)
}
