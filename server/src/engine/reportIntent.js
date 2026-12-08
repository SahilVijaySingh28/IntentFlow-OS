import { getReportByNumber, findReportsByTitle } from '../services/report.service.js'

export async function resolveNumberedReports(intent, auth) {
  if (intent.status !== 'understood' || intent.permissionIssues?.length) return intent
  for (const [index, goal] of intent.goals.entries()) {
    if (goal.type !== 'open_report') continue
    if (goal.parameters.reportTitle) {
      const { reportTitle, ...parameters } = goal.parameters
      const matches = await findReportsByTitle(reportTitle, auth)
      if (matches.length === 1) {
        goal.parameters = { ...parameters, reportId: matches[0].id }
        continue
      }
      return { ...intent, status: 'needs_clarification', goals: [], clarification: {
        question: matches.length ? 'Several reports match that title. Choose a report number.' : 'No accessible report matched that title. Enter its report number.',
        missingFields: ['reportReference'], choices: matches.map(({ reportNumber, title, reportType, format, generatedAt }) =>
          ({ reportNumber, title, reportType, format, generatedAt })),
        reportGoalIndex: index, draftGoals: intent.goals, ordered: intent.ordered,
      } }
    }
    if (!goal.parameters.reportNumber) continue
    const { reportNumber } = goal.parameters
    const report = await getReportByNumber(reportNumber, auth)
    goal.parameters = { reportId: report.id }
  }
  return intent
}
