# Workflow Planner

## Planning Flow

The planner receives validated interpreted goals and resolves each goal into a parameterized outcome. It selects trusted registry actions, binds deterministic parameters and creates a dependency DAG.

## Facts

Parameterized facts are keyed by fact type, canonical sorted parameters and authenticated user ID. Planned facts are predictions; runtime facts become verified values from completed step results.

## Optimization

The planner reuses compatible facts, removes an independent order-list read when failure analysis already provides the required analysis, and retains action costs from the registry. It reports actual initial and optimized step counts and costs. The heuristic is bounded and does not claim global optimality.

## Validation

Plans are checked for action existence, step uniqueness, valid dependencies, DAG cycles, execution targets and step limits before persistence. Runtime parameters are revalidated immediately before action execution.

## Permissions

Whole-plan and per-action permission checks use backend permissions derived from the authenticated user. Unauthorized compound plans are blocked without executing an authorized subset.
