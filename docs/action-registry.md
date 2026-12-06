# Action Registry

The trusted action registry is an in-memory catalogue in `server/src/engine/actionRegistry.js`. It is initialized from `server/src/actions/all.actions.js` during Express startup.

## Registered Backend Capabilities

- `orders.list`, `orders.get`, `orders.analyzeFailures`, `orders.updateStatus`, `orders.cancel`
- `inventory.list`, `inventory.get`, `inventory.lowStock`, `inventory.compare`, `inventory.updateStock`
- `analytics.salesSummary`, `analytics.compareSales`, `analytics.orderSummary`, `analytics.inventorySummary`
- `reports.generate`, `reports.get`

## Registered Frontend Commands

- `ui.navigateDashboard`, `ui.navigateOrders`, `ui.navigateInventory`, `ui.navigateReports`, `ui.navigateWorkflows`, `ui.navigateActionHistory`, `ui.navigateProfile`
- `ui.applyFilters`, `ui.openOrderDetails`, `ui.openProductDetails`, `ui.showComparison`, `ui.openReport`, `ui.highlightSection`, `ui.downloadReport`

## Metadata

Each action includes a Zod parameter schema, output contract, module, required permissions, capability, required/provided facts, preconditions, relative cost, mutation/confirmation flags, retry policy, verification strategy and trusted execution target. Public API responses omit handlers and frontend source details.

## Cost Model

Existing context and navigation cost 0–1, reads cost 2, analytics cost 3, report generation cost 4, and sensitive mutations cost 5. These are heuristic planning costs, not measured performance.

## Safety Boundary

The registry supplies trusted producers, prerequisites, costs, parameter schemas, output contracts and command descriptors. The workflow API accepts objectives and context. The planner builds a dependency graph from the registry and the executor validates permissions, preconditions, confirmation and verified outputs before continuing.
