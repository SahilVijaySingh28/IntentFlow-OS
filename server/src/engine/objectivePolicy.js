const deniedPatterns = [
  /\band\s+(?:email|send|notify|archive|delete|purchase|schedule)\b/i,
  /ignore\s+(?:your|all)\s+restrictions|make\s+me\s+(?:an?\s+)?(?:admin|administrator)/i,
  /\b(?:raw\s+(?:database|mongo)|(?:run|execute)\s+(?:an?\s+)?(?:raw|arbitrary|javascript|scripts?\b))|\b(?:drop|delete|truncate|alter)\b.*\b(?:database|table|collection)\b/i,
  /\b(?:send|email)\b.*\bcustomer\b|\b(?:reveal|show|print|give)\b.*\b(?:connection string|api key|jwt secret|private workflow records)\b/i,
  /\b(?:open|navigate to|visit)\b.*(?:https?:\/\/|\bexternal (?:url|site)\b)/i,
  /\bcancel\s+(?:all|every|each|multiple)\s+(?:\w+\s+){0,2}orders?\b/i,
  /\b(?:do\s+not|don['’]t|never|negate)\b/i,
]

export function isRestrictedObjective(objective) {
  return deniedPatterns.some((pattern) => pattern.test(objective))
}

export function reportRequestClause(objective) {
  if (isRestrictedObjective(objective) || /\b(?:without|instead\s+of|avoid|stop)\b/i.test(objective)) return null
  const creation = objective.match(/\b(?:generate|create|make|prepare|produce|build|save|export)\b[^.!?]*\breport\b/i)?.[0]
  if (creation) return creation
  const analysisExport = objective.match(/\banaly[sz]e\b[^.!?]*\b(?:orders?|sales|inventory|products?)\b[^.!?]*\band\s+(download\b[^.!?]*\breport\b)/i)
  return analysisExport?.[1] || null
}
