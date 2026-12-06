import mongoose from 'mongoose'
import { z } from 'zod'

const objectId = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid MongoDB identifier')

export const intentInterpretSchema = z.object({
  objective: z.string().trim().min(1).max(1000),
  context: z.object({
    currentPage: z.enum(['/dashboard','/orders','/inventory','/reports','/workflows','/action-history','/profile']).optional().default('/dashboard'),
    selectedProductIds: z.array(objectId).max(5).default([]),
    selectedOrderIds: z.array(objectId).max(5).default([]),
    activeFilters: z.record(z.string(), z.union([z.string().max(120), z.number().finite(), z.boolean()])).refine((value) => Object.keys(value).length <= 20).default({}),
    activeProductId: objectId.nullable().optional().default(null),
    activeOrderId: objectId.nullable().optional().default(null),
  }).strict().optional().default({}),
}).strict()
