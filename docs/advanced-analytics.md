# Advanced business analytics

Business Analytics is the detailed investigation workspace at `/analytics`. Dashboard continues to show the general business overview. Each investigation returns a query, half-open reporting scope, generation timestamp, definition version, complete summary metrics, and bounded result tables. A table's total is the number of matching rows in that table's scope. The returned rows may be a ranked or recent subset.

## Investigation types and service functions

| Type | Implementation | Scope and outputs |
| --- | --- | --- |
| `order_failure_impact` | `analyzeOrderFailures` | Attempted orders, failures and attempted value, recorded codes, payment methods, trend and failed-order details |
| `inventory_related_failures` | `analyzeOrderFailures` | Recorded insufficient-stock failures, associated products and quantities, current stock and reorder calculations |
| `customer_failures` | `analyzeOrderFailures` | Scoped failures, affected customer details, associated products, and qualifying sales for the selected customer and product scope |
| `product_performance` | `analyzeProductPerformance` | Historical units and merchandise sales, qualifying order frequency, matching failed orders, average historical unit price, and current inventory |
| `customer_segments` | `getCustomerSegments` | Overlapping segment counts and bounded customer activity rows with counts, values, dates, and leading purchased products |
| `business_period_comparison` | `compareBusinessPeriods` | Two periods with realized sales, attempts, failures, delivered counts, units, purchasing customers, and bounded product rankings |
| `cross_module_investigation` | `analyzeOrderFailures` | Combined recorded failures, associated customers and products, current inventory, and observed business values |

`runInvestigation` is the shared service entry point. It parses the strict investigation contract and checks rights for the full scope before dispatching. Standard data endpoints are listed in [Cross-module investigations](cross-module-investigations.md).

## Measure definitions

- Order volume is the count of matching `orderDate` attempts. Failure rate divides matching failed orders by matching attempts. A failure-code filter narrows the numerator. It retains the same entity, payment, date, status and amount scopes. An empty denominator produces null.
- Attempted order value sums matching failed-order `totalAmountPaise` once per order. It measures the recorded value of attempts. Realized sales use delivered-and-paid `totalAmountPaise` recognized on `completedAt`. Customer average realized order value divides total realized sales by qualifying completions.
- Merchandise sales use embedded historical item totals from qualifying orders. Units count item quantities. The product calculation first groups by order and product, so repeated lines count once per order while their full quantities and recorded values contribute. Rankings specify units sold, merchandise sales or qualifying order frequency. Current product price and costs are excluded.
- Inventory classifications are healthy above reorder level, low at positive stock up to the level, and out of stock at zero. Reorder-needed consists of low and out-of-stock products. The response gives units to reach the threshold and units to move above it. Missing product inventory is unavailable. Recorded failed quantities establish which items were present in historical failed orders.
- A current-stock filter narrows the associated-product or performance table and its product counts. It leaves the historical order scope and order value intact.
- Period comparisons use Asia/Kolkata boundaries. With no explicit comparison period, a finite preset uses the preceding comparable number of calendar days. Select this month and last month explicitly for full calendar-month comparison. Custom selections accept separate start and end dates up to 366 calendar days per period. Empty historical periods display observed zero counts and an unavailable comparison. Failure-rate changes use percentage points. Other nonzero baselines support relative percentage change.

## Segmentation

Segments overlap. The count summaries cover the selected customer group before the optional segment filter narrows the ranked detail table. Customer account status is a separate field.

| Classification | Rule |
| --- | --- |
| New | Customer joined during the selected reporting period. |
| Returning | At least two delivered and paid orders completed within the period. |
| High value | At least ₹10,000 of realized sales in the selected period by default. The request can supply a positive threshold in integer paise. |
| Inactive purchasing | No qualifying purchase in the configured lookback ending at the period end. Default is 90 calendar days, accepted bounds are 7–366. |
| Failed-order history | At least one matching failure in the selected period. |
| No recorded orders | No matching order attempts through the end of the selected period. |

Purchase calculations use qualifying completions and order-activity calculations use attempts. An order-attempt status or specific failure code does not redefine a qualifying purchase. Product, customer and payment dimensions still constrain the data where supplied.

## Query and consistency limits

Investigations reuse existing customer and product relationships and indexed date and entity fields. The backend applies selective order filters early, projects safe fields in lookups, and aggregates order totals before unwinding items for product detail. Product groups use distinct order/product pairs. Bounded top-N result sets preserve exact summary counts. Advanced order and product calculations use bounded MongoDB aggregations. Period comparison performs multiple reads, and current inventory and historical order activity can change between reads. Stored reports preserve the observed values and timestamp from their source run. They describe a reproducible output rather than a transaction-level database snapshot.

This step excludes historical inventory reconstruction, product-level failure attribution, cost and margin reporting, predictive segments, and automatic inventory mutations.
