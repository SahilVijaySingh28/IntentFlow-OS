import AppError from '../utils/AppError.js'
import { getDashboardOverview } from '../services/dashboard.service.js'

export async function getDashboardOverviewController(request, response, next) {
  try {
    const data = await getDashboardOverview(request.validatedQuery || request.query, request.auth)
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success: true, data })
  } catch (error) {
    if (error?.name === 'MongoServerSelectionError' || error?.name === 'MongoNetworkError' || error?.code === 'ECONNREFUSED') {
      next(new AppError(503, 'DATABASE_UNAVAILABLE', 'Database availability is required for analytics.'))
      return
    }
    if (error instanceof RangeError) {
      next(new AppError(400, 'VALIDATION_ERROR', error.message))
      return
    }
    next(error)
  }
}

export { getDashboardOverviewController as getDashboardOverview }
