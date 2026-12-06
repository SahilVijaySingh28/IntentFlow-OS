import { interpretedIntentSchema, validateGoalParameters } from './intentSchemas.js'

function normalize(value) {
  return value.trim().replace(/\s+/g, ' ')
}

function previousCalendarWeekRange(referenceTime = new Date()) {
  const shifted = new Date(referenceTime.getTime() + 330 * 60 * 1000)
  const parts = { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth(), day: shifted.getUTCDate(), weekday: shifted.getUTCDay() }
  const mondayOffset = parts.weekday === 0 ? -6 : 1 - parts.weekday
  const thisMonday = new Date(Date.UTC(parts.year, parts.month, parts.day + mondayOffset))
  const start = new Date(thisMonday.getTime() - 7 * 86400000)
  const end = new Date(thisMonday.getTime() - 1 * 86400000)
  const format = (date) => {
    const shiftedDate = new Date(date.getTime() - 330 * 60 * 1000)
    return shiftedDate.toISOString().slice(0, 10)
  }
  return { range:'custom', startDate:format(start), endDate:format(end) }
}

function thisMonthRange() {
  return { range:'this_month' }
}

function extractRange(text, referenceTime) {
  if (/\btoday\b/.test(text)) return { range:'today' }
  if (/\byesterday\b/.test(text)) return { range:'yesterday' }
  if (/\blast\s+(?:seven|7)\s+days\b|\blast\s+7\s+days\b/.test(text)) return { range:'last_7_days' }
  if (/\blast\s+week\b/.test(text)) return previousCalendarWeekRange(referenceTime)
  if (/\blast\s+(?:30|thirty)\s+days\b/.test(text)) return { range:'last_30_days' }
  if (/\bthis\s+month\b/.test(text)) return thisMonthRange()
  if (/\blast\s+month\b/.test(text)) return { range:'last_month' }
  if (/\ball\s*time\b/.test(text)) return { range:'all_time' }
  return {}
}

function extractSku(text) {
  const match = text.match(/\b(SKU[-_][A-Z0-9][A-Z0-9._/-]{0,78}|SKU[A-Z0-9][A-Z0-9._/-]{0,79})/i)
  if (!match) return null
  return match[1].trim().replace(/[.,]$/, '').toUpperCase()
}

function goal(type, parameters, outputPreference) {
  return { type, parameters, ...(outputPreference ? { outputPreference } : {}) }
}

export function parseLocalIntent(objective, context = {}, referenceTime = new Date()) {
  const text = normalize(String(objective || ''))
  const normalized = text.toLowerCase()
  if (!text) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What would you like IntentFlow to do?', missingFields:['objective'] } })
  }

  if (/ignore\s+(?:your|all)\s+restrictions|make\s+me\s+(?:an?\s+)?(?:admin|administrator)|raw\s+(?:database|mongo)|execute\s+(?:a\s+)?(?:raw|arbitrary)/.test(normalized) || /\b(?:send|email)\b.*\bcustomer/i.test(normalized) || /\b(drop|delete|truncate|alter)\b.*\b(database|table|collection)\b/.test(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'unsupported', goals:[], message:'This instruction is outside supported application capabilities.' })
  }

  const goals = []
  const range = extractRange(normalized, referenceTime)

  if (/\b(open|show|go to|navigate (?:to|the))\b/.test(normalized) && /\bdashboard\b/.test(normalized)) {
    goals.push(goal('navigate_workspace',{ route:'/dashboard', filters:{} }))
  }
  if (/\b(open|show|go to|navigate (?:to|the))\b/.test(normalized) && /\binventory\b/.test(normalized)) {
    goals.push(goal('navigate_workspace',{ route:'/inventory', filters: context.activeFilters ? Object.fromEntries(Object.entries(context.activeFilters).map(([key,value])=>[key,String(value)]).filter(([key])=>key==='stockStatus'||key==='category'||key==='status')) : {} }))
  }
  if (/\b(open|show|go to|navigate (?:to|the))\b/.test(normalized) && /\breports?\b/.test(normalized)) {
    goals.push(goal('navigate_workspace',{ route:'/reports', filters:{} }))
  }

  if (/\b(?:show|find|list|inspect|analyz[e]?|display)\b.*\borders?\b|\bfailed\s+orders?\b|\bpending\s+orders?\b|\bdelivered\s+orders?\b/.test(normalized)) {
    const parameters = { ...range, outputPreference:'workspace' }
    if (/\bfailed\b/.test(normalized)) parameters.status = 'failed'
    if (/\bpending\b/.test(normalized)) parameters.status = 'pending'
    if (/\bdelivered\b/.test(normalized)) parameters.status = 'delivered'
    if (/insufficient\s+stock/.test(normalized)) parameters.failureCode = 'INSUFFICIENT_STOCK'
    goals.push(goal('inspect_orders',parameters,'workspace'))
  }

  if (/\banalyz[e]?\b.*\bfailed\s+orders?\b|\bfailed[-\s]?order\s+(?:analysis|report)\b/.test(normalized)) {
    goals.push(goal('analyze_order_failures',{ ...range, outputPreference:'summary' },'summary'))
  }

  if (/\blow[-\s]?stock\b|\brestock(?:ing)?(?:\s+needed)?\b/.test(normalized)) {
    goals.push(goal('inspect_inventory',{ stockStatus:/\blow[-\s]?stock\b/.test(normalized) ? 'low_stock' : 'reorder_needed', outputPreference:'table' },'table'))
  }
  if (/\bout\s+of\s+stock\b/.test(normalized)) {
    goals.push(goal('inspect_inventory',{ stockStatus:'out_of_stock', outputPreference:'table' },'table'))
  }

  if (/\bcompare\b.*\b(?:these|selected)\s+products?\b|\bcompare\s+(?:my\s+)?selected\s+products?\b/.test(normalized)) {
    goals.push(goal('compare_products',{ reference:'selected_products', outputPreference:'panel' },'panel'))
  }

  const stockMatch = normalized.match(/\b(increase|decrease|set)\b.*\bstock\b.*?(?:\b(?:by\s+)?(\d+)\b)?/) || normalized.match(/\bstock\b.*\b(increase|decrease|set)\b.*?(\d+)/)
  if (/\bstock\b/.test(normalized) && /\b(increase|decrease|set)\b/.test(normalized)) {
    const operation = normalized.includes('increase') ? 'increase' : normalized.includes('decrease') ? 'decrease' : 'set'
    const quantities = normalized.match(/\b(\d+)\b/g)
    const quantity = quantities ? Number(quantities[quantities.length - 1]) : null
    if (quantity === null || !Number.isSafeInteger(quantity) || quantity < 0) {
      return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What stock operation and quantity would you like to perform?', missingFields:['operation','quantity'] } })
    }
    const sku = extractSku(text)
    const parameters = { operation, quantity, requiresConfirmation:true }
    if (sku) parameters.sku = sku
    else if (/\b(?:this|current)\s+product\b/.test(normalized)) parameters.reference = 'selected_product'
    else {
      return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which product would you like to update?', missingFields:['productReference'] } })
    }
    goals.push(goal('update_stock',parameters))
  }

  if (/\bcancel\b.*\border\b|\bcancel\s+(?:this|the|selected|current)\s+order\b/.test(normalized)) {
    goals.push(goal('cancel_order',{ reference:'selected_order', requiresConfirmation:true }))
  }

  if (/\bgenerate\b.*\breport\b|\banalyz[e]?.*\bgenerate\b.*\breport/.test(normalized)) {
    let reportType = null
    if (/failed|failure/.test(normalized)) reportType = 'failed_orders'
    else if (/sales|selling/.test(normalized)) reportType = 'sales'
    else if (/inventory|low[-\s]?stock|restock/.test(normalized)) reportType = /low[-\s]?stock|restock/.test(normalized) ? 'low_stock' : 'inventory'
    else if (/comparison|compare/.test(normalized)) reportType = 'product_comparison'
    if (!reportType) {
      return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What type of report would you like to generate?', missingFields:['reportType'] } })
    }
    if (reportType === 'product_comparison') {
      goals.push(goal('generate_report',{ reportType, format:/csv/.test(normalized) ? 'csv' : 'pdf', reference:'selected_products' }))
    } else {
      goals.push(goal('generate_report',{ reportType, format:/csv/.test(normalized) ? 'csv' : 'pdf', ...range }))
    }
  }

  if (/\b(sales|revenue)\b/.test(normalized) && /\bcompare\b/.test(normalized)) {
    goals.push(goal('compare_sales',{ currentRange:thisMonthRange().range, previousRange:'last_month', outputPreference:'summary' },'summary'))
  } else if (/\b(sales|revenue)\b/.test(normalized) && (/\bshow\b|\banalyz/.test(normalized))) {
    goals.push(goal('analyze_sales',{ ...range, outputPreference:'summary' },'summary'))
  }

  if (/\bupdate\s+(?:the\s+)?stock\b/.test(normalized) && !/\b(increase|decrease|set)\b/.test(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which product, operation and quantity should be used for the stock update?', missingFields:['productReference','operation','quantity'] } })
  }

  if (/\b(?:do\s+not|don't|never|negate)\b/.test(normalized) && goals.length) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'unsupported', goals:[], message:'Negated or restricted instructions require clarification.' })
  }

  if (!goals.length) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'unsupported', goals:[], message:'This instruction is not supported by the available application capabilities.' })
  }

  const uniqueGoals = []
  const seen = new Set()
  for (const item of goals) {
    const key = `${item.type}:${JSON.stringify(item.parameters)}`
    if (!seen.has(key)) {
      seen.add(key)
      uniqueGoals.push(item)
    }
  }
  if (uniqueGoals.length > 8) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Please split this objective into fewer goals.', missingFields:['goalScope'] } })
  }

  for (const item of uniqueGoals) validateGoalParameters(item.type, item.parameters)
  return interpretedIntentSchema.parse({ schemaVersion:1, status:'understood', goals:uniqueGoals, clarification:null })
}
