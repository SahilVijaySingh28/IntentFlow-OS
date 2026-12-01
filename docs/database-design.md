# IntentFlow OS Database Design

## Overview

The database foundation uses Mongoose collections in MongoDB database `intentflow_os`. Business entities use ObjectId references, while bounded historical or execution structures are embedded in documents.

## Collections

- `users`: future authentication actors, roles and active status.
- `products`: sellable inventory records and synthetic supplier metadata.
- `customers`: fictional customer identities and locations.
- `orders`: customer orders with embedded historical order items.
- `workflows`: interpreted intent, planned steps and future execution state.
- `action_logs`: append-oriented audit events.
- `reports`: report metadata and bounded result summaries.

## Relationships

- One customer has many orders.
- One order belongs to one customer.
- An order embeds bounded item snapshots referencing products.
- One user may own many workflows.
- One workflow may contain embedded workflow steps.
- A workflow can have multiple action logs.
- A user can have multiple action logs and reports.
- A workflow can optionally relate to multiple reports.

MongoDB references do not enforce foreign-key integrity. Seed scripts and future business services must validate references.

```mermaid
erDiagram
  USER ||--o{ WORKFLOW : initiates
  USER ||--o{ ACTION_LOG : generates
  USER ||--o{ REPORT : generates
  CUSTOMER ||--o{ ORDER : places
  ORDER }o--o{ PRODUCT : contains
  WORKFLOW ||--o{ ACTION_LOG : records
  WORKFLOW o|--o{ REPORT : produces

  USER {
    ObjectId _id PK
    string email UK
    string passwordHash
    string role
  }
  PRODUCT {
    ObjectId _id PK
    string sku UK
    number stock
    number reorderLevel
  }
  CUSTOMER {
    ObjectId _id PK
    string customerCode UK
    string email UK
  }
  ORDER {
    ObjectId _id PK
    string orderNumber UK
    ObjectId customerId FK
    array items
    number totalAmountPaise
  }
  WORKFLOW {
    ObjectId _id PK
    ObjectId userId FK
    string status
    array plan
  }
  ACTION_LOG {
    ObjectId _id PK
    ObjectId workflowId FK
    ObjectId userId FK
    string eventType
  }
  REPORT {
    ObjectId _id PK
    ObjectId userId FK
    ObjectId workflowId FK
    string reportType
  }
```

## Monetary Values

Money is stored as integer paise. For example, ₹499.99 is `49999` paise.

The source of truth is never a formatted currency string or floating-point rupee value. Monetary fields end in `Paise` and must be non-negative safe integers.

## Time Handling

Dates are stored as UTC timestamps in MongoDB. The configured business timezone is `Asia/Kolkata`. Future analytics should convert UTC values to India-local business-day boundaries before grouping relative periods.

## Order Consistency

Order items preserve product name, SKU, unit price and unit cost snapshots. An order's line totals, subtotal and final total are validated against embedded items.

Document-level validation checks:

- At least one bounded order item.
- Positive integer quantities.
- Exact line totals.
- Subtotal equals item totals.
- Final total equals subtotal plus tax and shipping minus discount.
- Failed orders include a failure code and reason.
- Non-failed orders do not contain failure information.
- Completion and cancellation timestamps follow order dates.
- Payment status is consistent with order status.

Future query-based updates must repeat these invariants in business services because document middleware does not protect every bulk operation.

## Workflow Persistence

Workflow documents store interpreted intent, a bounded context snapshot, planned steps and future execution results. Steps support dependency references, confirmation requirements, attempt limits and structured status.

Document validation rejects:

- Duplicate step identifiers.
- Missing step dependencies.
- Self-dependencies.
- Cyclic dependencies.
- Step counts exceeding total steps.
- Large or non-JSON-compatible structured payloads.

These structures support the future planner and executor but do not contain executable code or worker scheduling.

## Audit Logs

Action logs are append-oriented in application design. Normal application code should not update or delete them. Mongoose save validation rejects updates to existing documents, but stronger tamper resistance requires future database-level privileges and service controls.

Logs store bounded input/output summaries and optional permission and verification summaries. Password hashes, tokens and secrets should never be recorded.

## Index Strategy

Unique indexes protect SKU, email, customer code, order number and report number. Compound indexes support anticipated status/date, customer/date, workflow/user and report queries.

Workflow idempotency is unique only when `idempotencyKey` is present, using a partial index. Audit collections use chronological workflow, user, action and event indexes.

Low-stock queries compare stock against a different reorderLevel field. MongoDB expression queries are used rather than assuming a stock/reorderLevel compound comparison is sufficient.

## Synthetic Seed Data

The seed creates 50 synthetic products, 40 synthetic customers and 300 synthetic orders for the preceding 90-day period ending on 2026-12-01 18:30 UTC. It includes 40 failed orders and varied inventory, payment and failure conditions.

Seed identifiers use a namespace and `$setOnInsert` upserts. Repeated runs do not overwrite existing seed records or reset user-modified values.

Demo users are disabled by default and require explicitly configured passwords only when explicitly enabled.

## Limitations

This step implements the data model and seed foundation only. It does not implement authentication, authorization middleware, business REST APIs, report downloads, dashboard analytics, inventory transition services or workflow execution.
