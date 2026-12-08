import AppError from '../utils/AppError.js'
import { stableSerialize } from '../engine/factStore.js'
import { advancedReportTypes } from '../validators/investigation.validators.js'
import { getInvestigationSnapshot, runInvestigation } from './investigation.service.js'

export async function buildAdvancedReport(type, filters, auth, referenceTime) {
  const { investigation, snapshotRef } = filters
  const source = snapshotRef ? await getInvestigationSnapshot(snapshotRef, auth) :
    await runInvestigation(investigation, auth, referenceTime)
  if (source.query.investigationType !== advancedReportTypes[type] ||
      (snapshotRef && investigation && stableSerialize(investigation) !== stableSerialize(source.query))) {
    throw new AppError(400, 'INVESTIGATION_SCOPE_MISMATCH', 'The verified result does not match the requested report scope.')
  }
  return {
    range: source.scope, investigation: source.query, definitionVersion: source.definitionVersion,
    analyticalSnapshotAt: source.generatedAt, provenance: {
      mode: snapshotRef ? 'verified_workflow_result' : 'fresh_analysis',
      ...(snapshotRef ? { sourceReference: snapshotRef } : {}),
    },
    metrics: source.summary, tables: source.tables, limitations: source.limitations, syntheticData: true,
  }
}
