import { getAction, validateActionParameters } from './actionRegistry.js'

export function validateWorkflowPlan(plan) {
  if (!Array.isArray(plan) || plan.length === 0) throw new Error('Workflow plan must contain at least one step')
  if (plan.length > 100) throw new Error('Workflow plan exceeds the maximum step count')
  const ids = new Set()
  for (const step of plan) {
    if (!/^step-[1-9][0-9]*$/.test(step.stepId)) throw new Error(`Invalid workflow step identifier: ${step.stepId}`)
    if (ids.has(step.stepId)) throw new Error(`Duplicate workflow step identifier: ${step.stepId}`)
    ids.add(step.stepId)
    const action=getAction(step.actionId)
    if (!action) throw new Error(`Unknown action identifier: ${step.actionId}`)
    if (action.executionTarget !== step.executionTarget) throw new Error(`Invalid execution target for ${step.actionId}`)
    if (step.dependsOn?.includes(step.stepId)) throw new Error(`Step ${step.stepId} cannot depend on itself`)
    for (const dependency of step.dependsOn || []) if (!ids.has(dependency) && !plan.some((item)=>item.stepId===dependency)) throw new Error(`Unknown dependency: ${dependency}`)
  }
  for (const step of plan) {
    for (const dependency of step.dependsOn || []) if (!plan.some((item)=>item.stepId===dependency)) throw new Error(`Unknown dependency: ${dependency}`)
  }
  const visiting=new Set(); const visited=new Set(); const map=new Map(plan.map((item)=>[item.stepId,item.dependsOn||[]]))
  function visit(id){ if(visiting.has(id)) throw new Error('Workflow dependency cycle detected'); if(visited.has(id)) return; visiting.add(id); for(const dependency of map.get(id)||[]) visit(dependency); visiting.delete(id); visited.add(id) }
  for(const step of plan) visit(step.stepId)
  return { valid:true, orderedStepIds:topologicalIds(plan) }
}

function topologicalIds(plan){
  const remaining=new Map(plan.map((step)=>[step.stepId,[...(step.dependsOn||[])]])); const ordered=[]
  while(remaining.size){
    const ready=[...remaining.entries()].filter(([,dependencies])=>dependencies.every((id)=>ordered.includes(id))).map(([id])=>id).sort()
    if(!ready.length) throw new Error('Workflow dependency cycle detected')
    for(const id of ready){ordered.push(id);remaining.delete(id)}
  }
  return ordered
}
