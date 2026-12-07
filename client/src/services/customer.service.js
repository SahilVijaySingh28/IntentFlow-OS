import { api } from './api.js'

export async function fetchCustomers(params, signal) {
  return (await api.get('/customers', { params, signal })).data.data
}

export async function fetchCustomer(id, signal) {
  return (await api.get('/customers/' + id, { signal })).data.data.customer
}

export async function fetchCustomerOrders({ id, filters }, signal) {
  return (await api.get('/customers/' + id + '/orders', { params: filters, signal })).data.data
}

export async function fetchCustomerActivity({ id, filters }, signal) {
  return (await api.get('/customers/' + id + '/activity', { params: filters, signal })).data.data
}

export async function compareCustomers(body, signal) {
  return (await api.post('/customers/compare', body, { signal })).data.data
}

export async function saveCustomer({ id, operation, input }) {
  if (!id) return (await api.post('/customers', input)).data.data.customer
  const path = '/customers/' + id + (operation === 'status' ? '/status' : '')
  return (await api.patch(path, input)).data.data.customer
}
