import { listActionHistory } from '../services/audit.service.js'

export async function getAuditHistory(request, response, next) {
  try {
    const data = await listActionHistory(request.validatedQuery, request.auth)
    response.set('Cache-Control', 'no-store').json({ success: true, data })
  } catch (error) { next(error) }
}
