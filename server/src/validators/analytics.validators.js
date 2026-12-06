import { z } from 'zod'
import { isAvailableBusinessDate } from '../utils/dateRange.js'

export const analyticsQuerySchema = z.object({
  range: z.enum(['today', 'yesterday', 'last_7_days', 'last_30_days', 'last_90_days', 'this_month', 'last_month', 'all_time', 'custom']).default('last_30_days'),
  startDate: z.preprocess((value) => value === '' ? undefined : value, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  endDate: z.preprocess((value) => value === '' ? undefined : value, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  asOf: z.string().refine(isAvailableBusinessDate).optional(),
}).superRefine((value, context) => {
  if (value.range === 'custom' && (!value.startDate || !value.endDate)) {
    context.addIssue({ code: 'custom', message: 'Custom ranges require startDate and endDate' })
  }
  if (value.range !== 'custom' && (value.startDate || value.endDate)) {
    context.addIssue({ code: 'custom', message: 'startDate and endDate are only allowed for custom ranges' })
  }
})
