import { interpretIntent } from '../engine/intentInterpreter.js'
import { getPublicActionMetadata } from '../engine/actionRegistry.js'
import { config } from '../config/env.js'
import { publicCustomerIntent } from '../engine/customerIntent.js'

export async function interpretIntentRequest(request, response, next) {
  try {
    response.set('Cache-Control', 'no-store')
    const data = await interpretIntent(request.body.objective, request.body.context, request.auth, config)
    response.status(200).json({ success:true, data: publicCustomerIntent(data, request.auth) })
  } catch (error) { next(error) }
}

export function listIntentCapabilities(request, response, next) {
  try {
    response.set('Cache-Control', 'no-store')
    response.status(200).json({ success:true, data:{ actions:getPublicActionMetadata(request.auth) } })
  } catch (error) { next(error) }
}
