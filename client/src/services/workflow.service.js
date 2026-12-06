import { api } from './api.js'

export async function planWorkflow(input){const response=await api.post('/workflows/plan',input);return response.data.data}
export async function confirmWorkflow(workflowId,input){const response=await api.post(`/workflows/${workflowId}/confirm`,input);return response.data.data.workflow}
export async function executeWorkflow(workflowId){const response=await api.post(`/workflows/${workflowId}/execute`,{});return response.data.data.workflow}
export async function fetchWorkflow(workflowId,signal){const response=await api.get(`/workflows/${workflowId}`,{signal});return response.data.data.workflow}
export async function fetchWorkflows(params,signal){const clean=Object.fromEntries(Object.entries(params||{}).filter(([,value])=>value!==''&&value!==null&&value!==undefined));const response=await api.get('/workflows',{params:clean,signal});return response.data.data}
export async function cancelWorkflow(workflowId){const response=await api.post(`/workflows/${workflowId}/cancel`,{});return response.data.data.workflow}
