# IntentFlow OS Current Progress

## Status Snapshot

- **Current authorized scope:** Step 6, authenticated role-aware frontend shell.
- **Step 6 status:** Completed per the prior session summary.
- **Next planned milestone:** Step 7 dashboard analytics, but only after a new explicit user request.
- **This handoff task:** Documentation/context preservation only. No feature work is authorized here.
- **Verification freshness:** Results below are reported from the prior session, primarily Nov 30-Dec 1, 2026. They were not rerun as part of this documentation-only task. Do not assume the previous development servers are still running.

## Implemented So Far

### Foundation and database

- React/Vite/Tailwind client and Express API in one repository with separate package manifests.
- Centralized Zod-validated backend configuration.
- MongoDB Atlas/Mongoose connection lifecycle, pool configuration, database liveness/readiness separation, reconnect handling, and graceful shutdown.
- `GET /`, `GET /api/health`, and `GET /api/ready` endpoints.
- Seven Mongoose models: User, Product, Customer, Order, Workflow, ActionLog, and Report.
- Shared constants and integer-paise money helpers; order/workflow/audit validation and indexes.
- Repeatable synthetic business seed and separately gated demo-user seed; DB inspection, connection-check, and seed-date utility scripts.

### Authentication and authorization

- `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/auth/me`.
- bcrypt password hashing, HS256 JWT validation, request validation, auth rate limiters, authenticated user reload, and current role permissions.
- Deny-by-default permission mapping and resource ownership policy.
- Public registration is disabled by default and, when enabled, assigns employee role only.
- Demo accounts for admin, manager, and employee were used in live verification. Passwords and credentials are intentionally not recorded here.

### Frontend shell

- React Router routes for public, authenticated, and permission-limited views.
- Login, optional registration, protected route behavior, session restoration, logout, profile, and profile refresh.
- Axios bearer-token/error handling and Zustand auth/UI stores.
- Responsive shell, grouped permission-aware navigation/sidebar, header/account menu, theme choice, system status surfaces, and toast support.
- Intent command palette foundation supports keyboard opening/closing and examples but does not execute requests.
- Dashboard, order, inventory, customer, report, workflow, and action-history destinations are development-stage shells, not complete business features.

## Important Files and Responsibilities

### Frontend

- `client/src/App.jsx`: global app initialization, theme application, router, and toast provider.
- `client/src/routes/AppRoutes.jsx`: route tree; `ProtectedRoute.jsx` and `PermissionRoute.jsx` enforce client navigation boundaries.
- `client/src/components/layout/`: authenticated shell, header, sidebar, profile/logout and mobile navigation.
- `client/src/components/intent/`: disabled intent palette foundation.
- `client/src/components/common/SystemStatus.jsx`: backend/database connection status view.
- `client/src/pages/Login.jsx`, `Profile.jsx`, `Register.jsx`, `DevelopmentPage.jsx`: authentication/profile and placeholder screens.
- `client/src/services/api.js`: Axios base URL, bearer token, error/status handling.
- `client/src/services/auth.service.js`: auth endpoint calls.
- `client/src/stores/authStore.js`: auth/session lifecycle.
- `client/src/stores/uiStore.js`: non-sensitive UI preferences/theme.
- `client/src/utils/`: storage, permission and session helpers.
- `client/src/test/`, store tests, route tests: Vitest/Testing Library setup and coverage.

### Backend

- `server/src/server.js`: validated startup, DB connection before listen, shutdown hooks.
- `server/src/app.js`: Express middleware, route mounting, liveness/readiness, centralized error behavior.
- `server/src/config/env.js`, `database.js`: configuration parsing and Mongoose lifecycle/readiness.
- `server/src/routes/auth.routes.js`, `controllers/auth.controller.js`, `services/auth.service.js`: auth HTTP/business flow.
- `server/src/middleware/`: validation, authenticate, authorize, auth rate limiting.
- `server/src/policies/`: role permissions and resource ownership.
- `server/src/models/`: seven persistent models.
- `server/src/constants/`, `utils/`, `validators/`: shared enums, JWT/password/money/error helpers, request schemas.
- `server/scripts/`: seed, inspect, DB check, demo login verification and seed-date utilities.

### Documentation

- `docs/database-design.md`: collections, validation, indexes, seed characteristics.
- `docs/authentication-and-authorization.md`: JWT/password flow and role matrix.
- `docs/frontend-architecture.md`: route hierarchy, session behavior, UI limitations.
- `README.md`: setup, environment, seed, auth endpoints, known product status.
- `docs/context/`: this conversation handoff set.

## Verification Results Reported Previously

- Backend: 72 tests passed in the last Step 5/6 checkpoint, according to the compacted session summary.
- Frontend: 12 tests passed.
- Frontend `npm run lint`: passed.
- Frontend `npm run build`: passed.
- Dependency audits: client and server reported zero vulnerabilities in the last summary.
- Live API: `/api/health` operational and `/api/ready` database connected.
- Live authentication: admin, manager, and employee login/profile calls returned HTTP 200.
- Database inspection: recorded counts remained unchanged during read-only verification; seed-date inspection reported no affected records and corrected latest timestamps.
- Environment files: `client/.env` and `server/.env` were verified ignored by Git.
- No password-based browser automation was performed; private demo credentials were not exposed to the assistant.

These are historical results from the preceding conversation. Run the relevant commands again before claiming current status in a release or deployment context.

## Known Limits and Pending Fixes

No unresolved Step 6 functional defect was identified in the prior summary. Known limitations/pending functionality:

- Business pages are placeholders; there are no business CRUD REST APIs or functional business modules.
- Dashboard analytics is pending (Step 7).
- Gemini is not invoked. `GEMINI_API_KEY`/SDK presence is not feature completion.
- The intent palette cannot submit/execute an intent.
- No action registry, AI planner/executor, workflow worker, confirmations, verification loop, or live workflow updates.
- Report generation/downloads and analytics are not implemented despite related dependencies/models.
- Socket.IO dependencies exist, but realtime behavior is not implemented.
- Registration is optional and disabled by default.
- Tokens live in `sessionStorage`; no refresh-token rotation or server-side JWT revocation exists.
- Auth rate limiting uses in-memory storage and is not sufficient for horizontal scaling without a shared store.
- Some earlier editor diagnostics were Tailwind shorthand/style suggestions; the prior build/lint passed. Recheck if the current toolchain changes.
- Exact original problem statement, some requirement wording, and full numbered implementation-plan prompts are unavailable because their pasted content was not retained.

## Exact Next Step

When the user explicitly resumes numbered development, start with **Step 7: dashboard analytics**. The precise original Step 7 prompt is unavailable; request it from the user or follow only a clearly labeled reconstructed scope based on current instructions. Do not implement Step 7 during context preservation.

## Not Yet Implemented

- Step 7 dashboard analytics.
- Functional order, inventory, and customer operations.
- Business REST API coverage.
- Reports and PDF/CSV output.
- Gemini intent interpretation.
- Action registry and safe workflow planning/execution.
- Clarification/confirmation UX tied to actual actions.
- Action verification/retry/cancel flows and audit UI integration.
- Socket.IO/realtime product behavior.
- Refresh-token rotation and server-side token revocation (documented limitations; not necessarily original planned features).
