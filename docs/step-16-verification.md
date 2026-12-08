# Step 16 completion report

**Verified December 7, 2026** · Windows, Node.js 22.17.1, production-built React SPA in Chrome, Express in production mode for browser checks, and disposable loopback MongoDB for mutations.

## Scope and checkpoint

Step 16 added seven typed investigations, a dedicated Business Analytics workspace, seven analytical report types, verified result reuse, and bounded PDF and CSV exports. The shared planner, confirmation engine and browser runner remain the execution paths. The repository now registers 51 actions, including 31 backend and 20 frontend IDs, and 30 structured intent goals.

Step 15 was reviewed and checkpointed locally as `0ba83a9` on `feature/extended-intentflow` before Step 16 edits. The Step 15 checkpoint covered 71 existing changes. The secret scan checked those changed paths against private configuration values and common credential signatures and found no matching file. The local submission branch `main` still points to the verified Step 14 commit `889d71b`.

The starting implementation already had dashboard period summaries, realized sales and item-level merchandise sales, recorded failure distributions, product comparison, transactional customer history and customer activity. The previous efficiency benchmark demonstrated verified failure-analysis reuse for one report. Step 16 extends these contracts through cross-module filters, investigation tables, additional historical comparisons, current-stock associations, shared analytical output facts, and stored report provenance.

| Implementation detail | Reference |
| --- | --- |
| Service functions, investigation types, recognized dates and money, and historical versus current data | [Advanced analytics](advanced-analytics.md) |
| MongoDB aggregation and prevention of repeated order totals | [Query and consistency limits](advanced-analytics.md#query-and-consistency-limits) |
| Segmentation rules and overlaps | [Segmentation](advanced-analytics.md#segmentation) |
| Endpoints, filter validation, permissions, result references, workspace and drill-down | [Cross-module investigations](cross-module-investigations.md) |
| Actual action IDs, goal types, planner dependencies and browser verification | [Action registry](action-registry.md#step-16-analytics-actions) |
| Expanded report types, PDF and CSV, snapshot provenance and export authorization | [Advanced reporting](advanced-reporting.md) |
| Remaining architectural gaps and next stage | [Project gap analysis](project-gap-analysis.md#step-16-update) |

## Automated verification

| Check | Step 15 baseline | Step 16 |
| --- | --- | --- |
| Backend `npm test` | 141 passed and 30 isolated cases skipped | **153 passed** and 38 isolated cases skipped |
| Isolated backend using `STEP11_TEST_MONGODB_URI` | 171 passed | **191 passed** |
| Frontend `npm run test` | 43 passed | **49 passed** |
| Frontend `npm run lint`, `npm run build` | Passed | Passed |
| `npm audit` in both packages | Zero vulnerabilities reported | Zero vulnerabilities reported |
| `npm run db:check` and `npm run db:inspect` | Passed | Passed |
| `git diff --check` | Passed | Passed |

The new isolated fixtures proved that a repeated product line contributes all its quantities and historical item value while counting once toward that product's order frequency. A multi-item failure counted once toward attempted order value and the denominator. Independent fixtures covered an empty denominator, customer suppression, stock changes after a stored report, rejection of incompatible snapshot reuse, and rescoping from an authorized result. Tests also covered CSV escaping and formula protection, stale browser responses, and verification of the loaded result reference.

The production build keeps Analytics lazy as a 15.46 kB workspace chunk. The initial JavaScript chunk is 424.61 kB and the shared chart chunk is 422.68 kB. The Step 15 initial bundle was 415.67 kB. Both builds finished without a chunk-size warning. Existing isolated inventory and order operations still emit an upstream Mongoose warning about the older `new` option.

Live Gemini was enabled. The synthetic probe `Give me a month-to-date overview of revenue` returned `analyze_sales` with `range=this_month` through the current interpreter on the first attempt. Customer contact details were excluded from the probe. Chrome and integration tests ran with Gemini disabled to verify the deterministic path.

## Authenticated Chrome

| Scenario | Sanitized result |
| --- | --- |
| A. Failure analysis | The last-month view showed 16 failed orders. An independent fixture query returned the same 16. Recorded-category counts summed to 16. |
| B. Inventory impact | Insufficient-stock failures involved seven associated products. Three currently needed restocking. Displayed stock and classifications matched Product records. The URL restored after reload. |
| C. Customer investigation | Payment-timeout analysis showed seven affected customers. A related customer profile opened and loaded the existing order-history view. |
| D. Product performance | The top product had 27,705,820 paise in realized merchandise sales. Recomputing from stored line prices matched this result. A disposable edit to the current product price did not change the historical ranking value. |
| E. Customer segments | The fixture had 16 customers with at least two qualifying orders and 40 with failed-order history. The displayed returning segment contained customers meeting the documented rule. |
| F. Compound investigation | The report reused the verified analysis and persisted a scoped report. The browser displayed both workspaces, completed their acknowledgments and downloaded the PDF. The workflow audit events persisted. |
| G. Follow-up | The prior verified insufficient-stock query and period remained in scope. The follow-up showed only associated products with current low or zero stock. |
| H. Roles | Manager and admin accessed their authorized investigations. Employee could use permitted analysis, while customer-specific API and intent operations were denied. The browser captured zero uncaught errors. |
| I. CSV | Chrome downloaded a 4,834-byte CSV from the verified result. The source reference matched, the file identified monetary units, and the individual associated-products export contained three data rows with the expected header. |

The compound and period PDFs from the final browser run were 39,048 and 42,644 bytes. Both contained two pages. Visual inspection checked the headings, table continuation, readable margins, and page footers. The unchanged Step 14 and Step 15 scenario sets were rerun against Step 16. Authentication, the dashboard, Orders, Inventory, product comparison, Customers, customer comparison, legacy PDF generation, confirmation, clarification, retries, reload recovery, workflow history, and Action History passed.

## Interaction and planning measurements

The manual and intent paths began on the same authorized Analytics screen. The saved report scope, metrics, and tables matched for each scenario. Two trials per mode in each round were timed through download capture.

| Workflow | Manual interactions and final-run timings | Intent interactions and final-run timings | Plan and fact reuse |
| --- | --- | --- | --- |
| Failure, customer and inventory investigation with PDF | 8 interactions. 480 ms and 380 ms. | 3 interactions. 519 ms and 419 ms. | 6 candidate actions, 5 scheduled, 1 reused fact, estimated cost 17 → 12. |
| Current against previous business period with PDF | 7 interactions. 334 ms and 361 ms. | 3 interactions. 469 ms and 418 ms. | 6 candidate actions, 5 scheduled, 1 reused fact, estimated cost 15 → 11. |

The intent path required fewer interactions. The manual path had the lower median latency in both controlled runs. These are local measurements. Reused facts represent compatible work observed during planning, and estimated cost is a planner metric. [Both benchmark rounds](interaction-efficiency.md#step-16-compound-measurements)

## Data and next checkpoint

Atlas inspection returned **3 users, 50 products, 40 customers, 300 orders, 86 workflows, 969 action logs, and 9 reports**. It reported zero orphaned customer or product references and zero future order timestamps in the checked fields. Atlas was inspected read-only. The synthetic Chrome fixture and backend tests used separate loopback databases. The final fixture inspection found no remaining Step 16 databases, and the temporary MongoDB process was stopped.

Public deployment remains pending. Step 16 is uncommitted on `feature/extended-intentflow`. After review, the recommended local checkpoint message is `feat: implement advanced analytics and cross-module investigation workflows`. Step 17 covers advanced interpretation, conditional objectives, conversational context and multi-stage clarification. Historical stock, predictive analysis and workflow-efficiency report generation remain outside Step 16.

## Files

| Area | Added | Modified |
| --- | --- | --- |
| Server | [server/src/actions/investigation.actions.js](../server/src/actions/investigation.actions.js), [server/src/engine/investigation.integration.test.js](../server/src/engine/investigation.integration.test.js), [server/src/engine/investigationIntent.js](../server/src/engine/investigationIntent.js), [server/src/engine/investigationIntent.test.js](../server/src/engine/investigationIntent.test.js), [server/src/policies/investigation.policy.js](../server/src/policies/investigation.policy.js), [server/src/routes/analytics.routes.js](../server/src/routes/analytics.routes.js), [server/src/services/advancedReport.service.js](../server/src/services/advancedReport.service.js), [server/src/services/investigation.service.js](../server/src/services/investigation.service.js), [server/src/services/investigationAggregations.js](../server/src/services/investigationAggregations.js), [server/src/services/orderInvestigations.js](../server/src/services/orderInvestigations.js), [server/src/services/performanceInvestigations.js](../server/src/services/performanceInvestigations.js), [server/src/services/segmentInvestigations.js](../server/src/services/segmentInvestigations.js), [server/src/utils/analyticsCsv.js](../server/src/utils/analyticsCsv.js), [server/src/utils/analyticsCsv.test.js](../server/src/utils/analyticsCsv.test.js), [server/src/validators/investigation.validators.js](../server/src/validators/investigation.validators.js) | [server/src/actions/all.actions.js](../server/src/actions/all.actions.js), [server/src/app.js](../server/src/app.js), [server/src/constants/businessStatuses.js](../server/src/constants/businessStatuses.js), [server/src/controllers/report.controller.js](../server/src/controllers/report.controller.js), [server/src/engine/browserCommands.js](../server/src/engine/browserCommands.js), [server/src/engine/contextResolver.js](../server/src/engine/contextResolver.js), [server/src/engine/executionPolicy.js](../server/src/engine/executionPolicy.js), [server/src/engine/geminiInterpreter.js](../server/src/engine/geminiInterpreter.js), [server/src/engine/goalResolver.js](../server/src/engine/goalResolver.js), [server/src/engine/intentSchemas.js](../server/src/engine/intentSchemas.js), [server/src/engine/intentValidator.js](../server/src/engine/intentValidator.js), [server/src/engine/localIntentParser.js](../server/src/engine/localIntentParser.js), [server/src/engine/permissionEngine.js](../server/src/engine/permissionEngine.js), [server/src/engine/stateVerifier.js](../server/src/engine/stateVerifier.js), [server/src/engine/workflowPlanner.js](../server/src/engine/workflowPlanner.js), [server/src/policies/report.policy.js](../server/src/policies/report.policy.js), [server/src/routes/report.routes.js](../server/src/routes/report.routes.js), [server/src/services/analytics.service.js](../server/src/services/analytics.service.js), [server/src/services/browserWorkflow.service.js](../server/src/services/browserWorkflow.service.js), [server/src/services/report.service.js](../server/src/services/report.service.js), [server/src/services/workflowReferences.js](../server/src/services/workflowReferences.js), [server/src/validators/report.validators.js](../server/src/validators/report.validators.js), [server/src/validators/workflow.validators.js](../server/src/validators/workflow.validators.js) |
| Client | [client/src/components/analytics/InvestigationResult.jsx](../client/src/components/analytics/InvestigationResult.jsx), [client/src/engine/investigationBrowser.test.js](../client/src/engine/investigationBrowser.test.js), [client/src/engine/investigationRoutes.js](../client/src/engine/investigationRoutes.js), [client/src/pages/Analytics.jsx](../client/src/pages/Analytics.jsx), [client/src/pages/Analytics.test.jsx](../client/src/pages/Analytics.test.jsx), [client/src/services/investigation.service.js](../client/src/services/investigation.service.js) | [client/src/components/intent/WorkflowPanel.jsx](../client/src/components/intent/WorkflowPanel.jsx), [client/src/components/layout/AppLayout.jsx](../client/src/components/layout/AppLayout.jsx), [client/src/constants/navigation.js](../client/src/constants/navigation.js), [client/src/engine/uiActions.js](../client/src/engine/uiActions.js), [client/src/engine/uiStateVerifier.js](../client/src/engine/uiStateVerifier.js), [client/src/engine/workflowCommands.js](../client/src/engine/workflowCommands.js), [client/src/engine/workspaceRoutes.js](../client/src/engine/workspaceRoutes.js), [client/src/pages/Reports.jsx](../client/src/pages/Reports.jsx), [client/src/routes/AppRoutes.jsx](../client/src/routes/AppRoutes.jsx), [client/src/stores/contextStore.js](../client/src/stores/contextStore.js), [client/src/utils/reportExport.js](../client/src/utils/reportExport.js) |
| Documentation | [docs/advanced-analytics.md](../docs/advanced-analytics.md), [docs/advanced-reporting.md](../docs/advanced-reporting.md), [docs/cross-module-investigations.md](../docs/cross-module-investigations.md), [docs/step-16-verification.md](../docs/step-16-verification.md) | [README.md](../README.md), [docs/action-registry.md](../docs/action-registry.md), [docs/business-capabilities.md](../docs/business-capabilities.md), [docs/interaction-efficiency.md](../docs/interaction-efficiency.md), [docs/project-gap-analysis.md](../docs/project-gap-analysis.md) |
