import { useWorkspaceList } from './useWorkspaceList.js'
import { fetchCustomer, fetchCustomers } from '../services/customer.service.js'

const defaults = { page: 1, sortBy: 'name', sortOrder: 'asc' }

export function useCustomers() {
  return useWorkspaceList('/customers', fetchCustomers, defaults, 'customerId', fetchCustomer)
}
