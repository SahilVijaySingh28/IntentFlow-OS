# Customer intent execution

Customer actions run through the shared interpreter, registry, planner, confirmation engine, browser runner, and Action History. [Full action inventory](action-registry.md) · [Customer service access](customer-management.md)

## Demonstration objectives

| Objective | Verified result and workspace |
| --- | --- |
| `Show all customers` or `Show active customers` | Customer list, verified total and visible filters |
| `Find customers from Delhi` or `Show customers from Maharashtra` | City or state filter in Customers |
| `Open this customer` | Loaded detail for the active or singly selected customer |
| `Open customer <customer code>` | Exact code lookup and authorized profile |
| `Show this customer's failed orders` | Customer identity followed by order history with the failed status filter |
| `Show this customer's orders from last month` | The customer order history for the previous Asia/Kolkata calendar month |
| `Analyze this customer's purchasing activity` | Scoped metrics and the loaded activity panel |
| `Compare these selected customers` | Actual comparison for two to five customers in selection order |
| `Generate a customer activity report` | Persisted PDF-compatible snapshot and open report |
| `Update this customer: city=Pune; state=Maharashtra` | Manager or admin review, versioned update, and displayed committed profile |
| `Deactivate this customer because duplicate demonstration profile` | Admin-only approval and versioned status change |

Intent creation accepts the same profile fields as the manual form. Use explicit entries such as `Create customer: name=Disposable Buyer; email=buyer@example.test; city=Delhi; state=Delhi`. An update can set `phone=clear`. Use disposable synthetic fixtures when demonstrating writes.

## Resolution and verification

- Context captures the active customer, two to five ordered selections for comparison, and allowlisted current filters. A singular reference uses an active drawer or exactly one selected customer. If the name is ambiguous, the service returns up to five exact-name choices with code and location. A clarification answer binds only the missing customer code. The server rechecks the plan and profile access.
- An owned, recent workflow with verified results can support `Open the same customer`, `Show the same customer's orders for last month`, or a scoped report for these results. The server rechecks ownership, current permissions, freshness, and the existence of exactly one matching verified step.
- The planner resolves a customer-details prerequisite before reading history, calculating activity, or updating a record. Facts include the normalized inputs, owning account, and workflow reference time. Customer activity feeds the report action through a verified dependency. A write invalidates cached planning facts.
- Customer writes run only after approval. The server binds the review to the actor, workflow and plan version, exact input, current customer version, and expiry. After approval, execution must still be started. It checks permissions and version again and reads back the committed fields and status before issuing a browser command.
- The browser acknowledgments for profile, history, activity, and comparison require successfully loaded API data for the authenticated account. The browser and server match IDs, the requested filters or ordered comparison, and the exact displayed version and status following a write. A browser action remains pending until acknowledgment.
- A stale version can refresh the target read and require a new confirmation under the existing bounded recovery policy. A possible commit enters uncertain-write reconciliation. The runner never auto-retries a customer write. Reconciliation can look up the known ID or reserved create code and presents observed state with an unknown outcome.

The deterministic parser handles the documented customer objectives without Gemini. The provider advertises customer read goals and symbolic references. The server handles explicit customer writes and objectives containing contact information locally. The provider receives a sanitized context summary with route, selection counts, and context presence flags. It does not receive contact fields, customer selections by identifier, or raw filter text.

## Customer activity PDF

`customer_activity` requires report generation, customer history, and customer analytics permissions. A report contains one customer and one period. Its bounded snapshot includes display identity, order counts and distribution, realized and attempted values, average realized order value, and top purchased products. The report and PDF omit contact details. Current customer-data access is rechecked on historical report listing and retrieval, alongside ordinary report ownership rules. PDF export uses the existing lazy downloader. CSV export, scheduled delivery, and customer scoring are outside Step 15.
