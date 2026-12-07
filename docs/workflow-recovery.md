# Adaptive execution and recovery

Step 13 extends the existing registry, planner, verification engine, MongoDB execution claims, and session-scoped browser runner. Ask IntentFlow runs safe objectives when submitted. Preview plan leaves the plan pending for review, including after the user answers a clarification. The workflow uses the same APIs and permission rules as the Orders, Inventory, and Reports workspaces.

| Registry risk | Execution | Verification and recovery |
| --- | --- | --- |
| Read-only | Automatic for an authorized objective | Validate contracts and result invariants. Retry allowlisted transient handler failures with fresh authorization. |
| Reversible browser state | Automatic | Observe actual route, filters, loaded data, selection or record. Allow an explicit resume after a recoverable browser load or navigation failure. |
| Persistent creation | Automatic when the objective explicitly requests a report | Read the authorized snapshot back from MongoDB. Repeated start requests with the same key share one workflow. Treat possible commits as uncertain. |
| Sensitive mutation | Show a server-bound preview and require approval before execution | Check the target version before the write and verify by database read-back. Refresh a stale preview before accepting another approval. |
| Browser side effect | Automatic when planned for an authorized PDF request | Reserve one export claim and record download initiation. The browser cannot confirm that the file was ultimately saved. |

The planner validates the entire permission set before dispatch. An unauthorized compound is blocked in full. Policy also blocks workflows that would create a report or start a browser download ahead of a later sensitive confirmation. Registry metadata determines risk. The interpreter chooses typed goals and parameters.

```mermaid
flowchart TD
  A[Submit objective] --> B[Interpret and validate]
  B --> C{Execution policy}
  C -->|Missing input| D[Persist clarification]
  D -->|Answer| B
  C -->|Allowed| E[Claim workflow]
  C -->|Restricted| F[Record denial]
  E --> G{Next action}
  G -->|Sensitive| H[Review and confirm current version]
  H --> E
  G -->|Browser| I[Issue command and record evidence]
  I --> E
  G -->|Backend| J[Execute and verify]
  J --> G
  J -->|Transient read error| K[Bounded retry]
  K --> J
  J -->|Possible write commit| L[Observe current record for reconciliation]
  G -->|Finished| M[Persist completion]
```

## Failures and recovery

The executor records a stable code and category, a safe explanation, the step and workflow IDs, and the applicable recovery decision. Categories cover ambiguity, authorization, validation, business rules, missing records, temporary connectivity, missing dependencies, concurrent changes, browser failures, verification failures, uncertain writes, and internal errors. Clarification is stored separately while it awaits an answer.

A new read step starts with up to three attempts including the initial call. Allowlisted temporary connection failures schedule a backoff starting at 400 ms with jitter and a workflow-wide limit of four automatic retries. The executor checks its lease ownership, current account permissions and cancellation before another dispatch. Known business rejections, verification errors, and writes have no automatic retry. An eligible explicit resume grants a fresh attempt within the workflow-wide limits.

The owner can resume recoverable reads or browser steps up to three times per workflow. Completed results and attempt history persist. Reversible browser work receives a fresh command ID on resume. An expired two-minute process claim marks an active write with a recorded attempt uncertain. An interrupted read can be resumed through the same claim mechanism. There is no background worker for resumption.

A stale or expired confirmation can be renewed twice per workflow. The recovery planner asks the existing planner for a read of the same product or order. The new step replaces bindings to the stale read in unfinished dependent steps. Historical results keep their existing IDs and verified status. The revised dependency graph and permissions are validated before a versioned compare-and-set update. A new canonical confirmation binds the user, action, parameters, record, version and expiry. Swapping action or target requires a new objective. Replanning currently covers stale product and order reads. The registry has no equivalent alternate strategies for these actions.

When a write may have committed, the workflow stores its attempt and stops. The reconciliation view reads the current authorized record and displays the attempted change, expected state and observed state. A matching value alone cannot identify who made the change. Stock and order writes do not have a durable per-attempt attribution receipt. Reports can expose bounded snapshots linked to the workflow and owner if such snapshots exist. An uncertain export can be reviewed in Reports, where the user can choose to download the existing report.

Cancellation records a request when an action is running. The current operation may finish and persist its verified result. Subsequent unstarted steps are skipped. A cancellation that encounters a claimed export retains the possibility of an initiated download.

## Clarification and follow-ups

The workflow stores the question, missing fields, ID, bound plan version and a 20-minute expiration. A constrained answer can supply a stock SKU, stock quantity or operation, order number, or supported report type. The server validates the response and rechecks permissions before executing the same workflow under a new plan version. A clarified stock change still requires an exact server preview and approval. Question types that need a fresh objective display that instruction.

“My last order” requires an order number because the workspace account does not identify a customer or establish ownership of a recent order. An authorized exact-order lookup opens its recorded status and failure reason. Supported follow-ups can reuse verified results from the caller’s recent workflow to change the period to last month, generate a failed-order report for the same supported filters, or reopen the previously generated report. The server checks ownership, current permissions and the verified source. The previous workflow must have been updated within an hour. Unsupported report filters require an explicit new reporting objective.

## Workflow endpoints

| Method and path | Purpose |
| --- | --- |
| `POST /api/workflows/start` | Start with an objective, context and idempotency key. Set `preview` to leave the plan pending. |
| `POST /api/workflows/plan` | Preserve the existing plan-only integration. |
| `POST /api/workflows/:id/clarify` | Continue an active question with its ID, plan version and answer. |
| `POST /api/workflows/:id/resume` | Resume eligible steps or renew confirmation using the current plan version. |
| `GET /api/workflows/:id/reconciliation` | Read the attempt and current state for an owned workflow with an uncertain write. |
| `POST /api/workflows/:id/confirm` | Approve or reject the exact active confirmation. |
| `POST /api/workflows/:id/execute` | Claim an eligible pending or approved workflow. |
| `POST /api/workflows/:id/cancel` | Close an idle workflow or request cancellation at the running workflow’s next safe boundary. |

See [Action History](action-history.md) for events and visualization.
