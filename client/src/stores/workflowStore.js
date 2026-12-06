import { create } from 'zustand'
import * as workflowService from '../services/workflow.service.js'
import { getApiError } from '../services/api.js'

export const useWorkflowStore=create((set,get)=>({
  workflow:null,loading:false,error:null,controller:null,
  clear:()=>{get().controller?.abort();set({workflow:null,loading:false,error:null,controller:null})},
  plan:async(objective,context)=>{const controller=new AbortController();set({loading:true,error:null,controller});try{const result=await workflowService.planWorkflow({objective,context});set({workflow:result.workflow,loading:false,controller:null});return result}catch(error){set({error:getApiError(error),loading:false,controller:null});return null}},
  confirm:async(decision)=>{const workflow=get().workflow;if(!workflow?.confirmation)return null;set({loading:true,error:null});try{const result=await workflowService.confirmWorkflow(workflow.id,{confirmationId:workflow.confirmation.id,planVersion:workflow.planVersion,decision});set({workflow:result,loading:false});return result}catch(error){set({error:getApiError(error),loading:false});return null}},
  execute:async()=>{const workflow=get().workflow;if(!workflow)return null;set({loading:true,error:null});try{const result=await workflowService.executeWorkflow(workflow.id);set({workflow:result,loading:false});return result}catch(error){set({error:getApiError(error),loading:false});return null}},
  refresh:async()=>{const workflow=get().workflow;if(!workflow)return null;try{const result=await workflowService.fetchWorkflow(workflow.id);set({workflow:result,error:null});return result}catch(error){set({error:getApiError(error)});return null}},
  cancel:async()=>{const workflow=get().workflow;if(!workflow)return null;try{const result=await workflowService.cancelWorkflow(workflow.id);set({workflow:result,error:null});return result}catch(error){set({error:getApiError(error)});return null}},
}))
