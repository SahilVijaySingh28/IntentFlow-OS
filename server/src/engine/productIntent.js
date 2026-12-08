import { findProductsByName } from '../services/product.service.js'

export async function resolveNamedProducts(intent, auth) {
  if (intent.status !== 'understood' || intent.permissionIssues?.length) return intent
  for (const [index, goal] of intent.goals.entries()) {
    if (!['inspect_product', 'update_stock'].includes(goal.type) || !goal.parameters.productName) continue
    const { productName, ...parameters } = goal.parameters
    const matches = await findProductsByName(productName, auth)
    if (matches.length === 1) {
      goal.parameters = { ...parameters, productId: matches[0].id }
      continue
    }
    return { ...intent, status: 'needs_clarification', goals: [], clarification: {
      question: matches.length ? 'Several products match that name. Choose a SKU.' : 'No product matched. Enter the exact SKU shown in Inventory.',
      missingFields: ['productReference'], choices: matches.slice(0, 5).map(({ sku, name, category, status }) => ({ sku, name, category, status })),
      productGoalIndex: index, draftGoals: intent.goals, ordered: intent.ordered,
    } }
  }
  return intent
}
