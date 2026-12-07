import {
  listCustomers, getCustomerById, getCustomerOrders, getCustomerActivity,
  compareCustomers, createCustomer, updateCustomer, updateCustomerStatus,
} from '../services/customer.service.js'

export async function getCustomers(request, response) {
  response.json({ success: true, data: await listCustomers(request.validatedQuery, request.auth) })
}

export async function getCustomer(request, response) {
  const customer = await getCustomerById(request.validatedParams.id, request.auth)
  response.json({ success: true, data: { customer } })
}

export async function getOrders(request, response) {
  response.json({ success: true, data: await getCustomerOrders(request.validatedParams.id, request.validatedQuery, request.auth) })
}

export async function getActivity(request, response) {
  response.json({ success: true, data: await getCustomerActivity(request.validatedParams.id, request.validatedQuery, request.auth) })
}

export async function postComparison(request, response) {
  const { customerIds, ...period } = request.body
  response.json({ success: true, data: await compareCustomers(customerIds, request.auth, period) })
}

export async function postCustomer(request, response) {
  const customer = await createCustomer(request.body, request.auth)
  response.status(201).json({ success: true, data: { customer } })
}

export async function patchCustomer(request, response) {
  const customer = await updateCustomer(request.validatedParams.id, request.body, request.auth)
  response.json({ success: true, data: { customer } })
}

export async function patchCustomerStatus(request, response) {
  const customer = await updateCustomerStatus(request.validatedParams.id, request.body, request.auth)
  response.json({ success: true, data: { customer } })
}
