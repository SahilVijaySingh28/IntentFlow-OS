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
      type:'array',maxItems:8,items:{
        type:'object',
        properties:{
          type:{type:'string',enum:providerGoalTypes},
          parameters:{type:'object',additionalProperties:true},
        },
        required:['type','parameters'],additionalProperties:false,
      },
    },
    clarification:{type:['object','null'],properties:{question:{type:'string'},missingFields:{type:'array',items:{type:'string'},maxItems:12}},required:['question','missingFields'],additionalProperties:false},
    message:{type:'string'},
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
    if (parsed.goals.some((goal) => isCustomerWrite(goal.type))) throw new Error('Customer writes require the local interpreter')
    return parsed
  } finally {
    clearTimeout(timeout)
  }
}
