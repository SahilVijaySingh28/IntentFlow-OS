# Customer management

The Customers workspace uses the existing `customers` collection. Orders retain their `customerId` references. The Customer model and its indexes required no migration. The current indexes cover unique normalized email and uppercase customer code, city and state, status, and the seed key. The Orders collection has both a customer ID index and a customer ID plus order date index.

## API

Calls require an active authenticated account. Success responses use `{ success, data }`. Lists include `pagination` with `page`, `limit`, `totalRecords`, and `totalPages`. An empty list has zero pages.

| Method and path | Input and result |
| --- | --- |
| `GET /api/customers` | `page` defaults to 1, `limit` to 20 and is capped at 100. Supports `search`, `city`, `state`, `status`, `customerSinceFrom`, `customerSinceTo`, `sortBy`, `sortOrder`. Sort fields are `name`, `customerCode`, `customerSince`, and `createdAt`, with ID as a stable secondary sort. The counts cover all filtered matches. |
| `GET /api/customers/:id` | Returns an explicit profile with code, name, location, status, dates, and `expectedVersion`. Detail includes email and phone only with current contact-read permission. |
| `GET /api/customers/:id/orders` | Returns the existing Orders service result for this ID. Supports page, limit, order status, payment status, period, and the same approved sort keys as Orders. |
| `GET /api/customers/:id/activity` | Returns period metrics, status distribution, up to five purchased products, and segments. Defaults to all time. |
| `POST /api/customers/compare` | Requires `customerIds` with two to five distinct IDs in display order. Accepts the same period controls. Returns comparisons and lists every tied leader. |
| `POST /api/customers` | Accepts `name`, `email`, `phone`, `city`, `state`, `country`. Sets an active status, unique generated code, creation time, and the start of the customer relationship. |
| `PATCH /api/customers/:id` | Requires `expectedVersion` and at least one approved profile field. A null phone clears the field. |
| `PATCH /api/customers/:id/status` | Requires `expectedVersion`, `active` or `inactive`, and a reason of 3–500 characters. |

Search uses escaped case-insensitive substrings of name, code, city, and state. Authorized manual search can also query email and phone. Restricted queries and counts omit both contact fields at query construction. Lists, comparisons, workflow read results, and report snapshots omit contact values. City and state use case-insensitive exact matches. Customer-since dates use inclusive business calendar days in Asia/Kolkata.

## Permissions

| Capability | Permissions | Admin | Manager | Employee |
| --- | --- | --- | --- | --- |
| List and view basic profile | `customers:read` | Yes | Yes | Yes |
| Contact lookup and profile contacts | `customers:read_sensitive` and basic read | Yes | Yes | — |
| Customer order history | Basic read, `customers:orders:read`, `orders:read` | Yes | Yes | — |
| Purchasing activity | Order-history permissions, `analytics:read`, `customers:activity:read` | Yes | Yes | — |
| Comparison | Activity permissions plus `customers:compare` | Yes | Yes | — |
| Create and edit | Basic and contact read plus `customers:create` or `customers:update` | Yes | Yes | — |
| Change account status | Basic read and `customers:status:update` | Yes | — | — |

The server resolves current permissions from the active account on each authenticated request. This policy leaves employees' existing Orders workspace permission in place while restricting customer-led history and analytics. Business customer status controls customer records. Orders, account credentials, and user access retain their existing state after a status change.

## Business services and concurrency

`listCustomers`, `getCustomerById`, `getCustomerByCode`, `getCustomerOrders`, `getCustomerActivity`, and `compareCustomers` can run independently of Express. `createCustomer`, `updateCustomer`, and `updateCustomerStatus` enforce the same policies for manual and workflow callers.

Create and edit trim input, normalize email to lowercase, and allow only the six profile fields. MongoDB enforces uniqueness. The server validates the proposed full record before changing a profile or status, then applies the write under a version predicate and advances `__v` once. A stale version returns HTTP 409 with `CUSTOMER_STATE_CONFLICT`. A duplicate returns HTTP 409 with `CUSTOMER_DUPLICATE`. Status changes to the existing status return `CUSTOMER_STATUS_UNCHANGED`. Invalid IDs return 400 and missing customer records return 404.

Manual success events go through the existing ActionLog service. Intent executions record the same safe business fields along with their workflow, step, and execution IDs after verification. Audit entries include the authenticated actor, timestamp, permission and verification decisions, customer ID, changed field names, and relevant status values. Raw contact values and free-form status reasons are excluded from audit summaries. A committed mutation is never replayed to repair a missing audit event.

## Analytics definitions

- Order counts, attempted value, first and last order dates, and status distribution use `orderDate` inside the selected half-open period. Attempted order value includes each matching order's stored total.
- Realized sales and realized-order counts use `completedAt` for orders currently delivered and paid. Average realized value is the rounded integer-paise total divided by the realized-order count. It is absent when the count is zero.
- Purchased products use the same delivered-and-paid scope as realized sales. A single aggregation groups order lines by customer and product, ranks by units, and keeps five per customer. SKU and product ID break ties. Stored line items supply the display names.
- New customers joined in the preceding 30 business-calendar days as measured at the activity reference. Returning customers have at least two delivered and paid orders recorded through that reference. High-value customers have at least ₹10,000 in historical realized sales. Failed-order history and no recorded orders are historical flags. Inactive account reflects current status. These independent flags can overlap and remain historical when activity is filtered to a short period.
- Comparison calculates the same metrics for all requested records in one bounded batch. If no customer has a realized average, the average leader list is empty. Product categories and predictive scoring remain outside the current comparison.
- Dashboard separates current active accounts from new accounts, customers with order attempts, and customers with at least two delivered and paid completions in the selected period.

## Workspace

Use `/customers?status=active`, `/customers?city=Delhi`, `/customers?state=Maharashtra`, or `/customers?customerId=<id>`. Filter changes reset pagination. The profile drawer links each related order to the existing Orders detail view. The UI waits for successful writes and reloads profile data. A concurrency conflict asks the user to reload and review a fresh version. Comparison keeps selection order across pages and clears selections on logout or account change.

The Purchasing activity panel links to Reports with a scoped customer and date period. Reports can also be generated by intent. [Customer workflows and PDF reports](customer-intent-execution.md)
