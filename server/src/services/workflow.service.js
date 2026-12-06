import crypto from 'node:crypto'
import mongoose from 'mongoose'
import Workflow from '../models/Workflow.js'
import User from '../models/User.js'
import { interpretIntent } from '../engine/intentInterpreter.js'
import { planWorkflow } from '../engine/workflowPlanner.js'
import { validateWorkflowPlan } from '../engine/workflowValidator.js'
import { evaluateWorkflowPermissions } from '../engine/permissionEngine.js'
import { canonicalConfirmationHash, buildConfirmationPreview } from '../engine/confirmationEngine.js'
import { executeWorkflow } from '../engine/executionEngine.js'
import { recordWorkflowAudit } from './audit.service.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { getProductBySku, getProductById } from './product.service.js'
import AppError from '../utils/AppError.js'

function hashInput(objective, context) {
  return crypto.createHash('sha256').update(JSON.stringify({objective:String(objective||''),context:context||{}})).digest('hex')
}

async function currentAuth(authContext) {
  const user=await User.findById(authContext.userId)
  if(!user||!user.isActive) throw new AppError(401,'AUTHENTICATION_REQUIRED','This account is inactive or unavailable.')
  return { ...authContext, role:user.role, permissions:getPermissionsForRole(user.role), source:'intent' }
}

export async function planWorkflowRequest(input, authContext, config) {
  const auth=await currentAuth(authContext)
  const interpreted=await interpretIntent(input.objective,input.context||{},auth,config)
  await recordWorkflowAudit({authContext:auth,actionId:'workflow',eventType:'intent_received',status:'started',inputSummary:{objectiveLength:input.objective.length}})
  await recordWorkflowAudit({authContext:auth,actionId:'workflow',eventType:'intent_interpreted',status:'completed',outputSummary:{source:interpreted.source,status:interpreted.status,goalCount:interpreted.goals?.length||0}})

  if(interpreted.status==='needs_clarification'||interpreted.status==='unsupported') {
    return {status:interpreted.status,interpretation:interpreted,workflow:null,clarification:interpreted.clarification||null,message:interpreted.message||null,permissionIssues:interpreted.permissionIssues||[]}
  }

  let planned
  try{planned=planWorkflow(interpreted,input.context||{},auth)}catch(error){throw new AppError(400,'WORKFLOW_PLAN_REJECTED',error.message)}
  let validation
  try{validation=validateWorkflowPlan(planned.plan)}catch(error){throw new AppError(400,'WORKFLOW_PLAN_REJECTED',error.message)}
  const permission=evaluateWorkflowPermissions(planned.plan,auth)

  if(!permission.allowed){
    await recordWorkflowAudit({authContext:auth,actionId:'workflow',eventType:'permission_denied',status:'denied',permissionDecision:{allowed:false,decisions:permission.decisions}})
    return {status:'permission_denied',interpretation:interpreted,workflow:null,permissionDecision:permission,metrics:planned.metrics,permissionIssues:permission.decisions.map((decision)=>({goalType:decision.actionId,missingPermissions:decision.missingPermissions}))}
  }

  const suppliedIdempotencyKey=input.idempotencyKey ? `${auth.userId}:${input.idempotencyKey}` : null
  const idempotencyKey=suppliedIdempotencyKey || `${auth.userId}:${hashInput(input.objective,input.context||{})}`

  const sensitive=planned.plan.some((step)=>step.requiresConfirmation)
  const frontend=planned.plan.some((step)=>step.executionTarget==='frontend')
  let resolvedPreviews={}
  for(const step of planned.plan.filter((item)=>item.requiresConfirmation)){
    if(step.actionId==='inventory.updateStock'){
      let sku=step.parameters.sku
      let productId=typeof step.parameters.productId==='string' ? step.parameters.productId : null
      const resolveStepId=(step.dependsOn||[])[0]
      const resolveStep=planned.plan.find((candidate)=>candidate.stepId===resolveStepId)
      if(resolveStep?.actionId==='inventory.get'){
        sku=resolveStep.parameters.sku || sku
        productId=typeof resolveStep.parameters.productId==='string' ? resolveStep.parameters.productId : productId
      }
      let product
      if(sku) product=await getProductBySku(sku,auth)
      else if(productId) product=await getProductById(productId,auth)
      if(product){
        const resulting=step.parameters.operation==='increase'?product.stock+step.parameters.quantity:step.parameters.operation==='decrease'?product.stock-step.parameters.quantity:step.parameters.quantity
        resolvedPreviews[step.stepId]={productId:product.id,sku:product.sku,currentStock:product.stock,operation:step.parameters.operation,quantity:step.parameters.quantity,proposedStock:resulting,recordVersion:product.expectedVersion}
      }
    }
  }

  let existing=await Workflow.findOne({idempotencyKey})
  if(existing?.status==='running'){
    existing.status='failed'
    existing.completedAt=new Date()
    existing.failedSteps=Math.max(existing.failedSteps||0,1)
    existing.error={code:'WORKFLOW_INTERRUPTED',message:'A previous running workflow was interrupted and was not replayed.'}
    await existing.save()
    await recordWorkflowAudit({authContext:auth,workflowId:existing._id,actionId:'workflow',eventType:'workflow_failed',status:'failed',errorCode:'WORKFLOW_INTERRUPTED',errorMessage:'Stale running workflow was not replayed.'})
    idempotencyKey=`${idempotencyKey}:retry:${crypto.randomUUID()}`
    existing=null
  }
  if(existing) {
    const existingHash=existing.originalIntent === input.objective && JSON.stringify(existing.contextSnapshot||{}) === JSON.stringify(input.context||{})
      ? true
      : suppliedIdempotencyKey ? false : true
    if(!existingHash) throw new AppError(409,'IDEMPOTENCY_KEY_CONFLICT','This idempotency key is already used for a different workflow input.')
    if(sensitive&&(!existing.confirmation||existing.confirmation.status==='rejected'||existing.confirmation.preview?.some((item)=>!item.preview))){
      existing.status='awaiting_confirmation'
      existing.confirmation={id:crypto.randomUUID(),status:'pending',planVersion:existing.planVersion||1,approvingUserId:new mongoose.Types.ObjectId(auth.userId),expiresAt:new Date(Date.now()+15*60*1000),preview:buildConfirmationPreview(planned.plan,resolvedPreviews),canonicalHash:''}
      existing.confirmation.canonicalHash=canonicalConfirmationHash(String(existing._id),existing.planVersion,String(auth.userId),planned.plan,existing.confirmation.preview)
      await existing.save()
    }
    return {status:existing.status==='awaiting_confirmation'?'awaiting_confirmation':'existing',interpretation:interpreted,workflow:serializeWorkflow(existing),metrics:planned.metrics,permissionDecision:permission}
  }

  const status=sensitive?'awaiting_confirmation':frontend?'pending':'pending'

  const now=new Date()
  const workflow=new Workflow({
    userId:new mongoose.Types.ObjectId(auth.userId),
    originalIntent:input.objective,
    interpretedIntent:interpreted,
    contextSnapshot:input.context||{},
    status,
    plan:planned.plan,
    currentStepId:planned.plan[0]?.stepId,
    stepResults:{},
    totalSteps:planned.plan.length,
    completedSteps:0,
    failedSteps:0,
    plannerVersion:'step11-v1',
    planVersion:1,
    idempotencyKey,
    confirmation:sensitive?{id:crypto.randomUUID(),status:'pending',planVersion:1,approvingUserId:new mongoose.Types.ObjectId(auth.userId),expiresAt:new Date(Date.now()+15*60*1000),preview:buildConfirmationPreview(planned.plan,resolvedPreviews),canonicalHash:''}:undefined,
    metrics:{...planned.metrics,executionDurationMs:0,executedActionCount:0,retryCount:0,planningDurationMs:planned.metrics.planningDurationMs},
  })
  if(workflow.confirmation){workflow.confirmation.canonicalHash=canonicalConfirmationHash(String(workflow._id),1,String(auth.userId),planned.plan,workflow.confirmation.preview)}
  await workflow.save()
  await recordWorkflowAudit({authContext:auth,workflowId:workflow._id,actionId:'workflow',eventType:'workflow_planned',status:'started',outputSummary:{stepCount:planned.plan.length,initialCost:planned.metrics.initialEstimatedCost,optimizedCost:planned.metrics.optimizedEstimatedCost}})
  if(sensitive){await recordWorkflowAudit({authContext:auth,workflowId:workflow._id,actionId:'workflow',eventType:'confirmation_requested',status:'started',outputSummary:{confirmationId:workflow.confirmation.id}})}
  return {status:sensitive?'awaiting_confirmation':'planned',interpretation:interpreted,workflow:serializeWorkflow(workflow),permissionDecision:permission,metrics:planned.metrics,permissionIssues:[]}
}

export function serializeWorkflow(workflow){
  return {
    id:String(workflow._id),status:workflow.status,originalIntent:workflow.originalIntent,interpretedIntent:workflow.interpretedIntent,
    plan:(workflow.plan||[]).map((step)=>({stepId:step.stepId,actionId:step.actionId,description:step.description,parameters:step.parameters,dependsOn:step.dependsOn,status:step.status,attempts:step.attempts,estimatedCost:step.estimatedCost,requiresConfirmation:step.requiresConfirmation,mutatesState:step.mutatesState,executionTarget:step.executionTarget,resultSummary:step.resultSummary||null,error:step.error||null,startedAt:step.startedAt||null,completedAt:step.completedAt||null})),
    totalSteps:workflow.totalSteps,completedSteps:workflow.completedSteps,failedSteps:workflow.failedSteps,planVersion:workflow.planVersion,
    confirmation:workflow.confirmation?{id:workflow.confirmation.id,status:workflow.confirmation.status,expiresAt:workflow.confirmation.expiresAt,preview:workflow.confirmation.preview}:null,
    stepResults:workflow.stepResults||{},metrics:workflow.metrics||{},error:workflow.error||null,createdAt:workflow.createdAt,startedAt:workflow.startedAt||null,completedAt:workflow.completedAt||null,
  }
}

export async function getWorkflow(workflowId,authContext){
  if(!mongoose.Types.ObjectId.isValid(workflowId)) throw new AppError(400,'VALIDATION_ERROR','Invalid workflow identifier.')
  const query={_id:workflowId}
  if(!authContext.permissions.includes('workflows:read_all')) query.userId=authContext.userId
  else if(!authContext.permissions.includes('workflows:read_all')&&!authContext.permissions.includes('workflows:read_own')) throw new AppError(403,'FORBIDDEN','You cannot read workflows.')
  if(!authContext.permissions.includes('workflows:read_own')&&!authContext.permissions.includes('workflows:read_all')) throw new AppError(403,'FORBIDDEN','You cannot read workflows.')
  const workflow=await Workflow.findOne(query)
  if(!workflow) throw new AppError(404,'WORKFLOW_NOT_FOUND','The requested workflow does not exist.')
  return serializeWorkflow(workflow)
}

export async function listWorkflows(filters,authContext){
  if(!authContext.permissions.includes('workflows:read_own')&&!authContext.permissions.includes('workflows:read_all')) throw new AppError(403,'FORBIDDEN','You cannot read workflows.')
  const query={}
  if(!authContext.permissions.includes('workflows:read_all')) query.userId=authContext.userId
  if(filters.status) query.status=filters.status
  const [workflows,totalRecords]=await Promise.all([Workflow.find(query).sort({createdAt:-1,_id:1}).skip((filters.page-1)*filters.limit).limit(filters.limit).lean(),Workflow.countDocuments(query)])
  return {workflows:workflows.map(serializeWorkflow),pagination:{page:filters.page,limit:filters.limit,totalRecords,totalPages:totalRecords?Math.ceil(totalRecords/filters.limit):0}}
}

export async function confirmWorkflow(workflowId,input,authContext){
  if(!mongoose.Types.ObjectId.isValid(workflowId)) throw new AppError(400,'VALIDATION_ERROR','Invalid workflow identifier.')
  const workflow=await Workflow.findOne({_id:workflowId,userId:authContext.userId})
  if(!workflow) throw new AppError(404,'WORKFLOW_NOT_FOUND','The requested workflow does not exist.')
  if(workflow.confirmation?.id!==input.confirmationId) throw new AppError(409,'CONFIRMATION_INVALID','The confirmation identifier does not match this workflow.')
  if(workflow.planVersion!==input.planVersion||workflow.confirmation.planVersion!==input.planVersion) throw new AppError(409,'PLAN_VERSION_CHANGED','The workflow plan changed. A fresh confirmation is required.')
  if(workflow.confirmation.expiresAt&&workflow.confirmation.expiresAt.getTime()<Date.now()) throw new AppError(409,'CONFIRMATION_EXPIRED','The confirmation has expired.')
  const expectedHash=canonicalConfirmationHash(String(workflow._id),workflow.planVersion,String(authContext.userId),workflow.plan,workflow.confirmation.preview)
  if(workflow.confirmation.canonicalHash!==expectedHash) throw new AppError(409,'CONFIRMATION_CHANGED','The confirmation does not match the current plan.')
  for(const preview of workflow.confirmation.preview||[]){
    if(preview.actionId==='inventory.updateStock'&&preview.preview?.productId){
      const current=await getProductById(preview.preview.productId,await currentAuth(authContext))
      if(current.stock!==preview.preview.currentStock||current.expectedVersion!==preview.preview.recordVersion){throw new AppError(409,'CONFIRMATION_STATE_CHANGED','The target product changed after confirmation was requested.')}
    }
  }
  if(input.decision==='reject'){
    workflow.confirmation.status='rejected';workflow.confirmation.rejectedAt=new Date();workflow.status='cancelled';workflow.completedAt=new Date()
    await workflow.save();await recordWorkflowAudit({authContext,workflowId:workflow._id,actionId:'workflow',eventType:'confirmation_received',status:'cancelled',inputSummary:{decision:'rejected'}})
  }else{
    workflow.confirmation.status='approved';workflow.confirmation.approvedAt=new Date();workflow.status='pending';await workflow.save();await recordWorkflowAudit({authContext,workflowId:workflow._id,actionId:'workflow',eventType:'confirmation_received',status:'completed',inputSummary:{decision:'approved'}})
  }
  return serializeWorkflow(workflow)
}

export async function executeWorkflowRequest(workflowId,authContext){
  const auth=await currentAuth(authContext)
  const workflow=await Workflow.findOne({_id:workflowId,userId:auth.userId})
  if(!workflow) throw new AppError(404,'WORKFLOW_NOT_FOUND','The requested workflow does not exist.')
  if(workflow.status==='awaiting_confirmation'&&!workflow.confirmation?.status==='approved') throw new AppError(409,'WORKFLOW_CONFIRMATION_REQUIRED','Sensitive actions require approval.')
  return serializeWorkflow(await executeWorkflow(workflowId,auth))
}

export async function cancelWorkflow(workflowId,authContext){
  if(!mongoose.Types.ObjectId.isValid(workflowId)) throw new AppError(400,'VALIDATION_ERROR','Invalid workflow identifier.')
  const workflow=await Workflow.findOne({_id:workflowId,userId:authContext.userId})
  if(!workflow) throw new AppError(404,'WORKFLOW_NOT_FOUND','The requested workflow does not exist.')
  if(['completed','cancelled','failed'].includes(workflow.status)) throw new AppError(409,'WORKFLOW_EXECUTION_ALREADY_CLOSED','This workflow cannot be cancelled.')
  workflow.status='cancelled';workflow.completedAt=new Date();for(const step of workflow.plan||[])if(step.status==='pending'||step.status==='awaiting_confirmation'||step.status==='awaiting_client')step.status='skipped'
  await workflow.save();await recordWorkflowAudit({authContext,workflowId:workflow._id,actionId:'workflow',eventType:'workflow_cancelled',status:'cancelled'})
  return serializeWorkflow(workflow)
}
