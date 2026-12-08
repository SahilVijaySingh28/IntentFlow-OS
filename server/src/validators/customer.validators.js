import { z } from 'zod'
import { CUSTOMER_STATUSES } from '../constants/businessStatuses.js'
import { buildDateRange, parseBusinessDate, isAvailableBusinessDate } from '../utils/dateRange.js'
import { orderListQuerySchema } from './order.validators.js'

export const customerId = z.string().regex(/^[a-fA-F0-9]{24}$/).toLowerCase()
export const customerCode = z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9-]+$/).toUpperCase()
export const customerName = z.string().trim().min(1).max(120)
const location = z.string().trim().min(1).max(80)
const status = z.enum(CUSTOMER_STATUSES)
const date = z.string().refine((value) => {
  try { parseBusinessDate(value); return true } catch { return false }
}, 'Invalid calendar date')
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const fields = {
  name: customerName,
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.union([z.string().trim().regex(/^\+?[0-9\s-]{8,30}$/).refine((value) => value.replace(/\D/g, '').length >= 8), z.null()]).optional(),
  city: location,
  state: location,
  country: location.default('India'),
}

export const customerCreateSchema = z.strictObject(fields)
export const customerUpdateSchema = z.strictObject({
  ...z.object({ ...fields, country: location }).partial().shape,
  expectedVersion: version,
}).refine(({ expectedVersion: _expectedVersion, ...patch }) => Object.keys(patch).length > 0, 'Include a profile field to update')
export const customerStatusSchema = z.strictObject({
  status, reason: z.string().trim().min(3).max(500), expectedVersion: version,
})
export const customerIdParams = z.strictObject({ id: customerId })
export const customerListSchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(120).optional(),
  city: location.optional(),
  cityIn: z.string().max(120).refine((value) => { const cities = value.split(','); return cities.length >= 2 && cities.length <= 5 && cities.every((city) => /^[\p{L} .-]{1,40}$/u.test(city)) }).optional(),
  state: location.optional(),
  status: status.optional(),
  customerSinceFrom: date.optional(),
  customerSinceTo: date.optional(),
  sortBy: z.enum(['name', 'customerCode', 'customerSince', 'createdAt']).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
}).refine((value) => !value.customerSinceFrom || !value.customerSinceTo || value.customerSinceFrom <= value.customerSinceTo, 'Customer since dates are reversed')

export const customerPeriodFields = {
  range: z.enum(['today', 'yesterday', 'last_7_days', 'last_30_days', 'last_90_days', 'this_month', 'last_month', 'all_time', 'custom']).optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  asOf: z.string().refine(isAvailableBusinessDate).optional(),
}
export function validCustomerPeriod(filters) {
  if ((filters.startDate || filters.endDate) && filters.range !== 'custom') return false
  try { buildDateRange(filters); return true } catch { return false }
}
export const customerActivitySchema = z.strictObject(customerPeriodFields).refine(validCustomerPeriod, 'Invalid customer activity period')
const orders = orderListQuerySchema.shape
export const customerOrdersSchema = z.strictObject({
  page: orders.page, limit: orders.limit, status: orders.status, paymentStatus: orders.paymentStatus,
  sortBy: orders.sortBy, sortOrder: orders.sortOrder, ...customerPeriodFields,
}).refine(validCustomerPeriod, 'Invalid customer order period')
export const customerIdsSchema = z.array(customerId).min(2).max(5).refine((ids) => new Set(ids).size === ids.length, 'Choose distinct customers')
export const customerCompareSchema = z.strictObject({ customerIds: customerIdsSchema, ...customerPeriodFields }).refine(validCustomerPeriod, 'Invalid comparison period')
