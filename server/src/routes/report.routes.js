import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions, requireAnyPermission } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { z } from 'zod'
import { reportGenerateSchema, reportListQuerySchema, reportIdSchema } from '../validators/report.validators.js'
import { generateReport, listReports, getReport, exportReportCsv } from '../controllers/report.controller.js'

const router = Router()

router.post('/generate', authenticate, requirePermissions('reports:generate'), validateRequest(reportGenerateSchema), generateReport)
router.get('/', authenticate, requireAnyPermission('reports:read_own', 'reports:read_all'), validateRequest(reportListQuerySchema, 'query'), listReports)
router.get('/:id/csv', authenticate, validateRequest(reportIdSchema, 'params'),
  validateRequest(z.strictObject({ table: z.string().regex(/^[a-zA-Z]{1,40}$/).optional() }), 'query'), exportReportCsv)
router.get('/:id', authenticate, requireAnyPermission('reports:read_own', 'reports:read_all'), getReport)

export default router
