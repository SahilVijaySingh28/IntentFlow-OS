# Action registry

The final registry has **29 action IDs**, including **16 backend actions** and **13 frontend IDs**. The client dispatches those same 13 frontend IDs through the shared browser protocol. Each registered action has a business handler or a browser dispatch case and a verification rule. Three registered read actions provide internal capabilities outside the current natural-language goal list.

| Action | Operation and parameters | Permissions | Target | Confirmation | Automatic retry | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| `orders.list` | Retrieve filtered orders. Optional bounded filters, sort and pagination. Custom dates need start and end. | `orders:read` | Backend | — | Transient reads only | Validated result and scope |
| `orders.get` | Retrieve order details. Exactly one of order ID or order number. | `orders:read` | Backend | — | Transient reads only | Validated result and scope |
| `orders.analyzeFailures` | Analyze order failures. Date range and optional failure code. | `orders:read` | Backend | — | Transient reads only | Validated result and scope |
| `orders.updateStatus` | Update order status. Order ID, requested status, expected version. | `orders:update` | Backend | Yes | — | Verified database read-back |
| `orders.cancel` | Cancel order. Order ID, reason, expected version. | `orders:cancel` | Backend | Yes | — | Verified database read-back |
| `inventory.list` | Retrieve inventory. Optional bounded search, stock or product filters, sort and pagination. | `inventory:read` | Backend | — | Transient reads only | Validated result and scope |
| `inventory.get` | Retrieve product details. Exactly one of product ID or SKU. | `inventory:read` | Backend | — | Transient reads only | Validated result and scope |
| `inventory.lowStock` | Find restocking inventory (registered internal read). Stock classification and optional category. | `inventory:read` | Backend | — | Transient reads only | Validated result and scope |
| `inventory.compare` | Compare selected products. Two to five distinct product IDs. | `inventory:read`, `inventory:compare` | Backend | — | Transient reads only | Validated result and scope |
| `inventory.updateStock` | Update product stock. Product ID, operation, whole units, expected version and reason. | `inventory:update` | Backend | Yes | — | Verified database read-back |
| `analytics.salesSummary` | Calculate sales summary. Date range. Custom dates need start and end. | `analytics:read`, `orders:read` | Backend | — | Transient reads only | Validated result and scope |
| `analytics.compareSales` | Compare sales periods. Current preset and previous preset. Previous defaults to last month. | `analytics:read`, `orders:read` | Backend | — | Transient reads only | Validated result and scope |
| `analytics.orderSummary` | Summarize orders (registered internal read). Date range. Custom dates need start and end. | `orders:read` | Backend | — | Transient reads only | Validated result and scope |
| `analytics.inventorySummary` | Summarize inventory (registered internal read). No parameters. | `inventory:read` | Backend | — | Transient reads only | Validated result and scope |
| `reports.generate` | Generate authorized report. Requires the report type, format, and type-specific filters. The planner can bind verified analysis. | `reports:generate`, `reports:read_own` plus underlying data permission | Backend | — | — | Verified database read-back |
| `reports.get` | Retrieve authorized report. Report ID. | `reports:read_own` | Backend | — | Transient reads only | Validated result and scope |
| `ui.navigateDashboard` | Open dashboard workspace. Fixed dashboard route with supported filters where available. | `dashboard:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.navigateOrders` | Open orders workspace. Fixed orders route with supported filters where available. | `orders:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.navigateInventory` | Open inventory workspace. Fixed inventory route with supported filters where available. | `inventory:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.navigateReports` | Open reports workspace. Fixed reports route with supported filters where available. | `reports:read_own` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.navigateWorkflows` | Open workflows workspace. Fixed workflows route with supported filters where available. | `workflows:read_own` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.navigateProfile` | Open profile workspace. Fixed profile route with supported filters where available. | `dashboard:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.applyFilters` | Apply workspace filters. Approved route and valid filters for that route. | Route-specific access | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.openOrderDetails` | Open order details. Requires the order ID and the expected state when displaying a mutation. | `orders:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.openProductDetails` | Open product details. Requires the product ID and the expected version and stock when applicable. | `inventory:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.showComparison` | Show product comparison. Two to five distinct product IDs. | `inventory:read`, `inventory:compare` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.openReport` | Open report. Report ID. | `reports:read_own` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.highlightSection` | Highlight dashboard section. Known dashboard section and optional date filters. | `dashboard:read` | Browser | — | — | Ready workspace and matching authenticated acknowledgment |
| `ui.downloadReport` | Download report. Report ID and a separate browser export claim. | `reports:download`, `reports:read_own` | Browser | — | — | Owned report, one claim, download initiated |

## Supported intent goals

`inspect_orders`, `inspect_order`, `analyze_order_failures`, `update_order_status`, `cancel_order`, `inspect_inventory`, `inspect_product`, `compare_products`, `update_stock`, `analyze_sales`, `compare_sales`, `generate_report`, `open_report`, `highlight_dashboard`, and `navigate_workspace`.

Goals are accepted through a strict schema. A supported goal can require context, clarification, valid parameters, or a specific permission. Report creation requires an explicit request, and PDF is the verified export format. The planner uses action costs and compatible scoped facts. Browser navigation is limited to registered application destinations. [Workflow planner](workflow-planner.md) · [Browser action contracts](frontend-workflow-execution.md)
