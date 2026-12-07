import * as workflowService from '../services/workflow.service.js'
import { acknowledgeBrowserCommand, claimBrowserExport } from '../services/browserWorkflow.service.js'

export async function planWorkflow(request,response,next){try{response.set('Cache-Control','no-store');const data=await workflowService.planWorkflowRequest(request.body,request.auth,request.app.locals.geminiConfig||{});response.status(201).json({success:true,data})}catch(error){next(error)}}
export async function confirmWorkflow(request,response,next){try{response.set('Cache-Control','no-store');const data=await workflowService.confirmWorkflow(request.params.id,request.body,request.auth);response.status(200).json({success:true,data:{workflow:data}})}catch(error){next(error)}}
export async function executeWorkflow(request,response,next){try{response.set('Cache-Control','no-store');const data=await workflowService.executeWorkflowRequest(request.params.id,request.auth,request.body.planVersion);response.status(200).json({success:true,data:{workflow:data}})}catch(error){next(error)}}
export async function getWorkflow(request,response,next){try{response.set('Cache-Control','no-store');const data=await workflowService.getWorkflow(request.params.id,request.auth);response.status(200).json({success:true,data:{workflow:data}})}catch(error){next(error)}}
export async function listWorkflow(request,response,next){try{response.set('Cache-Control','no-store');const data=await workflowService.listWorkflows(request.validatedQuery,request.auth);response.status(200).json({success:true,data})}catch(error){next(error)}}
export async function cancelWorkflow(request,response,next){try{response.set('Cache-Control','no-store');const data=await workflowService.cancelWorkflow(request.params.id,request.auth);response.status(200).json({success:true,data:{workflow:data}})}catch(error){next(error)}}

export async function acknowledgeBrowserStep(request, response, next) {
  try {
    const { id, stepId } = request.validatedParams
    const workflow = await acknowledgeBrowserCommand(id, stepId, request.body, request.auth)
    response.set('Cache-Control', 'no-store').json({ success: true, data: { workflow: workflowService.serializeWorkflow(workflow, request.auth) } })
  } catch (error) { next(error) }
}

export async function claimBrowserStep(request, response, next) {
  try {
    const { id, stepId } = request.validatedParams
    const claim = await claimBrowserExport(id, stepId, request.body, request.auth)
    response.set('Cache-Control', 'no-store').json({ success: true, data: { claim } })
  } catch (error) { next(error) }
}

export async function startWorkflow(request, response, next) {
  try {
    const data = await workflowService.planWorkflowRequest(request.body, request.auth, request.app.locals.geminiConfig || {}, {
      auto: true, preview: request.body.preview === true,
    })
    response.set('Cache-Control', 'no-store').status(201).json({ success: true, data })
  } catch (error) { next(error) }
}

export async function clarifyWorkflow(request, response, next) {
  try {
    const workflow = await workflowService.clarifyWorkflow(request.params.id, request.body, request.auth)
    response.set('Cache-Control', 'no-store').json({ success: true, data: { workflow } })
  } catch (error) { next(error) }
}

export async function resumeWorkflow(request, response, next) {
  try {
    const workflow = await workflowService.resumeWorkflow(request.params.id, request.body, request.auth)
    response.set('Cache-Control', 'no-store').json({ success: true, data: { workflow } })
  } catch (error) { next(error) }
}

export async function reconcileWorkflow(request, response, next) {
  try {
    const reconciliation = await workflowService.reconcileWorkflowOutcome(request.params.id, request.auth)
    response.set('Cache-Control', 'no-store').json({ success: true, data: { reconciliation } })
  } catch (error) { next(error) }
}
