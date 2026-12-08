const periods = {
  'today': 'today', 'yesterday': 'yesterday', 'last seven days': 'last_7_days', 'last 7 days': 'last_7_days',
  'last thirty days': 'last_30_days', 'last 30 days': 'last_30_days', 'this month': 'this_month', 'last month': 'last_month',
}

export function parseWorkflowCorrection(objective) {
  const text = String(objective || '').trim().replace(/[.!]$/, '')
  const period = text.match(/^(?:(?:actually,?\s*)?use|make that|change (?:the )?period to) (today|yesterday|last seven days|last 7 days|last thirty days|last 30 days|this month|last month)$/i)
  if (period) return { kind: 'period', value: periods[period[1].toLowerCase()] }
  const quantity = text.match(/^(?:(?:actually,?\s*)?change (?:the )?(?:stock )?(?:increase |decrease )?(?:quantity|increase|decrease) to|change the stock increase to) (\d+)(?: units?)?$/i)
  if (quantity) return { kind: 'quantity', value: Number(quantity[1]) }
  const threshold = text.match(/^(?:change|set) (?:the )?(?:condition )?threshold to (\d+)(?: units?)?$/i)
  if (threshold) return { kind: 'threshold', value: Number(threshold[1]) }
  const format = text.match(/^(?:generate |export |use )?(csv|pdf) instead of (?:csv|pdf)$/i)
  if (format) return { kind: 'format', value: format[1].toLowerCase() }
  const exclusion = text.match(/^(?:exclude|do not include) (payment timeouts|discontinued products|cancelled orders)$/i)
  if (exclusion) return { kind: 'exclusion', value: exclusion[1].toLowerCase() }
  const status = text.match(/^(?:use|show) (failed|pending|delivered|cancelled) orders instead$/i)
  if (status) return { kind: 'status', value: status[1].toLowerCase() }
  if (/^compare by units sold instead$/i.test(text)) return { kind: 'ranking', value: 'unitsSold' }
  if (/^compare by merchandise sales instead$/i.test(text)) return { kind: 'ranking', value: 'merchandiseSalesPaise' }
  const operation = text.match(/^change (?:the )?stock (increase|decrease|set) to (increase|decrease|set)$/i)
  if (operation) return { kind: 'operation', value: operation[2].toLowerCase() }
  return null
}

export function applyWorkflowCorrection(goal, correction) {
  const next = { ...goal, parameters: { ...goal.parameters }, ...(goal.condition ? { condition: { ...goal.condition } } : {}) }
  const p = next.parameters
  switch (correction.kind) {
    case 'period':
      if (!['inspect_orders', 'analyze_order_failures', 'analyze_sales', 'generate_report', 'inspect_customer_orders', 'analyze_customer_activity'].includes(goal.type)) return null
      delete p.startDate; delete p.endDate; delete p.asOf
      p.range = correction.value
      break
    case 'quantity':
      if (goal.type !== 'update_stock') return null
      p.quantity = correction.value
      break
    case 'threshold':
      if (!goal.condition) return null
      next.condition.value = correction.value
      break
    case 'format':
      if (goal.type !== 'generate_report') return null
      p.format = correction.value
      break
    case 'exclusion': {
      const fields = { 'payment timeouts': ['inspect_orders', 'excludeFailureCode', 'PAYMENT_TIMEOUT'],
        'discontinued products': ['inspect_inventory', 'excludeStatus', 'discontinued'],
        'cancelled orders': ['inspect_orders', 'excludeStatus', 'cancelled'] }
      const [type, field, value] = fields[correction.value]
      if (goal.type !== type) return null
      p[field] = value
      break
    }
    case 'status':
      if (goal.type !== 'inspect_orders') return null
      p.status = correction.value
      break
    case 'ranking':
      if (goal.type !== 'analyze_product_performance') return null
      p.query = { ...p.query, filters: { ...p.query.filters, rankBy: correction.value } }
      break
    case 'operation':
      if (goal.type !== 'update_stock') return null
      p.operation = correction.value
      break
    default: return null
  }
  return next
}
