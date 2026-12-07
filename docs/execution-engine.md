# Workflow execution

## Endpoints

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/api/workflows/plan` | Interpret an objective and context, validate the full plan and persist it. An optional key is scoped to the owner and conflicts on different input. |
| POST | `/api/workflows/:id/execute` | Claim a pending workflow owned by the caller. Accepts an optional `planVersion`. |
| POST | `/api/workflows/:id/confirm` | Approve or reject the pending action with `confirmationId`, `planVersion` and `decision`. Execution requires a separate request. |
| GET | `/api/workflows/:id` | Return the authorized plan, results, status and pending commands. |
| GET | `/api/workflows` | List authorized workflows with bounded pagination and an optional status filter. |
| POST | `/api/workflows/:id/cancel` | Cancel eligible pending or paused work. An active claim blocks cancellation. |
| POST | `/api/workflows/:id/steps/:stepId/acknowledge` | Record a bounded browser observation or failure. |
| POST | `/api/workflows/:id/steps/:stepId/claim` | Claim automatic PDF initiation for one browser attempt. |

## Actions and confirmation

Execution calls the same services as the regular protected APIs. It reloads the current account and checks permissions at plan time, confirmation, execution and before each action. Registry schemas validate the actual inputs and outputs. Stock, order and report writes are read back from MongoDB and checked against their requested state. Workflow history stores result summaries and bounded samples. Full report snapshots are available through the existing authorized Reports API.

An adaptive start or an initial execute request runs the sensitive action's prerequisites and prepares a preview. The confirmation binds the owner, workflow, plan version, action parameters, target, version and expiry. Approval and claim acquisition use atomic state transitions. The next execute request rechecks the preview and underlying record before dispatching the write. The service's version check protects the interval between preview checks and the write. Multiple mutations require fresh approval for each action.

## Failures and persistence

MongoDB owns the execution claim and progress. Step results, verification, attempts, timings and audit events persist as execution advances. An action failure preserves earlier verified work. Eligible reads can retry within their budget, and other failures stop or pause for recovery. A write with an uncertain outcome records the attempted parameters and ends in `uncertain`. A detail read can reconcile a claim after its two-minute lease expires and fences the original worker's progress updates. An in-flight database write may still commit. Reconciliation requires checking the underlying record before submitting the objective again. The executor never automatically retries writes.

Legacy workflow history remains readable. Use a new plan when executing an objective stored under older contracts. The runner is synchronous and in process. Audit events are separate writes and the workflow exposes an audit warning when an event cannot be stored.

## Browser handoff

Authorized details expose `pendingCommands`. Every entry uses a registered `command` with `stepId`, `actionId` and validated `parameters`. For example, a failed-order read emits `applyFilters` with `route: "/orders"` and `filters: { status: "failed", range: "last_7_days" }`.

Step 12 issues one browser command at a time. Authenticated acknowledgments carry the plan version, exact pending step and issued command ID. The server compares the observation with the expected state, atomically records it once and resumes eligible steps through the same execution claim. Backend writes retain their independent verification. See [frontend workflow execution](frontend-workflow-execution.md).

For Step 13 mode selection, retry budgets, clarification, and renewal, see [workflow recovery](workflow-recovery.md).

## Isolated database tests

The ordinary server suite skips the MongoDB integration tests. Set `STEP11_TEST_MONGODB_URI` to a loopback MongoDB URI with an explicit port to enable them. The suite creates and removes a uniquely named fixture database on that local server. It verifies real atomic claims, write previews, stock and order versions, stale approvals, role changes, and a simulated delivery failure after a committed write.
