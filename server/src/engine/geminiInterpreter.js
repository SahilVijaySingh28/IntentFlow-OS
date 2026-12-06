import { GoogleGenAI } from '@google/genai'
import { interpretedIntentSchema } from './intentSchemas.js'

const responseSchema = {
  type:'object',
  properties:{
    schemaVersion:{type:'integer',enum:[1]},
    status:{type:'string',enum:['understood','needs_clarification','unsupported']},
    goals:{type:'array',maxItems:8,items:{type:'object',properties:{type:{type:'string',enum:['inspect_orders','inspect_order','analyze_order_failures','update_order_status','cancel_order','inspect_inventory','inspect_product','compare_products','update_stock','analyze_sales','compare_sales','generate_report','navigate_workspace']},parameters:{type:'object',additionalProperties:true},outputPreference:{type:['string','null'],enum:['workspace','table','summary','drawer','panel','report',null]}},required:['type','parameters'],additionalProperties:false}},
    clarification:{type:['object','null'],properties:{question:{type:'string'},missingFields:{type:'array',items:{type:'string'},maxItems:12}},required:['question','missingFields'],additionalProperties:false},
    message:{type:['string','null']},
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
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.geminiTimeoutMs)
  try {
    const response = await ai.models.generateContent({
      model:config.geminiModel,
      contents:`Objective: ${objective}\nSanitized application context: ${JSON.stringify(context)}\nAuthenticated capabilities: ${JSON.stringify(authContext.permissions)}`,
      config:{
        systemInstruction:`Interpret business application objectives for IntentFlow OS. Return only structured JSON. Use only supported goal types and validated parameter shapes. Never generate executable code, database queries, URLs, roles, permissions or claims that actions executed. Never invent database identifiers or quantities. Resolve selected_products, selected_order and this product only through symbolic references. Ask for clarification for missing or ambiguous values. Preserve compatible multiple goals and share date ranges consistently.`,
        temperature:0,
        maxOutputTokens:config.geminiMaxOutputTokens,
        responseMimeType:'application/json',
        responseSchema,
        abortSignal:controller.signal,
      },
    })
    const text = response.text?.trim()
    if (!text) throw new Error('Gemini returned an empty response')
    if (Buffer.byteLength(text, 'utf8') > 16 * 1024) throw new Error('Gemini response exceeds the output limit')
    let parsedJson
    try { parsedJson = JSON.parse(text) } catch { const error = new Error('Gemini returned invalid JSON'); error.code='INVALID_PROVIDER_RESPONSE'; throw error }
    return interpretedIntentSchema.parse(parsedJson)
  } finally {
    clearTimeout(timeout)
  }
}
