# IntentFlow OS architecture gap analysis

## Step 16 update

Step 16 was developed on `feature/extended-intentflow` after the locally reviewed Step 15 checkpoint `0ba83a9`. The Step 15 matrix below records the prior state and the following rows capture the changes in scope.

| Capability | Step 16 status | Implementation and remaining scope |
| --- | --- | --- |
| Advanced order, product, customer and inventory analysis | Complete | Seven typed investigations combine authorized business relationships using bounded MongoDB aggregation. Current inventory context and recorded associations are explicit. |
| Period comparison and segmentation | Complete | Two-period comparisons, explicit rate changes, and overlapping deterministic segments. Predictive customer scoring and historical stock remain outside the current data model. |
| Investigation workspace and drill-down | Complete | `/analytics`, actual result tables and charts, ready-state verification, and exact related record links. |
| Analytical reports and CSV | Complete | Seven new report types, owned verified analysis reuse, PDF/CSV export and current authorization on historical reports. Report scheduling and workflow-efficiency report generation remain deferred. |
| Cross-module goals and scoped follow-up | Implemented but limited | Seven structured analytical goals plus verified restocking and CSV references. General conditional objectives and conversational context are scheduled for Step 17. |
| Planner and optimization | Implemented but limited | The existing planner reused one investigation for each measured compound report. Replacing the planning algorithm is a later stage. |
| Public deployment | Not implemented | Hosting setup and previous readiness checks remain documented. |

[Step 16 verification](step-16-verification.md) · [Advanced analytics](advanced-analytics.md) · [Cross-module workflows](cross-module-investigations.md) · [Reporting](advanced-reporting.md)

## Baseline and scope

At the start of Step 15, the worktree was clean on `main` at `889d71b`, two local commits ahead of `origin/main`. Step 14's release and documentation were `9f9944e` and `889d71b`. The Step 13 checkpoint was `847c1d3`.

| Check | Verified Step 14 baseline |
| --- | --- |
| Default backend | 129 passed, 19 isolated tests skipped |
| Isolated MongoDB backend | 148 passed |
| Frontend | 36 passed |
| Lint, build, and audits | Passed. Both dependency audits reported zero vulnerabilities. |
| Production bundle | 408.77 kB initial JavaScript and 486.19 kB largest Dashboard chunk |
| Browser and deployment | Local production-build Chrome verification passed. Public hosting and hosted verification were pending. |

The baseline had a populated Customer model, contact and linked-order permissions, and dashboard customer aggregates. The customer workspace, customer API, writes, customer context, workflow handlers, and customer report generation were absent. The Report model already accepted `customer_activity`, while the generator excluded it. The Step 14 browser observations and source evidence remain in [final-verification.md](final-verification.md). The full Step 15 action, fact, command, and goal inventory is in [action-registry.md](action-registry.md).

## Feature matrix

The status column describes the Step 15 worktree. Verification distinguishes automated coverage from authenticated Chrome or hosted checks. “Complete” means the previously defined application behavior is implemented and verified at the stated scope.

### Business capabilities

| Capability and intended behavior | Status | Implementation and API | Frontend and intent coverage | Verification, remaining work and stage |
| --- | --- | --- | --- | --- |
| Dashboard. Period-based operations overview with real data. | Implemented but limited | `analytics.service.js`, `dashboard.service.js`, `GET /api/dashboard/overview`. | Dashboard charts, summary cards, and current versus historical customer counts. Sales, order failures, and section navigation have intent paths. | Existing tests and Chrome. Customer revenue ranking and customer-specific dashboard drill-down are deferred to Step 16. |
| Orders. Search, inspect, analyze, and safely update order state. | Implemented but limited | `order.service.js`, `order.routes.js`, list, get, status and cancellation API under `/api/orders`. | Orders filters, detail, transitions, and order failure explanations. Order scope, status changes, cancellation and analyses have registered goals. | Isolated tests and Chrome. Refunds and external fulfillment are outside the current scope. |
| Inventory. Browse stock, inspect products and adjust quantities. | Implemented but limited | `product.service.js`, `product.routes.js`, list, get, stock and compare under `/api/products`. | Inventory table, detail and stock review. Intent covers inspection, restocking filters and confirmed stock updates. | Isolated tests and Chrome. Supplier and procurement operations are deferred. |
| Customers. Manage profiles and preserve historical relationships. | Complete | `customer.service.js`, `customerMetrics.js`, `customer.routes.js`, eight routes under `/api/customers`. | Customers list, filters, detail, role-gated write forms, related orders, activity, and ordered comparison. Eight typed goals and five customer-specific frontend IDs. | Isolated API, role and workflow tests, frontend tests and authenticated Chrome. Broader segmentation and cross-module investigation belong to Step 16. |
| Product comparison. Compare two to five selected products. | Complete | `compareProducts` in `product.service.js`, `POST /api/products/compare`. | Inventory comparison, selected-product intent, optional comparison report. | Existing unit and isolated tests and authenticated Chrome. |
| Customer comparison. Compare objective purchase metrics and ties. | Complete | Batched `compareCustomers` and `customerMetrics`, `POST /api/customers/compare`. | Ordered selection, comparison panel, and verified comparison intent. | Isolated service, frontend verifier and Chrome tests. Category comparisons and cross-customer cohort analytics are deferred. |
| Reports. Create authorized, persisted business summaries and export. | Implemented but limited | `report.service.js`, `report.policy.js`, `POST /api/reports/generate`, `GET /api/reports`, `GET /api/reports/:id`. | Reports workspace, explicit intent creation, PDF download, and customer activity report. | Isolated authorization and snapshot tests, local Chrome and downloaded PDF. CSV, workflow-efficiency reports, scheduling and cross-module reports remain deferred. |
| Business payments, refunds, fulfillment and CRM outreach. | Intentionally out of scope | Current synthetic models represent recorded business facts. | Recorded payment/fulfillment fields appear where relevant. No transaction or outreach workflows. | Production integrations require separate product scope. |

### Intelligence and execution

| Capability and intended behavior | Status | Implementation and API | Frontend and intent coverage | Verification, remaining work and stage |
| --- | --- | --- | --- | --- |
| Local interpreter. Convert supported language to typed goals. | Implemented but limited | `localIntentParser.js`, `customerIntent.js`, `POST /api/intents/interpret`, workflow plan/start. | Ask IntentFlow supports the documented local phrases and clarification conditions. | Parser tests, isolated workflow tests and Chrome. Unsupported paraphrases and missing facts may require clarification. |
| Gemini. Optional structured fallback with scoped context. | Implemented but limited | `geminiInterpreter.js`, `intentInterpreter.js`, same intent/workflow endpoints. | Strict goals, sanitized context and local fallback. Customer contact prompts and writes stay local. | Controlled provider tests and live configured sales smoke. Availability is provider-dependent. Improve authorized compound interpretation after Step 15. |
| Multiple objectives. Plan compatible ordered and compound goals. | Implemented but limited | `localIntentParser.js`, `workflowPlanner.js`, `executionPolicy.js`, workflow plan/start. | Several conjunction and sequencing patterns. Sensitive confirmation and persistent report policy apply. | Planner tests and Chrome compound reports. Improve general multi-constraint reasoning in Step 16. |
| Context and selection. Resolve visible identities and filters. | Implemented but limited | `contextResolver.js`, `intentValidator.js`, browser `contextStore.js`, workflow start and interpret. | Orders, Inventory, Customers, report references and selected filters. Account-scoped customer selections are bounded. | Parser, context, role, verifier and Chrome tests. No unrestricted access to other browser tabs or page content. |
| Follow-ups. Reuse verified, authorized prior results. | Implemented but limited | `workflowReferences.js` in workflow plan/start. | Selected phrases reuse recent owned order, report and customer workflows. | Isolated scenarios and verified underlying steps. Broader chained follow-ups are future work. |
| Goal resolution. Map allowed goals to declared outcomes. | Complete | `intentSchemas.js`, `goalResolver.js`, `/api/intents/capabilities` lists the registered actions. | 23 structured goal types cover available intent entry points. | Unit and isolated workflow coverage. Each new goal still requires explicit schema, policy and outcome mapping. |
| Parameterized facts. Reuse facts scoped by owner, inputs and reference time. | Complete | `factStore.js`, `workflowValidator.js`, `stateVerifier.js`. | Workflow details show dependencies and verified outputs. | Planner, compound report, and customer tests. Facts from different customers or periods have distinct identities. |
| Dynamic planning. Supply dependencies through registered actions and rank plans. | Implemented but limited | `workflowPlanner.js`, action registry, workflow plan/start. | Preview and automatic execution through the same planner. | Planner and isolated tests, multi-step Chrome workflows. Search, depth, step count and costs are bounded. |
| Optimization. Elide compatible duplicate reads. | Implemented but limited | `workflowPlanner.js`, `factStore.js`. | Metrics show reused facts, planned work and completion. | Tests and the Step 14 failed-order report benchmark. Costs are heuristics. Broader measured planning optimization is future work. |
| Backend dispatch. Invoke versioned workflow steps against services. | Complete | `executionEngine.js`, `POST /api/workflows/:id/execute`. | Existing workflow controls and automatic read mode. | Isolated, concurrent-claim and browser coverage. |
| Frontend dispatch. Run allowlisted navigation, filtering, detail, compare and export. | Complete | `browserCommands.js`, `uiActions.js`, `workflowCommands.js`, step claim and acknowledgment endpoints. | An authenticated shell owns a single runner. Customers uses the same protocol. | Automated browser contracts and authenticated Chrome. Commands target app workspaces. |
| Permission enforcement. Reload account permissions and check resources and actions. | Complete | `authenticate.js`, `authorize.js`, `permissionEngine.js`, service policies. | Permission-aware controls and recovery. | Auth, RBAC, Customer, report-ownership and isolated tests, all three roles in Chrome. |
| Confirmation. Review exact proposed state before a sensitive write. | Complete | `confirmationEngine.js`, `POST /api/workflows/:id/confirm`. | Version-bound approval for inventory, order and customer writes. | Isolated tests and Chrome. Approval and workflow execution remain distinct operations. |
| State verification. Prove backend result scope and actual loaded UI state. | Complete | `stateVerifier.js`, `browserCommands.js`, `uiStateVerifier.js`, browser acknowledgment. | Verified data and browser evidence in workflow history. | Isolated and Chrome tests. PDF browser evidence confirms initiation. |
| Retry. Bound temporary read and eligible browser retries. | Complete | `executionErrors.js`, `executionEngine.js`, `browserWorkflow.service.js`, workflow resume. | Supported workflows expose resume and recorded attempts. | Isolated fault injection and Chrome recovery evidence. Durable effects require reconciliation where applicable. |
| Recovery and replanning. Preserve verified work and refresh stale review. | Implemented but limited | `workflowRecovery.js`, `workflow.service.js`, `POST /api/workflows/:id/resume`. | Refresh confirmation and retry eligible failed steps. New customer lookups can renew a stale target. | Isolated races and Chrome stock recovery. Future steps can broaden dependency-aware recovery and fault testing. |
| Cancellation. Stop at a safe boundary. | Complete | `POST /api/workflows/:id/cancel`, `executionEngine.js`. | Workflow cancellation from preview, history and eligible active states. | Isolated cancellation and claim tests. Completed business changes are retained. |
| Crash recovery. Fence concurrent execution and resume safe unfinished work. | Implemented but limited | `executionEngine.js`, workflow lease and version, workflow get/resume. | Workflow history conveys interruption and next action. | Isolated expired-lease tests. Shared background workers and outbox processing are deferred. |
| Uncertain writes. Surface a possible commit and inspect observed state. | Implemented but limited | `GET /api/workflows/:id/reconciliation`, `workflow.service.js`, write-attempt receipts. | Inspect product, order, customer or report state without replay. | Isolated failures and Chrome stock reconciliation. Observation alone cannot prove attribution. Atomic audit/outbox and durable attempt receipts are future work. |

### Workspace and release

| Capability and intended behavior | Status | Implementation and API | Frontend and intent coverage | Verification, remaining work and stage |
| --- | --- | --- | --- | --- |
| Command palette. Keyboard-accessible objective entry and results. | Complete | `IntentCommandBar.jsx`, `WorkflowPanel.jsx`, intent and workflow endpoints. | Ask IntentFlow, Ctrl+K, run, preview, clarification, confirmation. | Frontend and Chrome coverage. |
| Automatic execution. Run supported reads and explicit report generation. | Complete | `POST /api/workflows/start`, `executionPolicy.js`. | State-aware automatic reads and trusted browser navigation. Sensitive writes pause for approval. | Isolated and Chrome execution, including customer context. |
| Workflow preview and progress. Make planned and observed work visible. | Complete | Workflow plan, start, detail and browser endpoints. | Plan, progress strip, graphs, timeline, verified step outputs and errors. | Frontend tests and authenticated Chrome. |
| Workflow history. Retrieve allowed persisted workflows and results. | Complete | `GET /api/workflows`, `GET /api/workflows/:id`, owner and admin permissions. | Workflows supports history, graph and timeline. | Isolated ownership and Chrome checks. |
| Action History. Browse sanitized business and workflow events. | Complete | `audit.service.js`, `auditSummary.js`, `GET /api/audit`. | Action History filters, event drawer and workflow links. | Existing tests and Chrome. Customer audit fields and contact omission covered by isolated tests. |
| Interaction measurements and benchmarks. Compare manual and intent effort. | Implemented but limited | Workflow metrics and [interaction-efficiency.md](interaction-efficiency.md). | Displays action counts, heuristic costs and execution timings. | Step 14 controlled benchmark is recorded. Customer multi-run benchmarks remain future work. |
| Saved workflows. Name, manage and invoke reusable templates. | Not implemented | Workflow records are execution history. There is no template collection or API. | No template workspace or goal. | Later roadmap stage. |
| Native voice input. Enter objectives using microphone or speech recognition. | Not implemented | No speech service or application-owned microphone integration. | Typed objectives and OS/browser dictation where available. | Later roadmap stage. |
| Undo. Explicitly reverse appropriate committed writes. | Not implemented | Confirmation, cancel and reconciliation use existing workflow routes. There is no general inverse-action endpoint. | No undo control. Status reversal is an independently authorized change. | Design per-action compensations in a later stage. |
| Production configuration and environment validation. Prepare safe runtime configuration. | Complete | Verified Express environment schema, Vercel SPA rewrites, Render service manifest, and [.env.example](../server/.env.example). | Production client build and API URL configuration available. | Local production-mode and Atlas read-only checks. Current environment stays private. |
| Hosting readiness. Validate prepared setup end to end. | Implemented but limited | [deployment.md](deployment.md), build scripts, valid local health/readiness behavior. | Local production frontend and API integration verified. | Hosted proxy, TLS, cold start and Atlas connectivity require hosted smoke checks after authorization. |
| Public deployment and hosted verification. Publish and validate the public app. | Not implemented | Existing hosting configuration is prepared. | No public app or API check has been completed. | User-controlled release decision after Step 15. |

## Contract differences and next stage

- Step 14 had 15 structured goal types despite the older roadmap counting 13. Step 15 retains those 15 and registers eight additional customer goals.
- Customer-related placeholder behavior was replaced with an authenticated workspace and service layer. The existing `customer_activity` enum value now has a real generator and a verified report path.
- The browser contract independently verifies order page loads, workspace filters, comparison order and the committed profile version. Empty filter objects are normalized after persistence so unfiltered list workflows continue correctly.
- The existing `workflow_efficiency` Report enum remains outside the generation schema. Some legacy report schemas admit CSV, while the UI exports PDF only. The three internal inventory/analytics actions have handlers and verification, but current natural-language goals use other outcomes. Action History is a manual workspace. These are declared availability boundaries for future work.
- Keep `889d71b` as the known Step 14 submission checkpoint. After reviewing Step 15, use a separate development branch for Step 16. The next stage covers cross-module investigations, customer and sales analytics, and expanded reporting.
# Step 17 update

Advanced intent semantics now cover bounded exclusions, explicit ordering, ranked result selection, one-time product stock conditions, recent-result date refinements, pending stock corrections and multi-stage stock clarification. General Boolean query trees, arbitrary condition fields, else branches, continuous monitoring, broad conversational corrections and autonomous planning remain gaps. Step 18 planning algorithms and deployment remain pending.
# Step 18 in-progress update (December 8, 2026)

Step 16 and partial Step 17 work was preserved in local checkpoint `038d9e9` on `feature/extended-intentflow`. Current uncommitted Step 18 work adds bounded nested typed filters, exact cost search for eligible multi-goal read segments with an honest fallback, an atomic product-record receipt for workflow stock changes and receipt-based expired-claim recovery, and authenticated workflow progress streaming with polling fallback. See `advanced-workflow-planning.md`, `durable-execution.md`, and `live-execution-progress.md` for actual guarantees.

Step 18 remains incomplete. The full result-selector set and authenticated browser demonstrations remain open. Completed single-goal corrections create a separate plan and preserve historical mutations. Authorized report titles now resolve or ask for a report number, atomic receipts cover stock, order, customer and report writes with bounded claim recovery, and later dependency-ready reads run in bounded batches. Do not describe current read-plan search as globally optimal for conditional or mutating workflows, or record receipts as universal exactly-once execution.
