# Action History

Action History reads persisted manual and intent events from the existing MongoDB ActionLog collection. The workspace shows the recorded time, action, source and status. Its detail drawer shows safe inputs and results, permission and verification decisions, execution attempt and duration when recorded, and a link to the associated workflow.

## API

`GET /api/audit` requires authentication and an audit permission. It returns `events` and `pagination`. Query parameters include `page` (1–1,000), `limit` (1–50), `workflowId`, `actionId`, `eventType`, `source`, `status`, `startDate`, `endDate`, and `userId`. Dates use the workspace business calendar. Results default to descending timestamp and MongoDB ID order. Set `order=asc` for a chronological workflow view.

Accounts with `audit:read_own` are scoped to their user ID. A cross-user filter requires `audit:read_all`. Current business permissions govern visibility of event details. Returned summaries are bounded and allowlisted. Free-text request fields, customer identities, reasons, credentials, raw errors, and internal request identifiers are excluded from the read API.

Events cover planning, permissions, clarification, review, execution attempts, state verification, browser acknowledgments, retries, recovery, revisions, uncertain outcomes, and cancellation. The details pane uses persisted event times and shows up to 50 events with a link to the full paginated history. Its dependency diagram displays the plan’s actual nodes and edges, including revised prerequisites. The step list keeps the dependencies readable in text.

Audit events are separate database writes. Workflow details surface a warning when an event fails to persist. Existing manual records may lack workflow or step IDs and duration. History is append-only through the application.
