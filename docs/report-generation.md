# Report Generation

## APIs

- `POST /api/reports/generate` — permission `reports:generate`.
- `GET /api/reports` — list authorized reports with `reports:read_own` or `reports:read_all`.
- `GET /api/reports/:id` — retrieve an authorized report with the same ownership permissions.

## Supported Reports

Sales, failed orders, inventory, low-stock, and product comparison reports are generated from live MongoDB services. Report snapshots are bounded to 32 KB and do not store PDF binaries.

Sales reports reuse delivered-and-paid sales and top-product calculations. Failed-order reports reuse order ranges and failure distributions. Inventory reports reuse active-product stock classifications. Comparison reports reuse deterministic product comparisons.

## Ownership

The authenticated user becomes the report owner. Managers have own-report access. Admins have cross-user report access. Employees cannot generate or retrieve reports. Re-checking ownership and current permissions occurs on retrieval.

## PDF Export

The frontend uses jsPDF and jsPDF-AutoTable to export the authorized stored snapshot. PDFs include IntentFlow OS branding, report number, generation timestamp, synthetic-data labeling, key metrics, tables, and page numbers. Monetary values use INR formatting where the default font is safer than the rupee glyph.
