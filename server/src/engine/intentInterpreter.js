import { parseLocalIntent } from './localIntentParser.js'
import { interpretWithGemini } from './geminiInterpreter.js'
import { validateContextSnapshot } from './contextResolver.js'
import { semanticValidateIntent } from './intentValidator.js'
import { isRestrictedObjective } from './objectivePolicy.js'
import { containsCustomerContact, customerWriteObjective, resolveNamedCustomers } from './customerIntent.js'
import { resolveNamedProducts } from './productIntent.js'
import { resolveNumberedReports } from './reportIntent.js'

function providerErrorCode(error) {
  if (error?.code === 'GEMINI_UNAVAILABLE') return 'GEMINI_UNAVAILABLE'
  if (error?.code === 'INVALID_PROVIDER_RESPONSE' || error?.name === 'ZodError') return 'INVALID_PROVIDER_RESPONSE'
  if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return 'GEMINI_TIMEOUT'
  if (error?.status === 429 || error?.statusCode === 429) return 'GEMINI_RATE_LIMITED'
  return 'GEMINI_PROVIDER_FAILURE'
}

export async function interpretIntent(objective, context, authContext, config, referenceTime = new Date()) {
  const started = process.hrtime.bigint()
  const snapshot = validateContextSnapshot(context)
  const normalizedObjective = String(objective || '').trim().slice(0, 1000)

  let local
  try {
    local = parseLocalIntent(normalizedObjective, snapshot, referenceTime)
  } catch {
    local = { schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Please rephrase the objective with supported application terms.', missingFields:['objective'] } }
  }

  if (local.status === 'understood') {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6
    const validated = await resolveNumberedReports(await resolveNamedProducts(await resolveNamedCustomers(semanticValidateIntent(local, snapshot, authContext), authContext), authContext), authContext)
    return { ...validated, source:'local', durationMs:Math.max(1, Math.round(durationMs)), warning:validated.permissionIssues.length ? 'Some goals require permissions you do not currently have.' : undefined }
  }
  if (local.status === 'needs_clarification' && !local.clarification.missingFields.includes('objective')) {
    return { ...local, source: 'local', durationMs: Math.max(1, Math.round(Number(process.hrtime.bigint() - started) / 1e6)) }
  }

  const restricted = isRestrictedObjective(normalizedObjective)
    || (local.status === 'unsupported' && /\b(?:if|unless)\s|\b(?:whenever|monitor|except|excluding|without|not)\b/i.test(normalizedObjective))
  const privateCustomerObjective = containsCustomerContact(normalizedObjective) || customerWriteObjective(normalizedObjective) ||
    (/\bcustomers?\b/i.test(normalizedObjective) && !/\b(?:this|selected|these|current) customers?\b/i.test(normalizedObjective))
  if (!restricted && !privateCustomerObjective && config.geminiEnabled && config.geminiApiKey) {
    try {
      let gemini = await interpretWithGemini({ objective:normalizedObjective, context:snapshot, authContext, config })
      if (gemini.message === null) delete gemini.message
      if (gemini.goals) {
        gemini.goals = gemini.goals.map((goal) => {
          const next = { ...goal }
          if (next.outputPreference === null) delete next.outputPreference
          if (next.parameters && typeof next.parameters === 'object') {
            for (const [key,value] of Object.entries(next.parameters)) if (value === null) delete next.parameters[key]
          }
          return next
        })
      }
      const validated = await resolveNumberedReports(await resolveNamedProducts(await resolveNamedCustomers(semanticValidateIntent(gemini, snapshot, authContext), authContext), authContext), authContext)
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6
      return { ...validated, source:'gemini', durationMs:Math.max(1, Math.round(durationMs)), warning:validated.permissionIssues.length ? 'Some goals require permissions you do not currently have.' : undefined }
    } catch (error) {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6
      if (local.status === 'needs_clarification') {
        return { ...local, source:'unavailable', durationMs:Math.max(1, Math.round(durationMs)), warning:`Gemini fallback failed: ${providerErrorCode(error)}. Local interpretation remains limited.` }
      }
      const warning = providerErrorCode(error)
      const message = warning === 'INVALID_PROVIDER_RESPONSE'
        ? 'The interpreter returned parameters outside the supported actions. Try specifying the record, filter, or date range.'
        : 'The fallback interpreter could not complete this request. Try a more specific objective.'
      return { schemaVersion:1, status:'unsupported', goals:[], message, source:'unavailable', durationMs:Math.max(1, Math.round(durationMs)), warning }
    }
  }

  const durationMs = Number(process.hrtime.bigint() - started) / 1e6
  if (restricted) {
    return { schemaVersion:1, status:'unsupported', goals:[], message:'This instruction is outside supported application capabilities.', source:'local', durationMs:Math.max(1, Math.round(durationMs)), requiresConfirmation:false, permissionIssues:[] }
  }
  if (local.status === 'needs_clarification') {
    return { ...local, source:config.geminiEnabled ? 'unavailable' : 'local', durationMs:Math.max(1, Math.round(durationMs)), warning:config.geminiEnabled ? 'Gemini is unavailable or not configured.' : 'Local interpretation only; Gemini is disabled.' }
  }
  return { ...local, source:'local', durationMs:Math.max(1, Math.round(durationMs)), requiresConfirmation:false, permissionIssues:[] }
}
