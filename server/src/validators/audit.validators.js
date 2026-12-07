import { z } from 'zod'
import { AUDIT_EVENT_TYPES, AUDIT_SOURCES, AUDIT_STATUSES } from '../constants/workflowStatuses.js'

const objectId = z.string().regex(/^[a-f\d]{24}$/i)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const auditQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  workflowId: objectId.optional(),
  userId: objectId.optional(),
  actionId: z.string().regex(/^[a-z][a-zA-Z0-9.]{0,60}$/).optional(),
  eventType: z.enum(AUDIT_EVENT_TYPES).optional(),
  status: z.enum(AUDIT_STATUSES).optional(),
  source: z.enum(AUDIT_SOURCES).optional(),
  startDate: date.optional(), endDate: date.optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
})
