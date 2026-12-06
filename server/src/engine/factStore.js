import crypto from 'node:crypto'

export function stableSerialize(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString())
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}

export function factIdentity(type, parameters, userId) {
  const hash = crypto.createHash('sha256').update(stableSerialize({ type, parameters, userId })).digest('hex')
  return `${type}:${hash.slice(0,24)}`
}

export class FactStore {
  constructor(initialFacts = []) {
    this.facts = new Map()
    for (const fact of initialFacts) this.setFact(fact)
  }

  setFact(fact) {
    this.facts.set(fact.identity, fact)
  }

  getFact(type, parameters, userId) {
    const fact = this.facts.get(factIdentity(type, parameters, userId))
    return fact?.valid ? fact : null
  }

  fork() {
    return new FactStore([...this.facts.values()])
  }

  createFact(type, parameters, value = null, sourceAction = null, userId = null, verified = false) {
    const fact = {
      identity: factIdentity(type, parameters, userId),
      type,
      parameters,
      value,
      sourceAction,
      userId,
      verified,
      valid:true,
    }
    this.setFact(fact)
    return fact
  }

  invalidateType(type, parametersMatch = null) {
    for (const fact of this.facts.values()) {
      if (fact.type === type && (!parametersMatch || parametersMatch(fact.parameters))) fact.valid = false
    }
  }
}
