import { z } from 'zod'
import { ROLES } from '../constants/roles.js'
import { registerSchema } from './auth.validators.js'

const role = z.enum(ROLES)
const expectedVersion = z.number().int().nonnegative()
const fields = registerSchema.omit({ password: true }).extend({ role })

export const userQuery = z
  .object({
    search: z.string().trim().max(120).optional(),
    role: role.optional(),
    status: z.enum(['active', 'inactive', 'pending']).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict()

export const createAccount = z.discriminatedUnion('method', [
  fields.extend({ method: z.literal('invite') }),
  fields.extend({ method: z.literal('password'), password: registerSchema.shape.password }),
])
export const accountParams = z
  .object({
    id: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .toLowerCase(),
  })
  .strict()

export const changeAccess = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('update'), expectedVersion, role, isActive: z.boolean() }).strict(),
  z.object({ operation: z.literal('reissue'), expectedVersion, role }).strict(),
  z.object({ operation: z.literal('revoke'), expectedVersion }).strict(),
])

export const acceptInvitation = registerSchema.omit({ name: true }).extend({
  token: z.string().regex(/^[a-f\d]{64}$/),
})
