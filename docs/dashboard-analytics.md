# Dashboard Analytics

## Scope

Step 7 provides read-only, database-backed analytics for the authenticated business dashboard. It does not mutate orders or inventory, generate reports, call Gemini, execute intents or create workflows.

## Architecture

- `dashboard.routes.js` authenticates requests and requires `dashboard:read`.
- `dashboard.controller.js` validates HTTP concerns and adapts service errors.
- `dashboard.service.js` combines permitted overview sections.
- `analytics.service.js` contains reusable, independently callable analytics functions.
- `dateRange.js` centralizes Asia/Kolkata calendar calculations.
- The React dashboard hook owns loading, refresh, cancellation and URL-backed filter state.

## Date ranges

Supported presets are `today`, `yesterday`, `last_7_days`, `last_30_days`, `last_90_days`, `this_month`, `last_month`, `all_time` and `custom`.

Calendar boundaries are interpreted in `Asia/Kolkata` (UTC+5:30). A local calendar day starts at 18:30 UTC on the preceding UTC date and ends at 18:30 UTC on the local end date. MongoDB receives UTC timestamps and half-open ranges with start inclusive and end exclusive.

`last_7_days` includes today and the preceding six calendar days. `last_30_days` and `last_90_days` use the same convention. Custom ranges use inclusive business dates and are capped at 366 calendar days. Future dates are rejected.

`all_time` uses an explicit historical start of the Unix epoch and an end bound of the current reference time. It does not calculate a previous period.

## Previous periods

Rolling ranges compare with the immediately preceding period containing the same number of calendar days. Month ranges use the corresponding previous month or elapsed partial period. Percentage change is `(current - previous) / previous * 100`. A zero previous baseline returns `null`, not Infinity or NaN.

## Financial definitions

`realizedSalesPaise` contains delivered-and-paid orders using `completedAt` as the recognition timestamp. The value sums `totalAmountPaise`, which includes subtotal, tax and shipping, minus discounts. Failed, cancelled, refunded, unpaid and undelivered orders are excluded.

This is a synthetic application sales metric, not net profit or an accounting system. Historical merchandise sales use embedded order item `quantity`, `unitPricePaise` and `lineTotalPaise`; current product prices are not used.

## Inventory

Inventory metrics describe the current stock snapshot, independent of the selected date range:

- Healthy: active product stock greater than `reorderLevel`.
- Low: active product stock greater than zero and less than or equal to `reorderLevel`.
- Out of stock: active product stock equals zero.

The categories are mutually exclusive.

## Permissions

- Dashboard overview: `dashboard:read`.
- Order analytics: `orders:read`.
- Sales and top-product analytics: `analytics:read` and `orders:read`.
- Inventory: `inventory:read`.
- Customer counts: `customers:read`.
- Sensitive customer fields: `customers:read_sensitive`.

Section services check permissions directly so future internal intent actions cannot bypass HTTP middleware. Employee dashboards omit only sensitive information they are not permitted to read; employee analytics remain available under the existing role policy.

## API

`GET /api/dashboard/overview?range=last_30_days`

Custom example:

`GET /api/dashboard/overview?range=custom&startDate=2026-11-01&endDate=2026-11-30`

The response contains normalized range and comparison metadata, generated timestamp, permitted summary metrics, trend, status distributions, failure analysis, top products, inventory, low-stock products, recent orders and omitted sections. Protected responses use `Cache-Control: no-store`.

## MongoDB behavior

Aggregations filter existing `orderDate`, `completedAt`, `paymentStatus`, `status` and `failureCode` fields. Independent read operations run concurrently. Result lists are bounded, and recent orders use deterministic sorting. No analytics query accepts arbitrary MongoDB filters or aggregation pipelines from clients.

The synthetic dataset is date-bounded and may contain no records in recent ranges. Dashboard sections may reflect slightly different read times during concurrent updates.

## Frontend

The dashboard uses Recharts for sales trend, order distribution and failed-order charts. It includes URL-backed range state, manual refresh, stale-request cancellation, loading skeletons, empty states, permission metadata and a visible development indicator for the existing intent palette. Intent execution remains disabled.

## Known limitations

- There is no real-time analytics streaming or cache.
- Historical inventory values are unavailable; inventory is snapshot-only.
- The Orders link is intentionally not a functional filter until the Orders module is implemented.
- Browser screenshots and fully automated role testing may require manual verification where credentials cannot be exposed.
