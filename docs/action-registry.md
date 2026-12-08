# Action registry

Step 16 registers **51 actions**, including 31 backend actions and 20 frontend IDs. Each backend action has a service handler and output verifier. The trusted browser runner dispatches the frontend IDs. Step 15 registered 42 actions and Step 14 registered 29.

The catalog records the execution target by section. Registration and strict schema declarations live in [all.actions.js](../server/src/actions/all.actions.js) and [customer.actions.js](../server/src/actions/customer.actions.js). Parameter names below map directly to those schemas. Resource IDs use MongoDB ObjectIds. Period filters use the approved calendar presets and validated date bounds. Runtime dependency references must come from a verified predecessor that declares the referenced field.

## Backend actions

| Action and description | Module | Parameter contract | Permission | Required → produced facts | Cost | Confirmation and retry | Verification |
| --- | --- | --- | --- | --- | ---: | --- | --- |
| `orders.list` · Retrieve filtered orders | orders | Bounded pagination, status, payment status/method, failure code, customer/product ID, search, date scope, amount bounds, and approved sort. | `orders:read` | — → `filtered_orders` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `orders.get` · Retrieve order details | orders | `orderId`, `orderNumber`. | `orders:read` | — → `order_details` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `orders.analyzeFailures` · Analyze order failures | orders | `range`, `startDate`, `endDate`, `failureCode`. | `orders:read` | — → `failure_analysis` | 3 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `orders.updateStatus` · Update order status | orders | `status`, `expectedVersion`, `orderId`. | `orders:update` | `order_details` → `updated_order` | 5 | Approval before dispatch. No automatic dispatch retry. | Validate the result and read the authoritative record. |
| `orders.cancel` · Cancel order | orders | `reason`, `expectedVersion`, `orderId`. | `orders:cancel` | `order_details` → `cancelled_order` | 5 | Approval before dispatch. No automatic dispatch retry. | Validate the result and read the authoritative record. |
| `inventory.list` · Retrieve inventory | inventory | Bounded listing inputs and approved sort. The schema and ranges are defined in product.validators.js. | `inventory:read` | — → `inventory_results` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `inventory.get` · Retrieve product details | inventory | `productId`, `sku`. | `inventory:read` | — → `product_details` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `inventory.lowStock` · Find restocking inventory (registered internal capability) | inventory | `category`, `stockStatus`. | `inventory:read` | — → `restocking_products` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `inventory.compare` · Compare selected products | inventory | `productIds`. | `inventory:read`, `inventory:compare` | — → `product_comparison` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `inventory.updateStock` · Update product stock | inventory | `operation`, `quantity`, `expectedVersion`, `reason`, `productId`. | `inventory:update` | `product_details` → `updated_product` | 5 | Approval before dispatch. No automatic dispatch retry. | Validate the result and read the authoritative record. |
| `customers.list` · Retrieve filtered customers | customers | Bounded pagination, search, city/state, status, customer-since bounds, and approved sort. | `customers:read` | — → `customer_results` | 2 | No approval. 3 attempts for transient read failures. | Validate requested filters and pagination, match status counts, return a bounded public result. |
| `customers.get` · Retrieve customer profile | customers | Exactly one customer ID or business code, optionally an explicit contact display request. | `customers:read`, plus `customers:read_sensitive` for contact requests | — → `customer_details` | 2 | No approval. 3 attempts for transient read failures. | Match exact identity and the public profile contract. Authorized contact display uses the detail API. |
| `customers.getOrders` · Retrieve customer order history | customers | Verified customer ID, page/limit, status/payment status, period, order sort and direction. | `customers:read`, `customers:orders:read`, `orders:read` | `customer_details` → `customer_orders` | 2 | No approval. 3 attempts for transient read failures. | Check exact customer association, requested filters and pagination. |
| `customers.analyzeActivity` · Calculate customer purchasing activity | customers | Verified customer ID with an optional business-calendar period. | `customers:read`, `customers:orders:read`, `orders:read`, `analytics:read`, `customers:activity:read` | `customer_details` → `customer_activity` | 3 | No approval. 3 attempts for transient read failures. | Check identity, reference period, distribution and realized value arithmetic. |
| `customers.compare` · Compare customer purchasing activity | customers | Two to five distinct customer IDs in order, with an optional business-calendar period. | `customers:read`, `customers:orders:read`, `orders:read`, `analytics:read`, `customers:activity:read`, `customers:compare` | — → `customer_comparison` | 3 | No approval. 3 attempts for transient read failures. | Check input order, period, and tied leaders. |
| `customers.create` · Create customer profile | customers | Name, email, phone, city, state, country and server-reserved customer code. The user-supplied goal omits the generated code. | `customers:read`, `customers:create`, `customers:read_sensitive` | — → `created_customer` | 5 | Approval before dispatch. No automatic dispatch retry. | Read back reserved code, profile fields, active status and version zero. |
| `customers.update` · Edit customer profile | customers | Verified ID and version plus one or more of name, email, phone, city, state, or country. | `customers:read`, `customers:update`, `customers:read_sensitive` | `customer_details` → `updated_customer` | 5 | Approval before dispatch. No automatic dispatch retry. | Read back exact changed values and next version. |
| `customers.updateStatus` · Change customer account status | customers | Verified ID and version, active or inactive, and a bounded reason. | `customers:read`, `customers:status:update` | `customer_details` → `changed_customer_status` | 5 | Approval before dispatch. No automatic dispatch retry. | Read back status and next version. |
| `analytics.salesSummary` · Calculate sales summary | analytics | `range`, `startDate`, `endDate`. | `analytics:read`, `orders:read` | — → `sales_summary` | 3 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `analytics.compareSales` · Compare sales periods | analytics | `currentRange`, `previousRange`. | `analytics:read`, `orders:read` | — → `sales_comparison` | 3 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `analytics.orderSummary` · Summarize orders (registered internal capability) | analytics | `range`, `startDate`, `endDate`. | `orders:read` | — → `order_summary` | 3 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `analytics.inventorySummary` · Summarize inventory (registered internal capability) | analytics | Empty object. | `inventory:read` | — → `inventory_summary` | 3 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |
| `reports.generate` · Generate authorized report | reports | Report type, format and type-specific filters. The planner may bind validated failure analysis or a verified customer activity snapshot. | `reports:generate`, `reports:read_own`, Underlying report-type permissions | `failure_analysis for failed_orders`, `customer_activity for customer_activity` → `generated_report` | 4 | No approval. No automatic dispatch retry. | Read back an owned snapshot, match report type, filters, range and metrics. |
| `reports.get` · Retrieve authorized report | reports | `reportId`. | `reports:read_own` | — → `report_result` | 2 | No approval. 3 attempts for transient read failures. | Validate the returned result and its scope. |

## Frontend actions

| Action and description | Module | Parameter contract | Permission | Required → produced facts | Cost | Confirmation and retry | Verification |
| --- | --- | --- | --- | --- | ---: | --- | --- |
| `ui.openCustomerDetails` · Open customer details | ui | Customer ID with version and status for post-write display. | `customers:read` | Verified presentation dependency → `customer_detail_command` | 1 | No approval. No automatic dispatch retry. | Check loaded customer ID and post-mutation version and status. |
| `ui.openCustomerOrders` · Open customer order history | ui | Customer ID and bounded filter object for the loaded related-order view. | `customers:read`, `customers:orders:read`, `orders:read` | Verified presentation dependency → `customer_orders_command` | 1 | No approval. No automatic dispatch retry. | Check loaded profile, requested filters and related orders. |
| `ui.openCustomerActivity` · Open customer activity | ui | Customer ID and bounded period filters for the loaded activity view. | `customers:read`, `customers:orders:read`, `orders:read`, `analytics:read`, `customers:activity:read` | Verified presentation dependency → `customer_activity_command` | 1 | No approval. No automatic dispatch retry. | Check loaded profile, requested filters and activity. |
| `ui.showCustomerComparison` · Show customer comparison | ui | Two to five distinct ordered IDs and a business-calendar period. | `customers:read`, `customers:orders:read`, `orders:read`, `analytics:read`, `customers:activity:read`, `customers:compare` | Verified presentation dependency → `customer_comparison_command` | 1 | No approval. No automatic dispatch retry. | Verify the comparison API loaded the ordered IDs and period. |
| `ui.navigateDashboard` · Open dashboard workspace | ui | `route`, `filters`. | `dashboard:read` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.navigateOrders` · Open orders workspace | ui | `route`, `filters`. | `orders:read` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.navigateInventory` · Open inventory workspace | ui | `route`, `filters`. | `inventory:read` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.navigateCustomers` · Open customers workspace | ui | `route`, `filters`. | `customers:read` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.navigateReports` · Open reports workspace | ui | `route`, `filters`. | `reports:read_own` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.navigateWorkflows` · Open workflows workspace | ui | `route`, `filters`. | `workflows:read_own` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.navigateProfile` · Open profile workspace | ui | `route`, `filters`. | `dashboard:read` | — → `navigation_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.applyFilters` · Apply workspace filters | ui | Approved route and route-specific string filters. An empty filter object clears filter state. | Destination workspace permission | Verified presentation dependency → `filter_command` | 1 | No approval. No automatic dispatch retry. | Verify loaded route and exact filters. |
| `ui.openOrderDetails` · Open order details | ui | `orderId`, `expectedVersion`, `expectedStatus`. | `orders:read` | Verified presentation dependency → `order_detail_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.openProductDetails` · Open product details | ui | `productId`, `expectedVersion`, `expectedStock`. | `inventory:read` | Verified presentation dependency → `product_detail_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.showComparison` · Show product comparison | ui | `productIds`. | `inventory:read`, `inventory:compare` | Verified presentation dependency → `comparison_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.openReport` · Open report | ui | `reportId`. | `reports:read_own` | Verified presentation dependency → `report_detail_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.highlightSection` · Highlight dashboard section | ui | `section`, `filters`. | `dashboard:read` | — → `highlight_command` | 1 | No approval. No automatic dispatch retry. | Wait for browser execution and acknowledgment. |
| `ui.downloadReport` · Download report | ui | `reportId`. | `reports:download`, `reports:read_own` | Verified presentation dependency → `report_download_requested` | 1 | No approval. No automatic dispatch retry. | Verify the stored report, take one browser claim and confirm PDF download initiation. |

Frontend actions use bounded browser recovery where eligible. The browser export path stays single-claim. Frontend command facts describe presentation outcomes and use explicit dependencies where listed.

## Browser command vocabulary

| Command | Registered IDs |
| --- | --- |
| `openCustomerDetails` | `ui.openCustomerDetails` |
| `openCustomerOrders` | `ui.openCustomerOrders` |
| `openCustomerActivity` | `ui.openCustomerActivity` |
| `showCustomerComparison` | `ui.showCustomerComparison` |
| `navigate` | `ui.navigateDashboard`, `ui.navigateOrders`, `ui.navigateInventory`, `ui.navigateCustomers`, `ui.navigateReports`, `ui.navigateWorkflows`, `ui.navigateProfile`, `ui.navigateAnalytics` |
| `applyFilters` | `ui.applyFilters` |
| `openOrderDetails` | `ui.openOrderDetails` |
| `openProductDetails` | `ui.openProductDetails` |
| `showComparison` | `ui.showComparison` |
| `openReport` | `ui.openReport` |
| `openInvestigation` | `ui.openInvestigation` |
| `highlightSection` | `ui.highlightSection` |
| `downloadReport` | `ui.downloadReport` |

## Structured goals

The schema accepts **30** goal types. The 23 Step 15 goals remain available.

- `inspect_orders`
- `inspect_order`
- `analyze_order_failures`
- `update_order_status`
- `cancel_order`
- `inspect_inventory`
- `inspect_product`
- `compare_products`
- `update_stock`
- `analyze_sales`
- `compare_sales`
- `generate_report`
- `open_report`
- `highlight_dashboard`
- `navigate_workspace`
- `inspect_customers`
- `inspect_customer`
- `inspect_customer_orders`
- `analyze_customer_activity`
- `compare_customers`
- `create_customer`
- `update_customer`
- `update_customer_status`
- `investigate_order_failures`
- `analyze_inventory_impact`
- `investigate_customer_failures`
- `analyze_product_performance`
- `inspect_customer_segments`
- `compare_business_periods`
- `cross_module_investigation`

## Step 16 analytics actions

The seven backend investigation actions take a strict type, bounded filters, and a detail limit of 1–20. Each provides `analytical_investigation` and can retry transient reads up to three attempts. These actions require no confirmation. Their verifier checks the query and period, bounded row sets, counts, and sanitized identity fields. Their verified result can satisfy a compatible `reports.generate` dependency.

| Action | Operation | Source permissions | Cost |
| --- | --- | --- | ---: |
| `analytics.investigateFailures` | Aggregate failures and order attempts | Orders and analytics, plus data permissions for related filters | 4 |
| `analytics.analyzeInventoryImpact` | Investigate insufficient-stock failures with current stock | Orders, inventory, analytics and relevant customer filter permissions | 4 |
| `analytics.customerFailureAnalysis` | Investigate customer failures with associated products | Customer activity and inventory permissions | 4 |
| `analytics.productPerformance` | Rank historical merchandise sales, units and order frequency | Orders, inventory and analytics | 4 |
| `analytics.customerSegments` | Summarize overlapping segments | Customer activity and relevant product filter permissions | 4 |
| `analytics.comparePeriods` | Compare business periods and product performance | Orders, inventory and analytics | 4 |
| `analytics.crossModuleInvestigation` | Combine recorded failures, customers and products | Customer activity and inventory permissions | 5 |
| `ui.navigateAnalytics` | Navigate to a loaded Analytics workspace | Orders and analytics | 1 |
| `ui.openInvestigation` | Open a verified source-step reference | Orders and analytics, plus the source result's current authorizations | 1 |

The two browser actions provide `navigation_command` and `investigation_command`, respectively. `ui.openInvestigation` requires the verified analytical result and checks the loaded reference. The existing `ui.downloadReport` action supports both PDF and CSV under the existing one-claim protocol. [Cross-module action flow](cross-module-investigations.md)

The three registered internal read actions (`inventory.lowStock`, `analytics.orderSummary`, and `analytics.inventorySummary`) dispatch to real services and have output verification. No current natural-language goal selects their distinct output facts. The public capability list should be read as an action inventory. Customer create, update and status goals use the local deterministic interpreter. Gemini can supply customer read goals, subject to the same strict goal validation and live authorization. Report generation requires an explicit request. [Customer intent execution](customer-intent-execution.md) · [Gap inventory](project-gap-analysis.md)
