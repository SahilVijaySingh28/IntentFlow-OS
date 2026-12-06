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
| Sales summary | `getSalesSummary` | `analytics:read`, `orders:read` | No | Verify date range and recognition rules |
| Failure analysis | `getFailureAnalysis` | `orders:read` | No | Verify period and failure distribution |
| Generate report | `generateReport` | `reports:generate` plus underlying permissions | Stores metadata/snapshot | Confirmation; verify report number, count and snapshot |
| List/get report | `listReports` / `getReportById` | Own or cross-user report permission | No | Re-check ownership and current permission |

This inventory is ready for future intent integration. It does not implement Gemini calls, an action registry, confirmation orchestration, or workflow execution.
