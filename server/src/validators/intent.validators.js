import { z } from 'zod'
import { contextSnapshotSchema } from '../engine/contextResolver.js'

export const intentInterpretSchema = z.object({
  objective: z.string().trim().min(1).max(1000),
  context: contextSnapshotSchema.default({}),
}).strict()
