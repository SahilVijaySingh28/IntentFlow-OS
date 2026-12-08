# Judge demonstration

IntentFlow OS · Spectov Hackathon · SNH-WD-05 WebIntentOS

Use the production URL supplied with the submission only after hosted smoke tests. For local review, start the configured server and client and open [localhost:5173](http://localhost:5173). Sign in with the privately supplied evaluation account. All business records in the demo are synthetic. The grouped examples in Ask IntentFlow fill the objective field; they do not execute until Run objective or Preview plan is selected.

## A five-minute run

| Time | Action | What to show |
| --- | --- | --- |
| 0:00 | Open Dashboard and select **Ask IntentFlow** | The same workspace supports manual navigation and objectives. Point out that Run objective starts safe steps and Preview plan lets users inspect them first. |
| 0:35 | Run `Show all failed orders` | Orders opens with Failed selected. Use the actual matching count displayed. Repeat with `Show failed orders from the last seven days` to show scope changes. |
| 1:15 | Run `Analyze failed orders and generate a PDF report` | Watch the report open and the browser initiate a PDF download. Open Workflow Details and the timeline. Explain the reused analysis and inspect the final acknowledgments. |
| 2:15 | Open Inventory, select three products, then run `Compare these selected products` | Show the selected products in the same order and their stock/price comparison. |
| 3:00 | Open an approved disposable product, then run `Increase the stock of this product by 50 units` | Show current/proposed values, record version, and approval. Execute only on the designated disposable product. On the shared dataset, reject the preview after showing it. |
| 3:45 | Submit `Increase the stock by 50 units` without selecting a product | Enter a verified disposable SKU when asked. The same workflow continues and prepares a confirmation. |
| 4:20 | Sign out and sign in as employee. Run the same exact stock objective with a SKU | Show the missing inventory-update permission, then open Action History to see the denial. |
| 4:50 | Wrap up | Show the two benchmark figures and explain the scope and limitations. |

Role access is intentional. Manager can demonstrate the report and sensitive approval. Employee can demonstrate read-only navigation and denied writes. Administrator access is reserved for a cancellation or cross-user audit demonstration. Use private evaluation access and avoid disposable-fault demos on the shared dataset.

## Presentation outline

1. **Problem.** Show the navigation and repeated filter selections behind a typical report export.
2. **Solution.** Run one objective and show the actual workspace and downloaded result.
3. **Architecture.** Describe the local parser, optional Gemini fallback, type-checked goal schema, trusted registry, and dependency planner.
4. **Security and verification.** Show a stock preview, the current record version, and the separate authorized approval. Contrast role capabilities through the employee result.
5. **Recovery.** Use the clarification demonstration. Point to the verified retry, stale renewal, and uncertain-write evidence from disposable tests.
6. **Evidence.** The compound PDF scenario used three interactions instead of five and four internal actions instead of five. The benchmark samples and direct UI timings are available in the repository.
7. **Limits.** Describe registered action scope, bounded read-only cost search, optional provider quota, shared synthetic data, free hosting startup, and in-process recovery. Explain that missing receipt evidence remains uncertain.
8. **Close.** Open Action History and follow an event back to a workflow.

[Architecture](architecture.md) · [Current release checks](step-19-verification.md) · [Earlier authenticated screenshots](final-verification.md) · [Benchmark details](interaction-efficiency.md)
