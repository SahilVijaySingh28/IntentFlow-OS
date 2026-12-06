# Execution Engine

## APIs

- `POST /api/workflows/plan`
- `GET /api/workflows`
- `GET /api/workflows/:id`
- `POST /api/workflows/:id/confirm`
- `POST /api/workflows/:id/execute`
- `POST /api/workflows/:id/cancel`

## Execution

Backend steps invoke trusted registered action handlers. Runtime parameters may reference only fields from earlier completed steps. Existing order, inventory, analytics and report services perform all business operations.

## Confirmation

Sensitive steps pause in `awaiting_confirmation`. The server stores a confirmation ID, plan version, expiry, exact preview and canonical hash. Approval is bound to the workflow owner and is rechecked for plan/preview changes.

## Concurrency

Workflow execution uses a MongoDB atomic status claim. Completed workflows cannot execute again. Concurrent requests cannot claim the same pending workflow. Mutations continue to use existing order/product optimistic concurrency.

## Verification

The execution engine validates returned result contracts and performs basic read-back/invariant verification. A verification mismatch after a mutation is not replayed automatically.

## Frontend Handoff

Frontend actions remain `awaiting_client` and are persisted in workflow step results. The browser acknowledgment contract is not yet trusted as backend state verification.

## Crash Limitation

Execution is synchronous and in-process. It does not survive an application restart as an automatic continuing job. Restarting the process does not replay mutation steps.
