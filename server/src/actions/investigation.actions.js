import { z } from 'zod'
import { investigationTypes, investigationSchema, investigationSnapshotSchema, snapshotReferenceSchema } from '../validators/investigation.validators.js'
import { investigationPermissions } from '../policies/investigation.policy.js'
import { runInvestigation, getInvestigationSnapshot } from '../services/investigation.service.js'
import { selectRankedProducts } from '../engine/resultSelection.js'
import { outputReference } from '../engine/workflowValidator.js'

const actionNames = [
  ['investigateFailures', 'Investigate order failures'],
  ['analyzeInventoryImpact', 'Analyze inventory impact'],
  ['customerFailureAnalysis', 'Investigate customer failures'],
  ['productPerformance', 'Rank product performance'],
  ['customerSegments', 'Analyze customer segments'],
  ['comparePeriods', 'Compare business periods'],
  ['crossModuleInvestigation', 'Combine failure, customer and inventory evidence'],
]

export function registerInvestigationActions({ backend, frontend, presentation }) {
  backend('analytics.selectProducts', 'Select ranked products', ['analytics:read', 'orders:read', 'inventory:read', 'inventory:compare'],
    z.strictObject({ reference: snapshotReferenceSchema, count: z.number().int().min(2).max(5),
      type: z.enum(['top_products', 'bottom_products']).default('top_products') }),
    z.strictObject({ productIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(2).max(5) }),
    async (p, auth) => selectRankedProducts(await getInvestigationSnapshot(p.reference, auth), p.count, p.type), {
      fact: 'selected_product_ids', referenceFields: { productIds: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'] },
    })
  for (const [index, [key, title]] of actionNames.entries()) {
    const type = investigationTypes[index]
    backend('analytics.' + key, title, investigationPermissions(type),
      investigationSchema.refine((query) => query.investigationType === type), investigationSnapshotSchema,
      (query, auth) => runInvestigation(query, auth, auth.workflowReferenceTime), {
        fact: 'analytical_investigation', estimatedCost: type === 'cross_module_investigation' ? 5 : 4,
        plan: ({ parameters }) => parameters.investigationType === type ? { parameters } : null,
        referenceFields: { reference: '507f1f77bcf86cd799439011:step-1' },
      })
  }
  frontend('ui.openInvestigation', 'Open verified investigation', ['analytics:read', 'orders:read'],
    z.strictObject({ reference: snapshotReferenceSchema }), 'openInvestigation', 'investigation_command',
    presentation((_, source) => ({ reference: outputReference(source, 'reference') })), '/analytics')
}
