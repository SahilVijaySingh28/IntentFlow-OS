import * as reportService from '../services/report.service.js'
import { requireReportDownload } from '../policies/report.policy.js'
import { analyticsCsv } from '../utils/analyticsCsv.js'

export async function generateReport(request, response, next) {
  try {
    const report = await reportService.generateReport(request.body, request.auth)
    response.status(201).json({ success: true, data: { report } })
  } catch (error) { next(error) }
}

export async function listReports(request, response, next) {
  try {
    const data = await reportService.listReports(request.validatedQuery, request.auth)
    response.status(200).json({ success: true, data })
  } catch (error) { next(error) }
}

export async function getReport(request, response, next) {
  try {
    const report = await reportService.getReportById(request.params.id, request.auth)
    response.status(200).json({ success: true, data: { report } })
  } catch (error) { next(error) }
}

export async function exportReportCsv(request, response) {
  requireReportDownload(request.auth)
  const report = await reportService.getReportById(request.validatedParams.id, request.auth)
  const csv = analyticsCsv(report, request.validatedQuery.table)
  response.attachment(report.reportNumber + '.csv')
  response.type('text/csv').send(csv)
}
