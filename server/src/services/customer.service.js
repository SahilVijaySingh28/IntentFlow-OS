import { randomUUID } from 'node:crypto'
import Customer from '../models/Customer.js'
import AppError from '../utils/AppError.js'
import { endExclusiveAfterBusinessDate, parseBusinessDate } from '../utils/dateRange.js'
import {
  canReadCustomerContacts, requireCustomerPermissions, customerRead, customerOrdersRead,
  customerActivityRead, customerCompare, customerCreate, customerUpdate, customerStatus,
} from '../policies/customer.policy.js'
import { customerId } from '../validators/customer.validators.js'
import { listOrders } from './order.service.js'
import { recordWorkflowAudit } from './audit.service.js'
import { customerMetrics } from './customerMetrics.js'
import { workflowOperationIdentity, operationRequestHash } from '../engine/operationIdentity.js'

const publicFields = 'customerCode name city state country status customerSince createdAt updatedAt __v'
const contactFields = 'email phone'
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const identity = (id) => customerId.safeParse(id).success
const missing = () => new AppError(404, 'CUSTOMER_NOT_FOUND', 'The requested customer does not exist.')
const conflict = () => new AppError(409, 'CUSTOMER_STATE_CONFLICT', 'This customer changed. Refresh the profile and review your request again.')
const profileFields = ['name', 'email', 'phone', 'city', 'state', 'country']
export const generateCustomerCode = () => 'IFC-' + randomUUID().replaceAll('-', '').toUpperCase()

function dto(customer, contacts = false) {
  return {
    id: String(customer._id), customerCode: customer.customerCode, name: customer.name,
    city: customer.city, state: customer.state, country: customer.country, status: customer.status,
    customerSince: customer.customerSince, createdAt: customer.createdAt, updatedAt: customer.updatedAt,
    expectedVersion: customer.__v ?? 0,
    ...(contacts ? { email: customer.email, phone: customer.phone || null } : {}),
  }
}

function checkedId(id) {
  if (!identity(id)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid customer identifier.')
  return id
}

export async function listCustomers(filters, auth) {
  requireCustomerPermissions(auth, customerRead)
  const { page, limit, search, city, state, status, customerSinceFrom, customerSinceTo, sortBy, sortOrder } = filters
  const filter = {}
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i')
    const fields = ['name', 'customerCode', 'city', 'state']
    if (auth.source !== 'intent' && canReadCustomerContacts(auth)) fields.push('email', 'phone')
    filter.$or = fields.map((field) => ({ [field]: pattern }))
  }
  if (city) filter.city = new RegExp('^' + escapeRegex(city) + '$', 'i')
  if (filters.cityIn) filter.city = { $in: filters.cityIn.split(',').map((value) => new RegExp('^' + escapeRegex(value) + '$', 'i')) }
  if (state) filter.state = new RegExp('^' + escapeRegex(state) + '$', 'i')
  if (status) filter.status = status
  if (customerSinceFrom || customerSinceTo) {
    filter.customerSince = {
      ...(customerSinceFrom ? { $gte: parseBusinessDate(customerSinceFrom).start } : {}),
      ...(customerSinceTo ? { $lt: endExclusiveAfterBusinessDate(parseBusinessDate(customerSinceTo).parts) } : {}),
    }
  }
  const [rows, summary] = await Promise.all([
    Customer.find(filter).select(publicFields).sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Customer.aggregate([{ $match: filter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ])
  const totalRecords = summary.reduce((sum, row) => sum + row.count, 0)
  const countFor = (status) => summary.find((row) => row._id === status)?.count ?? 0
  return {
    customers: rows.map((row) => dto(row)),
    pagination: { page, limit, totalRecords, totalPages: Math.ceil(totalRecords / limit) },
    summary: { totalMatchingCustomers: totalRecords, activeCustomers: countFor('active'), inactiveCustomers: countFor('inactive') },
  }
}

async function findCustomer(filter, auth, publicOnly) {
  requireCustomerPermissions(auth, customerRead)
  const contacts = !publicOnly && canReadCustomerContacts(auth)
  const record = await Customer.findOne(filter).select(contacts ? publicFields + ' ' + contactFields : publicFields).lean()
  if (!record) throw missing()
  return dto(record, contacts)
}

export function getCustomerById(id, auth, { publicOnly = false } = {}) {
  return findCustomer({ _id: checkedId(id) }, auth, publicOnly)
}

export function getCustomerByCode(code, auth, { publicOnly = false } = {}) {
  return findCustomer({ customerCode: code }, auth, publicOnly)
}

export async function findCustomersByName(name, auth) {
  requireCustomerPermissions(auth, customerRead)
  const records = await Customer.find({ name: new RegExp('^' + escapeRegex(name) + '$', 'i') })
    .select(publicFields).sort({ customerCode: 1 }).limit(6).lean()
  return records.map((record) => dto(record))
}

export async function getCustomerOrders(id, filters, auth, referenceTime) {
  requireCustomerPermissions(auth, customerOrdersRead)
  const customer = await getCustomerById(id, auth, { publicOnly: true })
  const permissions = auth.source === 'intent' ? auth.permissions.filter((entry) => entry !== 'customers:read_sensitive') : auth.permissions
  return { customer, ...await listOrders({ ...filters, customerId: id }, { ...auth, permissions }, referenceTime) }
}

export async function getCustomerActivity(id, filters, auth, referenceTime) {
  requireCustomerPermissions(auth, customerActivityRead)
  const customer = await getCustomerById(id, auth, { publicOnly: true })
  const { range, records } = await customerMetrics([customer], filters, referenceTime)
  return { range, ...records[0] }
}

export async function compareCustomers(ids, auth, filters = {}, referenceTime) {
  requireCustomerPermissions(auth, customerCompare)
  const normalizedIds = ids.map(checkedId).map((id) => id.toLowerCase())
  if (normalizedIds.length < 2 || normalizedIds.length > 5 || new Set(normalizedIds).size !== normalizedIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose two to five distinct customers.')
  }
  const found = new Map((await Customer.find({ _id: { $in: normalizedIds } }).select(publicFields).lean()).map((row) => [String(row._id), dto(row)]))
  if (found.size !== normalizedIds.length) throw missing()
  const { range, records } = await customerMetrics(normalizedIds.map((id) => found.get(id)), filters, referenceTime)
  const measures = ['totalOrders', 'deliveredOrders', 'failedOrders', 'realizedSalesPaise', 'averageRealizedOrderValuePaise']
  const leaders = Object.fromEntries(measures.map((key) => {
    const values = records.map((row) => row[key]).filter((value) => value !== null)
    const highest = Math.max(...values)
    return [key, records.filter((row) => row[key] === highest).map((row) => row.customer.id)]
  }))
  return { customerIds: normalizedIds, range, customers: records, leaders }
}

async function recordMutation(auth, actionId, customer, changedFields, previousStatus, verified) {
  if (auth.source === 'intent') return
  await recordWorkflowAudit({
    authContext: auth, workflowId: auth.workflowId, executionId: auth.executionId, stepId: auth.stepId,
    actionId, eventType: 'action_completed', source: auth.source === 'intent' ? 'intent' : 'manual',
    status: 'completed', attempt: 1, inputSummary: { customerId: String(customer._id), changedFields, previousStatus },
    outputSummary: { customerId: String(customer._id), updatedStatus: customer.status, recordVersion: customer.__v ?? 0 },
    permissionDecision: { allowed: true }, verificationResult: { verified },
  })
}

function handleWriteError(error) {
  if (error?.code === 11000) throw new AppError(409, 'CUSTOMER_DUPLICATE', 'A customer already uses this email or customer code.')
  if (error?.name === 'ValidationError') throw new AppError(400, 'VALIDATION_ERROR', 'The customer profile contains invalid fields.')
  throw error
}

export async function createCustomer(input, auth, code = generateCustomerCode()) {
  requireCustomerPermissions(auth, customerCreate)
  const operationId = workflowOperationIdentity(auth, 'customers.create', code)
  const requestHash = operationId && operationRequestHash({ input, code })
  if (operationId) {
    const existing = await Customer.findOne({ 'workflowCreation.operationId': operationId })
    if (existing) return replayCreation(existing, requestHash, auth)
  }
  let record
  try {
    record = await Customer.create({
      ...Object.fromEntries(profileFields.filter((key) => key in input).map((key) => [key, input[key]])),
      customerCode: code,
      customerSince: new Date(), status: 'active',
      ...(operationId ? { workflowCreation: { operationId, requestHash, actionId: 'customers.create', committedAt: new Date() } } : {}),
    })
  } catch (error) {
    if (error?.code === 11000 && operationId) {
      const existing = await Customer.findOne({ 'workflowCreation.operationId': operationId })
      if (existing) return replayCreation(existing, requestHash, auth)
    }
    handleWriteError(error)
  }
  await recordMutation(auth, 'customers.create', record, profileFields.filter((key) => key in input), undefined, true)
  return dto(record, auth.source !== 'intent' && canReadCustomerContacts(auth))
}

function replayCreation(record, requestHash, auth) {
  if (record.workflowCreation?.requestHash !== requestHash) throw new AppError(409, 'OPERATION_IDENTITY_CONFLICT', 'The workflow operation parameters changed after execution.')
  return dto(record, auth.source !== 'intent' && canReadCustomerContacts(auth))
}

async function versionedCustomer(id, input) {
  const record = await Customer.findById(checkedId(id))
  if (!record) throw missing()
  if ((record.__v ?? 0) !== input.expectedVersion) throw conflict()
  return record
}

async function changeCustomer(id, input, auth, actionId, patchFor) {
  const operationId = workflowOperationIdentity(auth, actionId, id)
  const requestHash = operationId && operationRequestHash(input)
  if (operationId) {
    const existing = await Customer.findById(checkedId(id))
    if (existing?.lastWorkflowReceipt?.operationId === operationId) return replayCustomerChange(existing, requestHash, auth)
  }
  const record = await versionedCustomer(id, input)
  const previousStatus = record.status
  const patch = patchFor(record)
  for (const [key, value] of Object.entries(patch)) record.set(key, value)
  let updated
  try {
    await record.validate()
    const version = input.expectedVersion === 0 ? { $in: [null, 0] } : input.expectedVersion
    updated = await Customer.findOneAndUpdate(
      { _id: record._id, __v: version },
      { $set: { ...patch, __v: input.expectedVersion + 1,
        ...(operationId ? { lastWorkflowReceipt: { operationId, requestHash, actionId,
          recordVersion: input.expectedVersion + 1, committedAt: new Date() } } : {}) } },
      { returnDocument: 'after', runValidators: true },
    )
  } catch (error) { handleWriteError(error) }
  if (!updated) {
    if (operationId) {
      const committed = await Customer.findById(id)
      if (committed?.lastWorkflowReceipt?.operationId === operationId) return replayCustomerChange(committed, requestHash, auth)
    }
    throw conflict()
  }
  await recordMutation(auth, actionId, updated, Object.keys(patch), previousStatus, true)
  return dto(updated, auth.source !== 'intent' && canReadCustomerContacts(auth))
}

function replayCustomerChange(record, requestHash, auth) {
  const receipt = record.lastWorkflowReceipt
  if (receipt.requestHash !== requestHash) throw new AppError(409, 'OPERATION_IDENTITY_CONFLICT', 'The workflow operation parameters changed after execution.')
  if (record.__v !== receipt.recordVersion) throw new AppError(409, 'OPERATION_OUTCOME_CHANGED', 'The committed customer changed after this workflow operation.')
  return dto(record, auth.source !== 'intent' && canReadCustomerContacts(auth))
}

export function updateCustomer(id, input, auth) {
  requireCustomerPermissions(auth, customerUpdate)
  return changeCustomer(id, input, auth, 'customers.update', () =>
    Object.fromEntries(profileFields.filter((key) => key in input).map((key) => [key, input[key]])))
}

export function updateCustomerStatus(id, input, auth) {
  requireCustomerPermissions(auth, customerStatus)
  return changeCustomer(id, input, auth, 'customers.updateStatus', (record) => {
    if (record.status === input.status) throw new AppError(409, 'CUSTOMER_STATUS_UNCHANGED', 'The customer already has this status.')
    return { status: input.status }
  })
}

export async function previewCustomerMutation(actionId, input, auth) {
  const changedFields = profileFields.filter((key) => key in input)
  if (actionId === 'customers.create') {
    requireCustomerPermissions(auth, customerCreate)
    return { resource: { type: 'customer', customerCode: input.customerCode }, before: {}, proposed: { changedFields, status: 'active' }, risk: 'sensitive_write' }
  }
  const isStatus = actionId === 'customers.updateStatus'
  requireCustomerPermissions(auth, isStatus ? customerStatus : customerUpdate)
  const record = await versionedCustomer(input.customerId, input)
  if (isStatus && record.status === input.status) throw new AppError(409, 'CUSTOMER_STATUS_UNCHANGED', 'The customer already has this status.')
  const fields = isStatus ? ['status'] : changedFields.filter((field) => field !== 'email' && field !== 'phone')
  return {
    resource: { type: 'customer', id: String(record._id), version: record.__v ?? 0 },
    before: Object.fromEntries(fields.map((field) => [field, record[field]])),
    proposed: { changedFields: isStatus ? ['status'] : changedFields, ...Object.fromEntries(fields.map((field) => [field, input[field]])) },
    risk: 'sensitive_write',
  }
}
