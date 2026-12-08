export function orderSemanticGoals(goals, relationships = []) {
  if (!relationships.length) return goals
  const byId = new Map(goals.map((goal) => [goal.goalId, goal]))
  if (goals.some((goal) => !goal.goalId) || byId.size !== goals.length) throw new Error('Explicit relationships require unique goal identifiers.')
  const dependencies = new Map(goals.map((goal) => [goal.goalId, []]))
  for (const relation of relationships) {
    if (relation.type !== 'before' || !byId.has(relation.fromGoal) || !byId.has(relation.toGoal) || relation.fromGoal === relation.toGoal) throw new Error('Invalid goal ordering relationship.')
    dependencies.get(relation.toGoal).push(relation.fromGoal)
  }
  const visiting = new Set(), visited = new Set(), ordered = []
  function visit(id) {
    if (visiting.has(id)) throw new Error('Goal ordering contains a cycle.')
    if (visited.has(id)) return
    visiting.add(id)
    for (const dependency of dependencies.get(id)) visit(dependency)
    visiting.delete(id); visited.add(id); ordered.push(byId.get(id))
  }
  for (const id of byId.keys()) visit(id)
  return ordered
}
