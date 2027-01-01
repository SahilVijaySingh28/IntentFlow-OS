import { api } from './api.js'

export async function createOrder(input, signal) {
  const response = await api.post('/orders', input, { signal, timeout: 30000 })
  return response.data.data.order
}

export async function fetchOrders(params, signal) {
  const cleanParams = Object.fromEntries(
    Object.entries(params || {}).filter(([, value]) => value !== '' && value !== null && value !== undefined),
  )
  const response = await api.get('/orders', { params: cleanParams, signal })
  return response.data.data
}

export async function fetchOrder(orderId, signal) {
  const response = await api.get(`/orders/${orderId}`, { signal })
  return response.data.data.order
}

export async function updateOrderStatus(orderId, status, expectedVersion) {
  const response = await api.patch(`/orders/${orderId}/status`, { status, expectedVersion })
  return response.data.data.order
}

export async function cancelOrder(orderId, reason, expectedVersion) {
  const response = await api.post(`/orders/${orderId}/cancel`, { reason, expectedVersion })
  return response.data.data.order
}
