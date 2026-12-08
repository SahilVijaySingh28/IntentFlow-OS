import { interpretedIntentSchema, validateGoalParameters } from './intentSchemas.js'
import { normalizeIntentLanguage, resolveTemporalExpression } from './intentLanguage.js'
import { isRestrictedObjective, reportRequestClause } from './objectivePolicy.js'
import { parseCustomerObjective } from './customerIntent.js'
import { parseInvestigationObjective, investigationReportGoal } from './investigationIntent.js'

function normalize(value) {
  return normalizeIntentLanguage(value)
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
  const temporal = resolveTemporalExpression(text, referenceTime)
  if (temporal) return temporal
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
  const namedProduct = text.match(/^(?:show|open|inspect|find) (?:the )?product (?:named|called) (.+?)[.!]?$/i)
  if (namedProduct) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
    { type: 'inspect_product', parameters: { productName: namedProduct[1].trim() } },
  ] })
  const namedStock = text.match(/^(increase|decrease|set) (?:the )?stock (?:of )?product (?:named|called) (.+?) (?:by|to) (\d+)(?: units?)?[.!]?$/i)
  if (namedStock) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
    { type: 'update_stock', parameters: { productName: namedStock[2].trim(), operation: namedStock[1].toLowerCase(), quantity: Number(namedStock[3]) } },
  ] })
  const numberedReport = text.match(/^(?:open|show) (?:the )?report (IFR-[A-Z0-9]+-[A-F0-9]{6})[.!]?$/i)
  if (numberedReport) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
    { type: 'open_report', parameters: { reportNumber: numberedReport[1].toUpperCase() } },
  ] })
  const titledReport = text.match(/^(?:open|show|find) (?:the )?report (?:titled|named|called) ["“]?(.+?)["”]?[.!]?$/i)
  if (titledReport) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
    { type: 'open_report', parameters: { reportTitle: titledReport[1].trim() } },
  ] })
  if (/^(?:show|find|list) products that are low stock or out of stock,? but exclude discontinued products[.!]?$/i.test(text)) {
    return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [{ type: 'inspect_inventory', parameters: {
      logic: { all: [
        { any: [
          { field: 'stockClassification', operator: 'eq', value: 'low_stock' },
          { field: 'stockClassification', operator: 'eq', value: 'out_of_stock' },
        ] },
        { not: { field: 'status', operator: 'eq', value: 'discontinued' } },
      ] },
    } }] })
  }
  const orderOr = text.match(/^(?:show|find|list) orders (?:that are |with status )?(pending|confirmed|processing|shipped|delivered|cancelled|failed) or (pending|confirmed|processing|shipped|delivered|cancelled|failed)[.!]?$/i)
  if (orderOr && orderOr[1].toLowerCase() !== orderOr[2].toLowerCase()) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
    { type: 'inspect_orders', parameters: { logic: { any: [orderOr[1], orderOr[2]].map((value) => ({ field: 'status', operator: 'eq', value: value.toLowerCase() })) } } },
  ] })
  const stockAnd = text.match(/^(?:show|find|list) products with stock (?:below|under) (\d+)(?: units?)? and (?:status )?(active|inactive|discontinued)[.!]?$/i)
  if (stockAnd) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
    { type: 'inspect_inventory', parameters: { logic: { all: [{ field: 'stock', operator: 'lt', value: Number(stockAnd[1]) }, { field: 'status', operator: 'eq', value: stockAnd[2].toLowerCase() }] } } },
  ] })

  const exclusion = text.match(/^(.*?)(?:,?\s+)(?:excluding|except) (discontinued products|cancelled orders|payment timeouts)[.!]?$/i)
  const negativeStatus = text.match(/^(?:show|list|find) orders (?:that (?:are|were) )?not (delivered|cancelled|failed|pending)[.!]?$/i)
  if (exclusion || negativeStatus) {
    const base = parseLocalIntent(exclusion ? exclusion[1] : 'Show orders', context, referenceTime)
    const excluded = exclusion?.[2].toLowerCase()
    const key = excluded === 'payment timeouts' ? 'excludeFailureCode' : 'excludeStatus'
    const value = negativeStatus?.[1].toLowerCase() || { 'discontinued products': 'discontinued', 'cancelled orders': 'cancelled', 'payment timeouts': 'PAYMENT_TIMEOUT' }[excluded]
    const type = excluded === 'discontinued products' ? 'inspect_inventory' : 'inspect_orders'
    if (base.status !== 'understood' || base.goals.length !== 1 || base.goals[0].type !== type || base.goals[0].parameters[key === 'excludeStatus' ? 'status' : 'failureCode'] === value) {
      return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'needs_clarification', goals: [], clarification: { question: 'Specify one compatible list and its exclusion.', missingFields: ['filters'] } })
    }
    base.goals[0].parameters[key] = value
    return interpretedIntentSchema.parse(base)
  }
  if (/\b(?:not|except|excluding|without)\b/.test(normalized)) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'unsupported', goals: [], message: 'That exclusion cannot be represented safely. Specify a supported list exclusion.' })

  if (/\b(?:whenever|continuously|every time|monitor|automatically repeat)\b/.test(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'unsupported', goals: [], message: 'Ongoing monitoring and background triggers are not supported.' })
  }
  if (/\b(?:if|unless)\s/.test(normalized)) {
    const match = text.match(/^if (this product|SKU\s+[A-Z0-9_-]+) has (fewer than|less than|at most|more than|at least|exactly) (\d+) units,?\s+(show its details|increase its stock by (\d+)(?: units)?)[.!]?$/i)
    if (!match) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'unsupported', goals: [], message: 'Use a one-time product stock condition with a details lookup or a stock increase.' })
    const identity = /^this/i.test(match[1]) ? { reference: 'this_product' } : { sku: extractSku(match[1]) }
    const operation = match[4].toLowerCase().startsWith('increase')
    return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [{
      type: operation ? 'update_stock' : 'inspect_product',
      parameters: { ...identity, ...(operation ? { operation: 'increase', quantity: Number(match[5]) } : {}) },
      condition: { field: 'stock', operator: { 'fewer than': 'lt', 'less than': 'lt', 'at most': 'lte', 'more than': 'gt', 'at least': 'gte', exactly: 'eq' }[match[2].toLowerCase()], value: Number(match[3]) },
    }] })
  }
  if (/\b(?:first week|last friday|a few months|recent orders)\b|\b\d{1,2}\/\d{1,2}\b/.test(normalized) && !/^(?:show|open|highlight) recent orders[.!]?$/.test(normalized)) {
    return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'needs_clarification', goals: [], clarification: { question: 'Specify the reporting period using YYYY-MM-DD dates.', missingFields: ['dateRange'] } })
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
      const investigation = left.goals.find((item) => item.parameters.query)
      if (investigation) right = interpretedIntentSchema.parse({
        schemaVersion: 1, status: 'understood',
        goals: [investigationReportGoal(investigation.parameters.query, { format: /\bcsv\b/i.test(second) ? 'csv' : 'pdf', download: /\b(pdf|csv|download|export)\b/i.test(second) })],
      })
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
    const orderedGoals = (operator.toLowerCase() === 'after' ? [...right.goals, ...left.goals] : [...left.goals, ...right.goals]).map((goal, index) => ({ ...goal, goalId: `goal-${index + 1}` }))
    return interpretedIntentSchema.parse({
      schemaVersion: 1, status: 'understood', ordered: true,
      goals: orderedGoals,
      relationships: orderedGoals.slice(1).map((goal, index) => ({ type: 'before', fromGoal: orderedGoals[index].goalId, toGoal: goal.goalId })),
    })
  }

  const goals = []
  const cities = text.match(/^(?:show|find|list) (active |inactive )?customers from ([\p{L} .-]+) or ([\p{L} .-]+?)[.!]?$/iu)
  if (cities) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [{ type: 'inspect_customers', parameters: {
    cityIn: cities[2].trim() + ',' + cities[3].trim(), ...(cities[1] ? { status: cities[1].trim().toLowerCase() } : {}),
  } }] })
  const ranked = normalized.match(/^(?:find|show) the (top|bottom) (two|three|four|five|[2-5]) products by merchandise sales(?: (?:from|for) (.+?))? and compare them[.!]?$/)
  if (ranked) {
    const count = Number(ranked[2]) || ({ two: 2, three: 3, four: 4, five: 5 })[ranked[2]]
    const filters = { range: 'all_time', ...extractRange(normalized, referenceTime), rankBy: 'merchandiseSalesPaise', rankDirection: ranked[1] === 'bottom' ? 'asc' : 'desc' }
    if (ranked[3] && !extractRange(normalized, referenceTime).range) return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'needs_clarification', goals: [], clarification: { question: 'Specify a supported reporting period for the ranking.', missingFields: ['dateRange'] } })
    return interpretedIntentSchema.parse({ schemaVersion: 1, status: 'understood', goals: [
      { goalId: 'goal-1', type: 'analyze_product_performance', parameters: { query: { investigationType: 'product_performance', filters, limit: count + 1 } } },
      { goalId: 'goal-2', type: 'compare_products', parameters: {}, selection: { fromGoal: 'goal-1', type: ranked[1] === 'bottom' ? 'bottom_products' : 'top_products', count } },
    ] })
  }
  const reportClause = reportRequestClause(normalized)
  const reportType = reportClause && (reportTypeFor(reportClause) || reportTypeFor(normalized))
  const stockRequest = reportClause ? normalized.replace(reportClause, '') : normalized
  const currentDate = /\bcurrent\s+(date range|period)\b/.test(normalized)
    ? Object.fromEntries(Object.entries(context.activeFilters || {}).filter(([key, value]) => ['range','startDate','endDate'].includes(key) && typeof value === 'string'))
    : {}
  const range = { ...currentDate, ...extractRange(normalized, referenceTime) }
  const investigation = parseInvestigationObjective(text, range, context)
  if (investigation) return interpretedIntentSchema.parse(investigation)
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
  const workspace = normalized.match(/^(?:open|go to|navigate to) (?:the )?(orders|workflows|profile|analytics)[.!]?$/)?.[1]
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
