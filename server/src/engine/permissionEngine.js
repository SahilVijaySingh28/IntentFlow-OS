import { getAction } from './actionRegistry.js'

export function evaluateWorkflowPermissions(plan, authContext) {
  const decisions=[]
  for(const step of plan){
    const action=getAction(step.actionId)
    if(!action){decisions.push({allowed:false,actionId:step.actionId,missingPermissions:[],reason:'Unknown action'});continue}
    const missing=(action.requiredPermissions||[]).filter((permission)=>!authContext.permissions?.includes(permission))
    decisions.push({allowed:missing.length===0,actionId:step.actionId,missingPermissions:missing,reason:missing.length?`Missing required permissions: ${missing.join(', ')}`:null})
  }
  return {allowed:decisions.every((decision)=>decision.allowed),decisions}
}
