import { getAction } from './actionRegistry.js'
import { resolveGoals } from './goalResolver.js'
import { FactStore, factIdentity } from './factStore.js'

function step(actionId, parameters, dependsOn = [], description = null) {
  const action = getAction(actionId)
  return {
    stepId:'', actionId, description:description || action?.name || actionId,
    parameters, dependsOn,
    status:'pending', attempts:0, maxAttempts:action?.retryPolicy?.automaticRetry ? (action.retryPolicy.maxAttempts || 2) : 1,
    estimatedCost:action?.estimatedCost || 0,
    requiresConfirmation:action?.requiresConfirmation || false,
    mutatesState:action?.mutatesState || false,
    executionTarget:action?.executionTarget || 'backend',
  }
}

function addStep(steps, actionId, parameters, dependsOn, description) {
  const next = step(actionId,parameters,dependsOn,description)
  next.stepId = `step-${steps.length + 1}`
  steps.push(next)
  return next
}

export function planWorkflow(intent, context, authContext) {
  const started = process.hrtime.bigint()
  const goals = intent?.goals || []
  const outcomes = resolveGoals(goals)
  const factStore = new FactStore()
  factStore.createFact('context', context || {}, context || {}, 'interpretation', authContext.userId, true)
  const steps = []

  for (const outcome of outcomes) {
    if (outcome.type === 'unsupported_goal') throw new Error(`Unsupported goal: ${outcome.parameters.type}`)

    if (outcome.type === 'filtered_orders') {
      const actionId='orders.list'
      const existing=factStore.getFact('filtered_orders',outcome.parameters,authContext.userId)
      if (!existing) {
        const parameters={ page:1, limit:100, sortBy:'orderDate', sortOrder:'desc', ...(outcome.parameters.status ? {status:outcome.parameters.status}:{}), ...(outcome.parameters.failureCode ? {failureCode:outcome.parameters.failureCode}:{}), ...(outcome.parameters.range ? {range:outcome.parameters.range}:{}), }
        const created=addStep(steps,actionId,parameters,[],'Retrieve filtered orders')
        factStore.createFact('filtered_orders',outcome.parameters,{fromStep:created.stepId,field:'orders'},actionId,authContext.userId,false)
        if(!outcomes.some((item)=>item.type==='failure_analysis')) addStep(steps,'ui.applyFilters',{route:'/orders',filters:{...(outcome.parameters.status?{status:outcome.parameters.status}:{}),...(outcome.parameters.range?{range:outcome.parameters.range}:{})}},[created.stepId],'Prepare Orders page filters')
      }
    } else if (outcome.type === 'failure_analysis') {
      const actionId='orders.analyzeFailures'
      if (!factStore.getFact('failure_analysis',outcome.parameters,authContext.userId)) {
        const created=addStep(steps,actionId,{range:outcome.parameters.range, ...(outcome.parameters.failureCode ? {failureCode:outcome.parameters.failureCode}:{})},[],'Analyze order failures')
        factStore.createFact('failure_analysis',outcome.parameters,{fromStep:created.stepId,field:'failureAnalysis'},actionId,authContext.userId,false)
      }
    } else if (outcome.type === 'generated_report') {
      const parameters={reportType:outcome.parameters.reportType,format:outcome.parameters.format}
      if (outcome.parameters.range) parameters.range=outcome.parameters.range
      if (outcome.parameters.productIds) parameters.productIds=outcome.parameters.productIds
      const created=addStep(steps,'reports.generate',parameters,[],'Generate authorized report')
      factStore.createFact('generated_report',outcome.parameters,{fromStep:created.stepId,field:'report'},'reports.generate',authContext.userId,false)
    } else if (outcome.type === 'inventory_results') {
      const existing=factStore.getFact('inventory_results',outcome.parameters,authContext.userId)
      if (!existing) {
        const parameters={page:1,limit:100,sortBy:'name',sortOrder:'asc', ...(outcome.parameters.stockStatus ? {stockStatus:outcome.parameters.stockStatus}:{}), ...(outcome.parameters.category ? {category:outcome.parameters.category}:{}), ...(outcome.parameters.search ? {search:outcome.parameters.search}:{})}
        const created=addStep(steps,'inventory.list',parameters,[],'Retrieve inventory')
        factStore.createFact('inventory_results',outcome.parameters,{fromStep:created.stepId,field:'products'},'inventory.list',authContext.userId,false)
      }
    } else if (outcome.type === 'product_details') {
      const parameters=outcome.parameters.productId ? {productId:outcome.parameters.productId} : outcome.parameters.sku ? {sku:outcome.parameters.sku} : null
      if (!parameters) throw new Error('Product details require a product ID or SKU')
      const created=addStep(steps,'inventory.get',parameters,[],'Retrieve product details')
      factStore.createFact('product_details',outcome.parameters,{fromStep:created.stepId,field:'product'},'inventory.get',authContext.userId,false)
    } else if (outcome.type === 'product_comparison') {
      const productIds=outcome.parameters.productIds
      if (!Array.isArray(productIds)||productIds.length<2||productIds.length>5) throw new Error('Product comparison requires 2 to 5 selected products')
      const created=addStep(steps,'inventory.compare',{productIds},[],'Compare selected products')
      factStore.createFact('product_comparison',outcome.parameters,{fromStep:created.stepId,field:'comparison'},'inventory.compare',authContext.userId,false)
    } else if (outcome.type === 'updated_product') {
      let getStep=null
      if (outcome.parameters.productId) {
        getStep=addStep(steps,'inventory.get',{productId:outcome.parameters.productId},[],'Resolve product and current version')
      } else if (outcome.parameters.sku) {
        getStep=addStep(steps,'inventory.get',{sku:outcome.parameters.sku},[],'Resolve SKU and current version')
      } else throw new Error('Stock update requires a product reference')
      addStep(steps,'inventory.updateStock',{productId:{fromStep:getStep.stepId,field:'id'},operation:outcome.parameters.operation,quantity:outcome.parameters.quantity,expectedVersion:{fromStep:getStep.stepId,field:'expectedVersion'},reason:'Intent-driven inventory update'},[getStep.stepId],'Update product stock')
    } else if (outcome.type === 'sales_summary') {
      const created=addStep(steps,'analytics.salesSummary',{range:outcome.parameters.range},[],'Calculate sales summary')
      factStore.createFact('sales_summary',outcome.parameters,{fromStep:created.stepId,field:'summary'},'analytics.salesSummary',authContext.userId,false)
    } else if (outcome.type === 'sales_comparison') {
      const created=addStep(steps,'analytics.compareSales',{currentRange:outcome.parameters.currentRange,previousRange:outcome.parameters.previousRange},[],'Compare sales periods')
      factStore.createFact('sales_comparison',outcome.parameters,{fromStep:created.stepId,field:'comparison'},'analytics.compareSales',authContext.userId,false)
    } else if (outcome.type === 'order_details') {
      const parameters=outcome.parameters.orderId ? {orderId:outcome.parameters.orderId} : outcome.parameters.orderNumber ? {orderNumber:outcome.parameters.orderNumber} : null
      if (!parameters) throw new Error('Order details require an order reference')
      addStep(steps,'orders.get',parameters,[],'Retrieve order details')
    } else if (outcome.type === 'updated_order') {
      throw new Error('Order status execution is not supported by the Step 11 registry adapter without an explicit order reference')
    } else if (outcome.type === 'cancelled_order') {
      throw new Error('Order cancellation requires an explicit resolved order and confirmation preview')
    } else if (outcome.type === 'workspace_navigated') {
      addStep(steps,'ui.navigateDashboard',{route:outcome.parameters.route,filters:outcome.parameters.filters},[],'Navigate workspace')
    }

  }

  const removedRedundantActions=[]
  if (outcomes.some((outcome)=>outcome.type==='filtered_orders') && outcomes.some((outcome)=>outcome.type==='failure_analysis')) {
    const listIndex=steps.findIndex((item)=>item.actionId==='orders.list')
    if (listIndex>=0) removedRedundantActions.push(steps[listIndex].actionId)
  }
  const filteredSteps=steps.filter((item,index,array)=> {
    if (outcomeActions(outcomes).has('failure_analysis') && item.actionId==='orders.list') return false
    return true
  })
  filteredSteps.forEach((item,index)=>item.stepId=`step-${index+1}`)

  const initialCost=steps.reduce((sum,item)=>sum+(item.estimatedCost||0),0)
  const optimizedCost=filteredSteps.reduce((sum,item)=>sum+(item.estimatedCost||0),0)
  const metrics={initialCandidateStepCount:steps.length,optimizedPlanStepCount:filteredSteps.length,initialEstimatedCost:initialCost,optimizedEstimatedCost:optimizedCost,removedRedundantActions:removedRedundantActions.length?removedRedundantActions:[],reusedFacts:0}
  const durationMs=Number(process.hrtime.bigint()-started)/1e6
  return { plan:filteredSteps, metrics:{...metrics,planningDurationMs:Math.max(1,Math.round(durationMs))}, factStore }
}

function outcomeActions(outcomes) {
  return new Set(outcomes.map((outcome)=>outcome.type))
}
