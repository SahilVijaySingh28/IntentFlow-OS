import { GoogleGenAI } from '@google/genai'
import { goalSchemas, interpretedIntentSchema, SUPPORTED_GOAL_TYPES } from './intentSchemas.js'
import { isCustomerWrite } from './customerIntent.js'

const providerGoalTypes = SUPPORTED_GOAL_TYPES.filter((type) => !isCustomerWrite(type))
const goalParameterGuide = providerGoalTypes.map((type) => {
  const fields = Object.keys(goalSchemas[type].shape).filter((field) => field !== 'requiresConfirmation')
  return `${type}: ${fields.join(', ')}`
}).join('\n')

const responseJsonSchema = {
  type:'object',
  properties:{
    schemaVersion:{type:'integer',minimum:1,maximum:1},
    status:{type:'string',enum:['understood','needs_clarification','unsupported']},
    goals:{
      type:'array',items:{
        type:'object',
        properties:{
          type:{type:'string',enum:providerGoalTypes},
          parameters:{type:'object',properties:{
            query:{type:'object',properties:{
              investigationType:{type:'string',enum:['order_failure_impact','inventory_related_failures','customer_failures','product_performance','customer_segments','business_period_comparison','cross_module_investigation']},
              filters:{type:'object',additionalProperties:true},
              limit:{type:'integer',minimum:1,maximum:20},
            },additionalProperties:true},
          },additionalProperties:true},
          goalId: { type: 'string' },
          condition: { type: 'object', additionalProperties: true },
          selection: { type: 'object', additionalProperties: true },
        },
        required:['type','parameters'],additionalProperties:false,
      },
    },
    clarification:{type:['object','null'],properties:{question:{type:'string'},missingFields:{type:'array',items:{type:'string'}}},required:['question','missingFields'],additionalProperties:false},
    message:{type:'string'},
    ordered: { type: 'boolean' },
    relationships: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
  required:['schemaVersion','status','goals','clarification'],
  additionalProperties:false,
}

export async function interpretWithGemini({ objective, context, authContext, config }) {
  if (!config.geminiEnabled || !config.geminiApiKey) {
    const error = new Error('Gemini is disabled or unavailable')
    error.code = 'GEMINI_UNAVAILABLE'
    throw error
  }

  const ai = new GoogleGenAI({ apiKey:config.geminiApiKey })
  const contextSummary = {
    currentPage: context.currentPage,
    selectedProductCount: context.selectedProductIds?.length || 0,
    selectedOrderCount: context.selectedOrderIds?.length || 0,
    selectedCustomerCount: context.selectedCustomerIds?.length || 0,
    activeCustomer: Boolean(context.activeCustomerId),
    activeProduct: Boolean(context.activeProductId), activeOrder: Boolean(context.activeOrderId),
    activeReport: Boolean(context.activeReportId), recentReport: Boolean(context.recentReportId),
    range: context.activeFilters?.range,
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.geminiTimeoutMs)
  try {
    const response = await ai.models.generateContent({
      model:config.geminiModel,
      contents:`Objective: ${objective}\nSanitized application context: ${JSON.stringify(contextSummary)}\nAuthenticated capabilities: ${JSON.stringify(authContext.permissions)}`,
      config:{
        systemInstruction:`Interpret business application objectives for IntentFlow OS. Return only structured JSON. Never generate executable code, database queries, URLs, roles, permissions or claims that actions executed. Never invent database identifiers or quantities. Resolve selected_products, selected_order and this product only through symbolic references. Ask for clarification for missing or ambiguous values. Preserve compatible multiple goals and share date ranges consistently.
Use only the parameter keys listed for each goal type. Omit optional keys that the request doesn't specify. Use this_month for month to date, last_month for the previous calendar month, and last_7_days for the last seven days.
Preserve every material clause; return needs_clarification or unsupported rather than dropping an exclusion, condition, output, or operation. A goal may have a one-time condition {field:stock, operator:lt/lte/gt/gte/eq/neq, value:integer} only for inspect_product or update_stock on that same product. Conditions never grant approval. Monitoring, else branches, and other predicate fields are unsupported. For ordering, assign goalId values goal-1 through goal-8 and relationships of type before, with fromGoal and toGoal. Never create cycles. For a ranked comparison, use analyze_product_performance with query.investigationType product_performance, query.filters.rankBy merchandiseSalesPaise, query.filters.rankDirection desc for highest or asc for lowest, and query.limit count+1; then compare_products with empty parameters and selection {fromGoal, type:top_products or bottom_products, count:2..5}. Do not supply selected product IDs yourself. Exclusion fields are excludeStatus on inspect_orders/inspect_inventory and excludeFailureCode on inspect_orders; never turn a negative filter into a positive one.
For advanced analytical goals, use parameters.query with investigationType, filters, and optional limit up to 20. The approved investigation types are order_failure_impact, inventory_related_failures, customer_failures, product_performance, customer_segments, business_period_comparison, and cross_module_investigation. For lowest-selling product comparisons, use investigationType product_performance with filters.rankBy merchandiseSalesPaise and filters.rankDirection asc, then compare_products with selection type bottom_products and count 2..5. Include the requested period in filters and set limit to count+1. Advanced reports carry that same query in parameters.investigation. Never generate snapshot references, metrics, or database expressions.
${goalParameterGuide}`,
        temperature:0,
        maxOutputTokens:config.geminiMaxOutputTokens,
        responseMimeType:'application/json',
        responseJsonSchema,
        abortSignal:controller.signal,
      },
    })
    const text = response.text?.trim()
    if (!text) throw new Error('Gemini returned an empty response')
    if (Buffer.byteLength(text, 'utf8') > 16 * 1024) throw new Error('Gemini response exceeds the output limit')
    let parsedJson
    try { parsedJson = JSON.parse(text) } catch { const error = new Error('Gemini returned invalid JSON'); error.code='INVALID_PROVIDER_RESPONSE'; throw error }
    const parsed = interpretedIntentSchema.parse(parsedJson)
    if (parsed.goals.some((goal) => isCustomerWrite(goal.type) || goal.parameters.snapshotRef)) throw new Error('This goal requires locally resolved input')
    const checkIds = (value) => {
      if (Array.isArray(value)) return value.forEach(checkIds)
      if (!value || typeof value !== 'object') return
      for (const [key, entry] of Object.entries(value)) {
        if (/^(?:product|order|customer|report)Ids?$/.test(key)) {
          const identifiers = Array.isArray(entry) ? entry : [entry]
          if (identifiers.some((id) => typeof id !== 'string' || !objective.toLowerCase().includes(id.toLowerCase()))) throw new Error('Provider invented an entity identifier')
        } else checkIds(entry)
      }
    }
    parsed.goals.forEach((goal) => checkIds(goal.parameters))
    return parsed
  } finally {
    clearTimeout(timeout)
  }
}
