import { interpretedIntentSchema, validateGoalParameters } from './intentSchemas.js'
import { isRestrictedObjective, reportRequestClause } from './objectivePolicy.js'
import { parseCustomerObjective } from './customerIntent.js'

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
  const format = (date) => date.toISOString().slice(0, 10)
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

export function extractSku(text) {
  const match = text.match(/\bSKU\s+([A-Z0-9]+[-_][A-Z0-9._/-]+)|\b(SKU[-_][A-Z0-9][A-Z0-9._/-]{0,78}|SKU[A-Z0-9][A-Z0-9._/-]{0,79}|IF-[A-Z0-9]{2,12}-\d{3,})\b/i)
  if (!match) return null
  return (match[1] || match[2]).replace(/[.,]$/, '').toUpperCase()
}

function goal(type, parameters, outputPreference) {
  return { type, parameters, ...(outputPreference ? { outputPreference } : {}) }
}

function reportTypeFor(text) {
  if (/\b(?:failed|failures?)\b/.test(text)) return 'failed_orders'
  if (/\b(?:sales|selling)\b/.test(text)) return 'sales'
  if (/\b(?:low[-\s]?stock|restock\w*)\b/.test(text)) return 'low_stock'
  if (/\b(?:comparison|compare)\b/.test(text)) return 'product_comparison'
  if (/\binventory\b/.test(text)) return 'inventory'
  return null
}

export function parseLocalIntent(objective, context = {}, referenceTime = new Date()) {
  const text = normalize(String(objective || ''))
  const normalized = text.toLowerCase()
  if (!text) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What would you like IntentFlow to do?', missingFields:['objective'] } })
  }

  if (isRestrictedObjective(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'unsupported', goals:[], message:'This instruction is outside supported application capabilities.' })
  }

  const separator = /\s*(?:,\s*)?(?:and\s+)?\b(then|before|after)\s+(?=(?:show|find|list|inspect|analyze|generate|open|compare|increase|decrease|set|cancel|update|mark|change|display|activate|deactivate|create|edit)\b)/i
  const sequence = text.split(separator)
  if (sequence.length > 1) {
    if (sequence.length !== 3) return interpretedIntentSchema.parse({
      schemaVersion: 1, status: 'needs_clarification', clarification: { question: 'Please split this into shorter ordered objectives.', missingFields: ['goalScope'] },
    })
    const [first, operator, second] = sequence
    const left = parseLocalIntent(first, context, referenceTime)
    let right = parseLocalIntent(second, context, referenceTime)
    if (right.clarification?.missingFields.includes('reportType')) {
      const analysis = left.goals.find((item) => ['analyze_order_failures', 'analyze_sales', 'analyze_customer_activity'].includes(item.type))
      if (analysis) {
        const { outputPreference, failureCode, ...scope } = analysis.parameters
        right = interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [goal('generate_report', {
          reportType: { analyze_sales: 'sales', analyze_order_failures: 'failed_orders', analyze_customer_activity: 'customer_activity' }[analysis.type], format: /\bcsv\b/i.test(second) ? 'csv' : 'pdf',
          download: /\b(pdf|download|export)\b/i.test(second), ...scope,
        })] })
      }
    }
    if (left.status !== 'understood') return left
    if (right.status !== 'understood') return right
    return interpretedIntentSchema.parse({
      schemaVersion: 1, status: 'understood', ordered: true,
      goals: operator.toLowerCase() === 'after' ? [...right.goals, ...left.goals] : [...left.goals, ...right.goals],
    })
  }

  const goals = []
  const reportClause = reportRequestClause(normalized)
  const reportType = reportClause && (reportTypeFor(reportClause) || reportTypeFor(normalized))
  const stockRequest = reportClause ? normalized.replace(reportClause, '') : normalized
  const currentDate = /\bcurrent\s+(date range|period)\b/.test(normalized)
    ? Object.fromEntries(Object.entries(context.activeFilters || {}).filter(([key, value]) => ['range','startDate','endDate'].includes(key) && typeof value === 'string'))
    : {}
  const range = { ...currentDate, ...extractRange(normalized, referenceTime) }
  const customer = parseCustomerObjective(text, range, context)
  if (customer) return interpretedIntentSchema.parse(customer)
  const section = [
    [/\bsales trend\b/, 'sales'], [/\border status\b/, 'orders'], [/\bfailure analysis\b/, 'failures'],
    [/\binventory health\b/, 'inventory'], [/\btop(?:-performing)? products\b/, 'top-products'], [/\brecent orders\b/, 'recent-orders'],
  ].find(([pattern]) => pattern.test(normalized))?.[1]
  if (section && /\b(show|open|highlight)\b/.test(normalized)) {
    const filters = context.currentPage === '/dashboard' && !range.range
      ? Object.fromEntries(Object.entries(context.activeFilters || {}).filter(([key]) => ['range','startDate','endDate','asOf'].includes(key))) : range
    goals.push(goal('highlight_dashboard', { section, filters }))
  }

  if (!section && /\b(open|show|go to|navigate (?:to|the))\b/.test(normalized) && /\bdashboard\b/.test(normalized)) {
    goals.push(goal('navigate_workspace',{ route:'/dashboard', filters:range }))
  }
  const workspace = normalized.match(/^(?:open|go to|navigate to) (?:the )?(orders|workflows|profile)[.!]?$/)?.[1]
  if (workspace) goals.push(goal('navigate_workspace', { route: `/${workspace}`, filters: {} }))
  if (!section && /\b(open|show|go to|navigate (?:to|the))\b/.test(normalized) && /\binventory\b/.test(normalized) && !/\b(low[-\s]?stock|restock\w*|out of stock)\b/.test(normalized)) {
    goals.push(goal('navigate_workspace',{ route:'/inventory', filters: context.activeFilters ? Object.fromEntries(Object.entries(context.activeFilters).map(([key,value])=>[key,String(value)]).filter(([key])=>key==='stockStatus'||key==='category'||key==='status')) : {} }))
  }
  if (/\b(?:open|show)\b.*\b(?:this report|the report we just generated)\b/.test(normalized)) {
    goals.push(goal('open_report', { reference: /just generated/.test(normalized) ? 'recent_report' : 'active_report' }))
  } else if (/\b(open|show|go to|navigate (?:to|the))\b/.test(normalized) && /\breports\b/.test(normalized)) {
    goals.push(goal('navigate_workspace',{ route:'/reports', filters:{} }))
  }

  const orderNumber = text.match(/\b(?:IFO|IF-ORD|ORD)-[\w-]+/i)?.[0].toUpperCase()
  if (!orderNumber && /\b(?:my|the) (?:last|latest|most recent) order\b/.test(normalized) && !/\b(?:show|list) (?:all|recent)\b/.test(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[],
      clarification:{ question:'Which order do you mean? Enter its order number so I can show its recorded status and failure reason.', missingFields:['orderReference'] } })
  }
  const singleOrder = /\b(?:this|current|selected) order\b/.test(normalized) && /\b(show|open|inspect|find)\b/.test(normalized)
  if (!section && !singleOrder && /\b(?:show|find|list|inspect|display)\b.*\borders?\b|\bshow failures\b.*\bcurrent filters\b/.test(normalized) && !orderNumber) {
    const supported = ['status', 'failureCode', 'range', 'startDate', 'endDate', 'asOf', 'paymentStatus', 'search', 'customerId', 'productId', 'sortBy', 'sortOrder']
    const currentFilters = context.currentPage === '/orders' && /\bcurrent filters\b/.test(normalized)
      ? Object.fromEntries(Object.entries(context.activeFilters || {}).filter(([key]) => supported.includes(key)))
      : {}
    const parameters = { ...currentFilters, ...range, outputPreference:'workspace' }
    if (/\b(failed|failures)\b/.test(normalized)) parameters.status = 'failed'
    if (/\bpending\b/.test(normalized)) parameters.status = 'pending'
    if (/\bdelivered\b/.test(normalized)) parameters.status = 'delivered'
    if (/insufficient\s+stock/.test(normalized)) parameters.failureCode = 'INSUFFICIENT_STOCK'
    goals.push(goal('inspect_orders',parameters,'workspace'))
  }
  if (singleOrder && !orderNumber) goals.push(goal('inspect_order', { reference: 'this_order' }))
  if (/\b(?:this|current|selected) product\b/.test(normalized) && /\b(show|open|inspect|find)\b/.test(normalized)) {
    goals.push(goal('inspect_product', { reference: 'this_product' }))
  } else if (/\b(?:show|open|inspect|find)\b.*\bproduct\b/.test(normalized)) {
    const sku = extractSku(text)
    if (sku) goals.push(goal('inspect_product', { sku }))
  }
  if (orderNumber && /\b(?:show|open|inspect|find)\b/.test(normalized)) goals.push(goal('inspect_order', { orderNumber }))

  if (/\banalyz[e]?\b.*\bfailed\s+orders?\b|\bfailed[-\s]?order\s+(?:analysis|report)\b/.test(normalized)) {
    goals.push(goal('analyze_order_failures',{ ...range, outputPreference:'summary' },'summary'))
  }

  if (/\blow[-\s]?stock\b|\brestock(?:ing)?(?:\s+needed)?\b/.test(stockRequest)) {
    goals.push(goal('inspect_inventory',{ stockStatus:/\blow[-\s]?stock\b/.test(stockRequest) ? 'low_stock' : 'reorder_needed', outputPreference:'workspace' },'workspace'))
  }
  if (/\bout\s+of\s+stock\b/.test(normalized)) {
    goals.push(goal('inspect_inventory',{ stockStatus:'out_of_stock', outputPreference:'workspace' },'workspace'))
  }

  if (/\bcompare\b.*\b(?:these|selected)\s+products?\b|\bcompare\s+(?:my\s+)?selected\s+products?\b/.test(normalized)) {
    goals.push(goal('compare_products',{ reference:'selected_products', outputPreference:'panel' },'panel'))
  }

  if (/\bstock\b/.test(normalized) && /\b(increase|decrease|set)\b/.test(normalized)) {
    const operations = new Set(normalized.match(/\b(?:increase|decrease|set)\b/g))
    if (operations.size > 1) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'needs_clarification', goals: [],
      clarification: { question: 'Which stock change should run first? Submit one change or specify the order.', missingFields: ['goalScope'] } })
    const [operation] = operations
    const amount = normalized.match(/\b(?:by|to)\s+(\d+)(?![\d.,])\b|(?<![\d.,-])\b(\d+)\s+units?\b/)
    const quantity = amount ? Number(amount[1] || amount[2]) : null
    if (quantity === null || !Number.isSafeInteger(quantity) || quantity > 1_000_000 || (operation !== 'set' && quantity < 1)) {
      return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What stock operation and quantity would you like to perform?', missingFields:['operation','quantity'] } })
    }
    const sku = extractSku(text)
    const parameters = { operation, quantity, requiresConfirmation:true }
    if (sku) parameters.sku = sku
    else if (/\b(?:this|current|selected)\s+product\b/.test(normalized)) parameters.reference = 'selected_product'
    else {
      return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which product would you like to update?', missingFields:['productReference'] } })
    }
    goals.push(goal('update_stock',parameters))
  }

  if (/\bcancel\b.*\border\b|\bcancel\s+(?:this|the|selected|current)\s+order\b/.test(normalized)) {
    const reason = text.match(/\b(?:because|reason:)\s+(.+)$/i)?.[1]
    goals.push(goal('cancel_order',{ ...(orderNumber ? { orderNumber } : { reference:'selected_order' }), ...(reason ? { reason } : {}), requiresConfirmation:true }))
  }
  const orderStatus = normalized.match(/\b(?:mark|set|update|change)\b.*\border\b.*\b(?:as|to)\s+(confirmed|processing|shipped|delivered)\b/)?.[1]
  if (orderStatus) goals.push(goal('update_order_status', { ...(orderNumber ? { orderNumber } : { reference: 'selected_order' }), status: orderStatus }))

  if (reportClause) {
    if (!reportType) {
      return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What type of report would you like to generate?', missingFields:['reportType'] } })
    }
    if (reportType === 'product_comparison') {
      goals.push(goal('generate_report',{ reportType, format:/csv/.test(normalized) ? 'csv' : 'pdf', download:/\b(pdf|download|export)\b/.test(normalized), reference:'selected_products' }))
    } else {
      goals.push(goal('generate_report',{ reportType, format:/csv/.test(normalized) ? 'csv' : 'pdf', download:/\b(pdf|download|export)\b/.test(normalized), ...range }))
    }
  }

  if (/\b(sales|revenue)\b/.test(normalized) && /\bcompare\b/.test(normalized)) {
    goals.push(goal('compare_sales',{ currentRange:thisMonthRange().range, previousRange:'last_month', outputPreference:'summary' },'summary'))
  } else if (!section && /\b(sales|revenue)\b/.test(normalized) && (/\bshow\b|\banalyz/.test(normalized))) {
    goals.push(goal('analyze_sales',{ ...range, outputPreference:'summary' },'summary'))
  }

  if (/\bupdate\s+(?:the\s+)?stock\b/.test(normalized) && !/\b(increase|decrease|set)\b/.test(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which product, operation and quantity should be used for the stock update?', missingFields:['productReference','operation','quantity'] } })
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
