import mongoose from 'mongoose'
import { z } from 'zod'
import { WORKFLOW_STATUSES } from '../constants/workflowStatuses.js'
import { browserFailureMessages } from '../engine/browserCommands.js'
import { contextSnapshotSchema } from '../engine/contextResolver.js'
import { snapshotReferenceSchema } from './investigation.validators.js'

const objectId=z.string().refine((value)=>mongoose.Types.ObjectId.isValid(value),'Invalid MongoDB identifier')

export const workflowPlanSchema=z.object({
  objective:z.string().trim().min(1).max(1000),
  context:contextSnapshotSchema.default({}),
  idempotencyKey:z.string().trim().min(1).max(160).optional(),
}).strict()

export const workflowConfirmSchema=z.object({confirmationId:z.string().uuid(),planVersion:z.number().int().min(1),decision:z.enum(['approve','reject'])}).strict()
export const workflowExecuteSchema = z.strictObject({ planVersion: z.number().int().min(1).optional() }).default({})
export const browserStepPath = z.strictObject({ id: objectId, stepId: z.string().regex(/^step-[1-9][0-9]?$/) })
const browserCommandIdentity = { commandId: z.uuid(), planVersion: z.number().int().positive() }
export const browserClaimSchema = z.strictObject({ ...browserCommandIdentity, claimId: z.uuid() })
export const browserAcknowledgmentSchema = z.discriminatedUnion('status', [
  z.strictObject({
    ...browserCommandIdentity, claimId: z.uuid().optional(), status: z.literal('completed'),
    observedState: z.strictObject({
      route: z.enum(['/dashboard', '/orders', '/inventory', '/customers', '/reports', '/workflows', '/profile', '/analytics']),
      dataLoaded: z.literal(true),
      filters: z.record(z.string().max(40), z.string().max(120)).refine((value) => Object.keys(value).length <= 20).optional(),
      resourceId: objectId.optional(), recordVersion: z.number().int().nonnegative().optional(),
      stock: z.number().int().nonnegative().optional(), status: z.string().max(40).optional(),
      productIds: z.array(objectId).min(2).max(5).optional(),
      customerIds: z.array(objectId).min(2).max(5).optional(),
      investigationReference: snapshotReferenceSchema.optional(),
      section: z.string().max(40).optional(), downloadInitiated: z.literal(true).optional(),
    }),
  }),
  z.strictObject({
    ...browserCommandIdentity, claimId: z.uuid().optional(), status: z.literal('failed'),
    errorCode: z.enum(Object.keys(browserFailureMessages)),
  }),
])
export const workflowListQuerySchema=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),status:z.enum(WORKFLOW_STATUSES).optional()}).strict()

export const workflowStartSchema = workflowPlanSchema.safeExtend({
  idempotencyKey: z.string().trim().min(1).max(160),
  preview: z.boolean().optional(),
})
export const workflowClarifySchema = z.strictObject({
  clarificationId: z.uuid(),
  planVersion: z.number().int().positive(),
  answer: z.string().trim().min(1).max(240),
})
export const workflowResumeSchema = z.strictObject({
  planVersion: z.number().int().positive(),
  refreshConfirmation: z.boolean().optional(),
})
