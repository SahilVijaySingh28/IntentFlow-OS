import { listOrders, getOrderById, updateOrderStatus, cancelOrder } from '../services/order.service.js'

export async function getOrders(request, response, next) {
  try {
    const data = await listOrders(request.validatedQuery, request.auth)
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success: true, data })
  } catch (error) { next(error) }
}

export async function getOrder(request, response, next) {
  try {
    const data = await getOrderById(request.params.id, request.auth)
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success: true, data: { order: data } })
  } catch (error) { next(error) }
}

export async function patchOrderStatus(request, response, next) {
  try {
    const data = await updateOrderStatus(request.params.id, request.body, request.auth)
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success: true, data: { order: data } })
  } catch (error) { next(error) }
}

export async function postOrderCancellation(request, response, next) {
  try {
    const data = await cancelOrder(request.params.id, request.body, request.auth)
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success: true, data: { order: data } })
  } catch (error) { next(error) }
}
