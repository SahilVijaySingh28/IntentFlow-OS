# Inventory Management

## APIs

- `GET /api/products` — list/filter/sort inventory; permission `inventory:read`.
- `GET /api/products/:id` — retrieve sanitized product details; permission `inventory:read`.
- `POST /api/products/compare` — compare 2–5 products; permissions `inventory:read` and `inventory:compare`.
- `PATCH /api/products/:id/stock` — update stock with optimistic concurrency; permission `inventory:update`.

## Filters

`page`, `limit`, `search`, `category`, `status`, `stockStatus`, `minPricePaise`, `maxPricePaise`, `sortBy`, and `sortOrder` are validated. Stock classifications are `healthy`, `low_stock`, `out_of_stock`, and `reorder_needed`. Counts use active products for inventory health.

## Stock Updates

Operations are `increase`, `decrease`, and `set`. Increase/decrease quantities are positive integers. Set quantity is a non-negative integer. Stock updates require `expectedVersion`, and use `__v` compare-and-set. A concurrent modification returns `409 PRODUCT_STATE_CONFLICT`. Discontinued products are not eligible.

Successful mutations create an append-oriented `ActionLog` summary. If audit creation fails, the committed stock result remains authoritative and a mutation/audit consistency limitation remains documented.

## Reusable Services

`listProducts`, `getProductById`, `getProductBySku`, `getLowStockProducts`, `compareProducts`, and `updateProductStock` are independent of Express request/response objects. They enforce permissions and expose resulting stock/version state for future intent verification.
