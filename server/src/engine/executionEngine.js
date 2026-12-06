import mongoose from 'mongoose'
import Workflow from '../models/Workflow.js'
import User from '../models/User.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { getAction } from './actionRegistry.js'
import { evaluateWorkflowPermissions } from './permissionEngine.js'
import { validateWorkflowPlan } from './workflowValidator.js'
import { verifyActionResult } from './stateVerifier.js'
import { recordWorkflowAudit } from '../services/audit.service.js'
import AppError from '../utils/AppError.js'

function resolveParameters(parameters, completedResults) {
  if (!parameters || typeof parameters !== 'object') return parameters
  if (parameters.fromStep) {
    const value=completedResults[parameters.fromStep]?.result
    if (!value) throw new Error(`Missing dependency result: ${parameters.fromStep}`)
    if (parameters.field==='id') return value.id
    if (parameters.field==='expectedVersion') return value.expectedVersion
    if (parameters.field in value) return value[parameters.field]
    throw new Error(`Unsupported output reference field: ${parameters.field}`)
  }
  if (Array.isArray(parameters)) return parameters.map((item)=>resolveParameters(item,completedResults))
  const resolved={}
  for(const [key,value] of Object.entries(parameters)) resolved[key]=resolveParameters(value,completedResults)
  return resolved
}

async function freshAuthContext(authContext) {
  const user=await User.findById(authContext.userId)
  if(!user||!user.isActive) throw new AppError(401,'AUTHENTICATION_REQUIRED','This account is inactive or unavailable.')
  return { userId:String(user._id), role:user.role, permissions:getPermissionsForRole(user.role), source:'intent', workflowId:authContext.workflowId }
}

export async function executeWorkflow(workflowId, authContext) {
  const claimed=await Workflow.findOneAndUpdate(
    {_id:workflowId,userId:authContext.userId,status:{ $in:['pending','awaiting_confirmation','awaiting_client'] },completedAt:null},
    {$set:{status:'running',startedAt:new Date(),error:undefined}},
    {new:true}
  )
  if(!claimed) {
    const existing=await Workflow.findOne({_id:workflowId,userId:authContext.userId})
    if(!existing) throw new AppError(404,'WORKFLOW_NOT_FOUND','The requested workflow does not exist.')
    if(existing.status==='completed'||existing.status==='cancelled') throw new AppError(409,'WORKFLOW_EXECUTION_ALREADY_CLOSED','This workflow cannot be executed again.')
    throw new AppError(409,'WORKFLOW_EXECUTION_IN_PROGRESS','This workflow is already running or awaiting a required state.')
  }

  if(claimed.confirmation?.status==='pending') throw new AppError(409,'WORKFLOW_CONFIRMATION_REQUIRED','Sensitive actions require server-controlled confirmation.')
  const permission=evaluateWorkflowPermissions(claimed.plan,authContext)
  if(!permission.allowed){
    claimed.status='failed'; claimed.error={code:'WORKFLOW_PERMISSION_DENIED',message:'The workflow contains actions that the current user cannot perform.',decisions:permission.decisions}
    await claimed.save()
    await recordWorkflowAudit({authContext,workflowId:claimed._id,actionId:'workflow',eventType:'permission_denied',status:'denied',permissionDecision:{allowed:false,decisions:permission.decisions},verificationResult:{verified:false}})
    return claimed
  }

  validateWorkflowPlan(claimed.plan)
  const completedResults={}
  const executionStarted=process.hrtime.bigint()
  let completedCount=0
  let failedCount=0

  for(const step of claimed.plan){
    if(step.status==='completed'){
      completedCount+=1
      if(claimed.stepResults?.[step.stepId]?.result) completedResults[step.stepId]={result:claimed.stepResults[step.stepId].result}
      continue
    }
    if(step.status==='skipped'||step.status==='failed') continue
    const dependencies=(step.dependsOn||[]).every((id)=>completedResults[id] || claimed.stepResults?.[id])
    if(!dependencies){step.status='failed';step.error={code:'MISSING_DEPENDENCY_RESULT',message:'A required dependency did not complete.'};failedCount+=1;await recordWorkflowAudit({authContext,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'action_failed',status:'failed',errorCode:'MISSING_DEPENDENCY_RESULT'});continue}

    const action=getAction(step.actionId)
    if(!action){step.status='failed';step.error={code:'UNKNOWN_ACTION',message:'The registered action is unavailable.'};failedCount+=1;continue}

    if(action.executionTarget==='frontend'){
      step.status='awaiting_client'
      step.resultSummary={pendingCommand:action.frontendCommand,routeParameters:step.parameters}
      claimed.status='awaiting_client'
      await claimed.save()
      await recordWorkflowAudit({authContext,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'action_started',status:'started',outputSummary:{awaitingClient:true}})
      continue
    }

    let fresh
    try{fresh=await freshAuthContext({...authContext,workflowId:String(claimed._id)})}catch(error){step.status='failed';step.error={code:'AUTHENTICATION_REQUIRED',message:error.message};failedCount+=1;break}
    const runtimePermission=evaluateWorkflowPermissions([step],fresh)
    if(!runtimePermission.allowed){step.status='failed';step.error={code:'WORKFLOW_PERMISSION_DENIED',message:'Permission changed before action execution.',decisions:runtimePermission.decisions};failedCount+=1;await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'permission_denied',status:'denied',permissionDecision:{allowed:false}});continue}

    let parameters
    try{parameters=resolveParameters(step.parameters,completedResults)}catch(error){step.status='failed';step.error={code:'INVALID_RUNTIME_PARAMETERS',message:error.message};failedCount+=1;await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'action_failed',status:'failed',errorCode:'INVALID_RUNTIME_PARAMETERS'});continue}

    try{parameters=action.parameterSchema.parse(parameters)}catch(error){step.status='failed';step.error={code:'INVALID_ACTION_PARAMETERS',message:'The resolved action parameters are invalid.'};failedCount+=1;await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'action_failed',status:'failed',errorCode:'INVALID_ACTION_PARAMETERS'});continue}

    if(action.requiresConfirmation&&claimed.confirmation?.status!=='approved'){step.status='awaiting_confirmation';claimed.status='awaiting_confirmation';await claimed.save();await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'confirmation_requested',status:'started'});continue}

    step.status='running';step.attempts=(step.attempts||0)+1;step.startedAt=new Date();await claimed.save()
    await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'action_started',status:'started',inputSummary:parameters})

    try{
      const result=await action.handler(parameters,fresh)
      let verification
      try{verification=verifyActionResult(step.actionId,parameters,result)}catch(error){throw new AppError(409,'STATE_VERIFICATION_FAILED',error.message)}
      step.status='completed';step.completedAt=new Date();step.resultSummary=verification
      claimed.stepResults=claimed.stepResults||{}
      claimed.stepResults[step.stepId]={result,verification,completedAt:new Date().toISOString()}
      completedResults[step.stepId]={result}
      completedCount+=1
      await claimed.save()
      await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'state_verified',status:'completed',outputSummary:{resultSummary:verification.summary},verificationResult:verification})
    }catch(error){
      step.status='failed';step.completedAt=new Date();step.error={code:error?.code||error?.statusCode&&`HTTP_${error.statusCode}`||'ACTION_EXECUTION_FAILED',message:error?.message||'The registered action failed.'};failedCount+=1
      await claimed.save()
      await recordWorkflowAudit({authContext:fresh,workflowId:claimed._id,stepId:step.stepId,actionId:step.actionId,eventType:'action_failed',status:'failed',errorCode:step.error.code,errorMessage:step.error.message})
      break
    }
  }

  if(claimed.status==='awaiting_client'){}
  else if(claimed.status==='awaiting_confirmation'){}
  else if(failedCount>0) claimed.status=completedCount>0?'partially_completed':'failed'
  else claimed.status='completed'
  claimed.completedSteps=completedCount
  claimed.failedSteps=failedCount
  claimed.totalSteps=claimed.plan.length
  claimed.completedAt=['completed','failed','partially_completed','cancelled'].includes(claimed.status)?new Date():undefined
  claimed.metrics=claimed.metrics||{}
  claimed.metrics.executionDurationMs=Math.max(1,Math.round(Number(process.hrtime.bigint()-executionStarted)/1e6))
  claimed.metrics.executedActionCount=completedCount
  await claimed.save()
  await recordWorkflowAudit({authContext,workflowId:claimed._id,actionId:'workflow',eventType:claimed.status==='completed'?'workflow_completed':claimed.status==='partially_completed'?'workflow_completed':'workflow_failed',status:claimed.status==='failed'?'failed':claimed.status==='completed'?'completed':'completed',outputSummary:{completedSteps:completedCount,failedSteps:failedCount}})
  return claimed
}
