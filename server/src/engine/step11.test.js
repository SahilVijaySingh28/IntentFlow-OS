import { describe,expect,it } from 'vitest'
import { registerApplicationActions } from '../actions/all.actions.js'
import { planWorkflow } from './workflowPlanner.js'
import { validateWorkflowPlan } from './workflowValidator.js'
import { evaluateWorkflowPermissions } from './permissionEngine.js'
import { verifyActionResult } from './stateVerifier.js'
import { validateActionParameters } from './actionRegistry.js'

try{registerApplicationActions()}catch{}

const auth={userId:'507f1f77bcf86cd799439011',permissions:['orders:read','intents:execute']}

describe('Step 11 workflow planning',()=>{
  it('plans a failed-order retrieval dynamically',()=>{
    const result=planWorkflow({goals:[{type:'inspect_orders',parameters:{status:'failed',range:'last_7_days'}}]}, {currentPage:'/orders',selectedProductIds:[],selectedOrderIds:[],activeFilters:{}}, auth)
    expect(result.plan.some((step)=>step.actionId==='orders.list')).toBe(true)
    expect(result.plan.some((step)=>step.actionId==='ui.applyFilters')).toBe(true)
  })

  it('deduplicates failed-order list from compound failure/report objectives',()=>{
    const result=planWorkflow({goals:[{type:'inspect_orders',parameters:{status:'failed',range:'last_7_days'}},{type:'analyze_order_failures',parameters:{range:'last_7_days'}},{type:'generate_report',parameters:{reportType:'failed_orders',format:'pdf',range:'last_7_days'}}]}, {}, auth)
    expect(result.plan.filter((step)=>step.actionId==='orders.list')).toHaveLength(0)
    expect(result.plan.filter((step)=>step.actionId==='orders.analyzeFailures')).toHaveLength(1)
  })

  it('rejects invalid or cyclic workflow plans',()=>{
    expect(()=>validateWorkflowPlan([{stepId:'step-1',actionId:'unknown.action',executionTarget:'backend',dependsOn:['step-1']}])).toThrow()
  })

  it('blocks employee mutation at whole-plan permission evaluation',()=>{
    const result=planWorkflow({goals:[{type:'update_stock',parameters:{sku:'SKU-001',operation:'increase',quantity:50}}]}, {}, {userId:auth.userId,permissions:['inventory:read','intents:execute']})
    const permission=evaluateWorkflowPermissions(result.plan,{...auth,permissions:['inventory:read','intents:execute']})
    expect(permission.allowed).toBe(false)
  })

  it('validates planned orders.list pagination parameters',()=>{
    expect(()=>validateActionParameters('orders.list',{page:1,limit:100,sortBy:'orderDate',sortOrder:'desc',status:'failed',range:'all_time'})).not.toThrow()
  })

  it('verifies successful read and mutation output contracts',()=>{
    expect(verifyActionResult('orders.list',{}, {orders:[],pagination:{totalRecords:0,totalPages:0},summary:{totalMatchingOrders:0}}).verified).toBe(true)
    expect(verifyActionResult('inventory.updateStock',{},{previousStock:20,updatedStock:70,updatedRecordVersion:4,product:{id:'507f1f77bcf86cd799439012',stock:70}}).verified).toBe(true)
  })
})
