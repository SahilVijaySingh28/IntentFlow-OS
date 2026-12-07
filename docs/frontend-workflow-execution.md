# Frontend workflow execution

Step 13 runs safe objectives from **Run objective**. **Preview plan** retains an explicit execution step. The existing authenticated browser runner continues work after the palette closes. See [workflow recovery](workflow-recovery.md) and [current Chrome verification](interaction-efficiency.md).

## Context and navigation

Ask IntentFlow captures the current React Router location, canonical filters and the current workspace's rendered detail and comparison state. Inventory selections use the existing selection store. Orders keeps its selection in the Orders workspace. A context snapshot contains record IDs, supported filter values and a reference to the latest generated report from the current tracked workflow. The server still validates every ID and protects the corresponding business APIs. Gemini receives a smaller context summary with selection counts and reference availability.

Orders, Inventory and Dashboard treat URL filters as their source of truth. The request key includes the signed-in user, router location, normalized request and refresh revision. Each page publishes readiness after React has rendered the matching response. The executor waits for that observation, checks it against the registered command and posts the result. Relative reporting windows carry an `asOf` business date in the URL so a delayed navigation uses the workflow's original calendar window.

## Browser actions

| Action | Expected state |
| --- | --- |
| `ui.navigateDashboard`, `ui.navigateOrders`, `ui.navigateInventory`, `ui.navigateReports`, `ui.navigateWorkflows`, `ui.navigateProfile` | The authorized route and its loaded workspace. |
| `ui.applyFilters` | Orders, Inventory or Dashboard with canonical filters and a matching successful response. |
| `ui.openOrderDetails`, `ui.openProductDetails` | The real authorized drawer displays the requested record. After a mutation it shows the verified version and value or a newer record version. |
| `ui.showComparison` | The Inventory comparison panel displays the exact authorized IDs in selection order. |
| `ui.openReport` | Reports displays the authorized stored snapshot. |
| `ui.downloadReport` | The browser invokes the existing PDF exporter for the displayed snapshot. |
| `ui.highlightSection` | The loaded Dashboard section scrolls into view and receives a temporary highlight. |

The browser validates action IDs, parameters, permissions and destinations before applying a command. The app shell runs steps independently of the command palette and closes the palette to expose workspace changes. The status bar links to workflow details and shows backend failures or browser verification errors. The Action History placeholder has no executable navigation command.

## Acknowledgments and continuation

- `POST /api/workflows/:id/steps/:stepId/acknowledge` accepts the server-issued command ID, plan version, status and either bounded observed state or an approved failure code.
- `POST /api/workflows/:id/steps/:stepId/claim` reserves automatic PDF initiation for one browser attempt. A claimed download remains protected across tabs and refreshes. The Reports page offers a manual Download PDF button if an attempt fails or cannot be confirmed.
- Both endpoints require workflow ownership and current permissions. Each acknowledgment matches the current command and step. A MongoDB compare-and-set update persists the result and increments counters once. Browser observations satisfy workflow ordering dependencies. Backend result references remain restricted to verified outputs of backend actions.
- After acknowledgment, remaining work re-enters the existing execution claim. Workflow state persists between the acknowledgment and the claim, so a restored tab can continue safely. A browser step cannot approve a mutation or acknowledge a backend step.
- The browser stores only the tracked workflow ID per account in session storage. Refresh resolves it through the authenticated workflow endpoint. Logout and account changes abort the runner and clear protected workspace context. Legacy browser handoffs gain a command ID when their owner reopens them.

PDF verification records generation and download initiation. Chrome automation additionally checked that a downloaded test file had a valid PDF signature. The app cannot determine the user's save location. A lost acknowledgment after a PDF claim is treated as uncertain and requires a manual retry from Reports.

## Demonstration

- On Dashboard, ask **Show failed orders from the last seven days**. Plan and execute, then check the Orders status and date selectors, the matching records and the completed workflow.
- Ask **Show all products that require restocking**. Select three results and ask **Compare these products**. Check the same product order in the comparison.
- Ask **Analyze failed orders and generate a PDF report**. Check Reports for the stored snapshot and the workflow for download initiation.
- Open a disposable product, choose **Ask about this product**, and request a stock increase. Verify the exact preview, approve, execute the approved change, then check the refreshed product and completed workflow.
- Ask **Show sales trend for the last seven days** to navigate to the loaded Dashboard section.
- Start the same read-only objective from Dashboard when comparing manual and intent interactions. Count each click, keyboard command or text entry consistently and stop when the requested records are visible. For the intent path, log palette open, objective entry, plan and execute separately. For a write, include the preview execution, approval and approved execution. Report action count, estimated cost, backend time and browser wait separately from user interactions.

In the Chrome check for failed orders over seven days, the manual path used three control operations: open Orders and make two filter selections. The intent path used four: open Ask IntentFlow, enter the objective, plan and execute. Both displayed two results. These numbers count control operations and complete selections, including a text entry as one operation.

The scoped references above are supported. Analysis restricted to an arbitrary selection of orders is outside the existing aggregate contract. Automatic crash recovery and the full Action History screen remain separate work.
