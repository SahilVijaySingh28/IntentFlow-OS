# Reusable Business Capabilities

| Capability | Service | Permission | Modifies data | Confirmation / verification |
|---|---|---|---|---|
| List/filter orders | `listOrders` | `orders:read` | No | Verify returned pagination and filters |
| Get order | `getOrderById` | `orders:read` | No | Verify identifier and returned state |
| Update order status | `updateOrderStatus` | `orders:update` | Yes | Confirmation; expected `__v`; verify returned status |
| Cancel order | `cancelOrder` | `orders:cancel` | Yes | Confirmation; verify cancellation state |
| List/filter products | `listProducts` | `inventory:read` | No | Verify pagination and stock filters |
| Get product | `getProductById` / `getProductBySku` | `inventory:read` | No | Verify identifier/SKU and returned state |
| Find low-stock products | `getLowStockProducts` | `inventory:read` | No | Verify stock against reorder level |
| Compare products | `compareProducts` | `inventory:read`, `inventory:compare` | No | Verify 2–5 requested identifiers |
| Update stock | `updateProductStock` | `inventory:update` | Yes | Confirmation; verify previous/resulting stock and version |
| List and inspect customers | `listCustomers`, `getCustomerById`, `getCustomerByCode` | `customers:read`, additional permission for contacts | No | Verify requested filters and exact customer identity |
| Inspect customer order history | `getCustomerOrders` | Customer read, `customers:orders:read` and `orders:read` | No | Verify scoped customer, order filters and pagination |
| Analyze customer activity | `getCustomerActivity` | Customer history access, `analytics:read` and `customers:activity:read` | No | Verify reporting scope, counts and realized sales |
| Compare customers | `compareCustomers` | Activity permissions and `customers:compare` | No | Verify ordered, distinct IDs and all tied leaders |
| Create or edit customer profile | `createCustomer`, `updateCustomer` | Customer read and contact access, plus `customers:create` or `customers:update` | Yes | Intent approval. Read back resulting fields and version. |
| Activate or deactivate customer | `updateCustomerStatus` | Customer read and admin-only `customers:status:update` | Yes | Intent approval. Verify status and next version. |
| Sales summary | `getSalesSummary` | `analytics:read`, `orders:read` | No | Verify date range and recognition rules |
| Failure analysis | `getFailureAnalysis` | `orders:read` | No | Verify period and failure distribution |
| Advanced failure and inventory investigation | `runInvestigation`, `analyzeOrderFailures` | Orders and analytics, plus current Inventory and Customer permissions when used | No business write | Verify dates, filters, distinct records, order totals and associations |
| Product performance ranking | `analyzeProductPerformance` | Orders, Inventory and analytics | No | Verify historical merchandise and product identities |
| Customer segmentation | `getCustomerSegments` | Customer order history and activity permissions, plus Inventory for product filters | No | Verify period, counts and authorized scoped identities |
| Cross-period business analysis | `compareBusinessPeriods` | Orders, Inventory and analytics | No | Verify each period, underlying totals and rate definitions |
| Generate report | `generateReport` | `reports:generate` plus underlying permissions | Stores metadata and snapshot | Explicit intent request. Verify report ownership, filters, count and snapshot. |
| Analytical CSV | `analyticsCsv` | Report read, download and underlying business permissions | No | Export bounded persisted tables, sanitize cells, and verify browser download initiation |
| List/get report | `listReports` / `getReportById` | Own or cross-user report permission | No | Re-check ownership and current permission |

Manual operations and intent workflows call these services through their respective permission and verification paths. [Registered actions and schemas](action-registry.md) · [Architecture gap analysis](project-gap-analysis.md)
# Step 17 addition

Verified business workflows now support explicit order/product exclusions, two-to-five-city customer lists, ranked product comparison from actual merchandise sales, and one-time product stock checks with gated reads or approved stock changes. These use current role permissions and verified backend facts.
