# Advanced reporting

| Report type | Investigation |
| --- | --- |
| `order_failure_analysis` | Order failure impact with recorded categories, trends and matching examples |
| `inventory_failure_impact` | Insufficient-stock failures paired with current product inventory |
| `customer_failure_analysis` | Customer-linked failures and realized sales under the selected scope |
| `product_performance` | Historical merchandise sales and ranking paired with current stock |
| `customer_segments` | Customer segment counts and authorized activity |
| `business_period_comparison` | Sales, failures, customer activity and product rankings across two periods |
| `cross_module_investigation` | Recorded order failures, affected customers and associated current product inventory |

Existing sales, failed-order, inventory, low-stock, product comparison and customer activity reports remain available. Workflow-efficiency reporting remains a benchmark and workflow-history capability. It is outside the current generation contract.

## Source and authorization

`POST /api/reports/generate` takes the report type, `pdf` or `csv`, and analytical filters containing an investigation query, an owned verified snapshot reference, or both. If both are present, the canonical queries must match exactly. The source must belong to the authenticated account. It must come from a completed analytical action with verified persisted output and current access to all underlying data. Report generation rejects client-provided metrics and unknown fields.

The stored snapshot includes report scope, query, analytical definition version and generation timestamp, source reference and mode, complete summary metrics, table limits and displayed rows, and limitations. Fresh generation reads current records. Verified reuse retains the original timestamp and values. If the caller asks for an updated report, the planner starts a new read. Reports require current report ownership or cross-user access and the corresponding business-data rights at retrieval and export. Report lists exclude types and filtered snapshots outside the current permission scope.

## PDF and CSV

The existing lazy jsPDF exporter includes the analytical report identity, generation timestamp, period, metrics, table counts, definitions and limitations. Large result tables split into readable groups of columns. Tables repeat headers and the PDF includes page numbers and a synthetic-data notice. Monetary values use INR.

`GET /api/reports/:id/csv` exports an authorized completed analytical snapshot. Use `?table=associatedProducts` or another displayed table key for a single table. The combined UTF-8 export uses a long-form record layout with section, matching count, exported count, record number, field, value and unit. This keeps each bounded table's completeness explicit. Monetary units are included in the combined export and paise field names in the per-table export. CSV cells escape quotes, delimiters and line breaks and neutralize spreadsheet formula prefixes. Exports have a 256 KiB cap.

The browser runner uses the existing authenticated download claim and acknowledgment protocol for PDF and CSV. It verifies the authorized report is loaded before claiming download initiation. A claim prevents automatic duplicate export and cannot prove a user's final filesystem action. The workflow keeps report IDs and summaries without storing document binaries.
