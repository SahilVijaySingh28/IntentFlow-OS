# Cross-module investigations

Analytics combines Orders, Products and Customers through `Order.customerId` and `Order.items.productId`. The order supplies recorded payments, failure codes, attempted amounts and item prices. The customer and product collections supply currently authorized profile data and current stock.

## API and permissions

| Request | Purpose |
| --- | --- |
| `POST /api/analytics/investigate` | Read-only investigation using a strict `investigationType`, `filters`, and `limit`. The default detail limit is 10 and maximum is 20. |
| `GET /api/analytics/product-performance` | Product performance with the same approved filters as query parameters. |
| `GET /api/analytics/customer-segments` | Customer segments with the same approved filters as query parameters. |
| `GET /api/analytics/period-comparison` | Period comparison with the same approved scope as query parameters. Use the POST endpoint for a nested independent comparison period. |
| `GET /api/analytics/results/:reference` | Retrieve an owned, verified analytical workflow step by opaque resource reference. |

All paths require analytics and Orders read permissions. Inventory impact, product ranking, customer-failure product associations, and period product comparisons also require Inventory access. Customer investigation and segmentation require Customer read, customer order history and customer activity permissions. Typed filters for related profiles add the same underlying data requirements. Unauthorized compound requests are denied as a whole. Responses and exports omit contact and cost fields.

Reporting scope supports presets and bounded custom dates. Investigations accept only applicable filters from status, failure code, payment status and method, customer/product ID, city/state, profile status, product category, order amount bounds, ranked metric, stock classification, and segment thresholds. Unknown fields, invalid identifiers, unsupported combinations and arbitrary expressions are rejected by the server contract.

## Workflows

The Step 16 goals are `investigate_order_failures`, `analyze_inventory_impact`, `investigate_customer_failures`, `analyze_product_performance`, `inspect_customer_segments`, `compare_business_periods`, and `cross_module_investigation`. They accept an allowlisted typed query. `generate_report` can bind a compatible verified analysis. Gemini can interpret supported parameters, while all calculations use registered deterministic actions.

`analytics.investigateFailures`, `analytics.analyzeInventoryImpact`, `analytics.customerFailureAnalysis`, `analytics.productPerformance`, `analytics.customerSegments`, `analytics.comparePeriods`, and `analytics.crossModuleInvestigation` each provide an `analytical_investigation` fact for their supported query type. Fact identity uses the owner, canonical filters and type, bounded result limit and workflow reference time. The planner and executor recheck current permissions and invalidate reusable planning facts at write boundaries. Read failures use the existing bounded transient recovery policy.

```mermaid
flowchart LR
  A["Insufficient-stock failures with customers and current inventory"] --> G["Typed cross-module query and report goal"]
  G --> P["Shared workflow planner"]
  P --> S["analytics.crossModuleInvestigation"]
  S --> O["Order attempts and distinct associated records"]
  S --> I["Current inventory and authorized customer projections"]
  O --> V["Verified query, period, metrics and completeness"]
  I --> V
  V --> R["reports.generate reads the owned verified result"]
  V --> UI["ui.openInvestigation waits for the loaded result"]
  R --> W["Open Reports and claim PDF or CSV download"]
  UI --> H["Authenticated browser acknowledgments and Action History"]
  W --> H
```

The `ui.navigateAnalytics` command opens the default workspace. `ui.openInvestigation` opens a verified result and waits for the actual authorized API response. The browser and server check the result reference before recording the acknowledgment. The acknowledgment describes displayed state and never creates a backend fact.

Use `Show which of these products require restocking` after a verified investigation with a product association or ranking. The server checks that the prior workflow belongs to the current account and is recent, preserves its analytical scope, and reads current stock for that same query. An explicit `Export this investigation as CSV` can reuse a recent verified result. A manual live view supplies the current query for a fresh, independently authorized run. Missing compatible references require clarification.

Orders link by exact ID, and available failure-category links preserve representable filters. Products and customers link to their existing detail views. Where related filters cannot be reproduced by a destination workspace, the analytical result retains the exact scope and uses individual record links.
