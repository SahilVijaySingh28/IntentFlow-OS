# Order Management

## Scope

Step 8 provides read-only listing/details plus authorized status updates and administrator cancellation for synthetic MongoDB orders. It does not process payments, issue refunds, modify inventory, execute intents or implement workflow execution.

## APIs

- `GET /api/orders` requires `orders:read`.
- `GET /api/orders/:id` requires `orders:read`.
- `PATCH /api/orders/:id/status` requires `orders:update`.
- `POST /api/orders/:id/cancel` requires `orders:cancel`.

## Listing filters

`GET /api/orders` accepts `page`, `limit`, `search`, `status`, `paymentStatus`, `paymentMethod`, `failureCode`, `customerId`, `productId`, `range`, `startDate`, `endDate`, `minAmountPaise`, `maxAmountPaise`, `sortBy` and `sortOrder`.

The default page size is 20 and the maximum is 100. Approved sort fields are `orderDate`, `totalAmountPaise`, `orderNumber` and `status`; every sort uses `orderNumber` as a deterministic secondary sort.

Search is bounded and escaped before regular-expression use. It matches order number, historical item name/SKU or authorized customer display name.

## Customer visibility

Admin and manager accounts receive sensitive customer fields where permitted. Employee detail responses expose customer name and location summary but omit email and phone unless `customers:read_sensitive` is present. List and detail serializers use explicit fields and never return passwords or cost/supplier metadata.

## Status transitions

General fulfillment transitions are:

- `pending` to `confirmed`
- `confirmed` to `processing`
- `processing` to `shipped`
- `shipped` to `delivered`

Terminal statuses `delivered`, `cancelled` and `failed` are not reopened. Delivery requires `paid` payment status and creates `completedAt`. No payment, shipping or external fulfillment operation is performed.

General status updates are unavailable to employees and unavailable through the cancellation endpoint.

## Cancellation

Only an administrator may cancel. Eligible states are `pending`, `confirmed` and `processing`. Paid orders are rejected because refunds are not implemented. Delivered, shipped, failed and already-cancelled orders are terminal for cancellation.

Cancellation stores `cancelledAt` and a bounded `cancellationReason`. It does not change totals, mark a paid order refunded or modify inventory.

## Concurrency

Mutations use Mongoose `__v` as an optimistic record version. The stored version and status must match the request's `expectedVersion` and current state in a compare-and-set update. Conflicts return HTTP 409 with `ORDER_STATE_CONFLICT`. Callers must refresh after a conflict.

## Manual audit

Successful status and cancellation mutations append an ActionLog with manual source, action ID, authenticated user, previous/resulting status and verification summary. Audit data excludes raw bodies and credentials. An audit write failure is reported in server logs but does not roll back an already committed order mutation; the systems are not transactionally atomic.

## Frontend

The Orders page uses URL-backed filter state, debounced search, server pagination, loading/empty/error states, a keyboard-dismissible detail drawer, explicit status/cancel confirmation dialogs and selected visible IDs. Employee mutation controls are hidden. Manager cannot cancel. HTTP 409 requires a refresh and never optimistically reports success.

## Intent integration

All future intent actions should call `order.service.js` directly. Filter state is canonical URL data, and selected IDs are transient browser identifiers that the backend must reauthorize and revalidate.

## Known limitations

- No bulk mutation or real payment/refund integration.
- No historical shipping timeline or payment-gateway events.
- Frontend confirmation is separate from the future workflow confirmation mechanism.
- Mutations and audit writes are not atomic.
