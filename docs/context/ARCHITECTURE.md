# IntentFlow OS Architecture

## Evidence Notes

This architecture is based on the current source, package manifests, README, and existing documents under `docs/`. Technology choices are confirmed by package manifests. Rationale is inferred where the original prompt did not preserve an explicit explanation. AI/workflow execution is a planned architecture, not a working subsystem.

## System Overview

```text
Browser
  React 19 + Vite + Tailwind CSS 4 SPA
  React Router + Zustand + Axios
       | HTTPS/JSON REST (Bearer JWT)
       v
  Express 5 API
  Routes -> validation/middleware -> controllers -> services/policies -> Mongoose
       |                                  |
       | Realtime transport (later)      +-- bcrypt/JWT utilities
       v                                  |
  Future realtime clients                 v
                                   MongoDB Atlas / MongoDB
```

The repository is a single Git project with independent `client/` and `server/` packages. There is no TypeScript project in the current implementation; the app is JavaScript/JSX with ES modules.

## Technology Stack

| Area | Technology | Status and rationale |
|---|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4 | Implemented SPA and utility styling; Vite provides the development/build workflow. |
| Routing | React Router 7 | Implemented public, protected, and permission-guarded client routes. |
| Client state | Zustand 5 | Separate authentication/session state from UI preferences. |
| HTTP | Axios | Shared API client, bearer token attachment, timeouts, status/error behavior. |
| UI utilities | Lucide React, React Hot Toast, Recharts | Icons/toasts installed; Recharts is for planned analytics. |
| Reports | jsPDF, jsPDF-AutoTable | Report snapshots and frontend PDF export are implemented. |
| Realtime | Removed unused direct Socket.IO dependencies | Realtime product behavior is not implemented; no direct Socket.IO package remains. |
| Backend | Node.js, Express 5 | REST application with independent startup and testable app module. |
| Persistence | MongoDB Atlas, Mongoose 9 | Document database and schema/index/validation layer. |
| Validation | Zod | Backend environment and request validation. |
| Authentication | bcryptjs, jsonwebtoken | Password hashing and HS256 JWT access tokens. |
| Security/operations | Helmet, CORS, express-rate-limit, Morgan | HTTP security headers, origin control, throttling, and request logging. |
| AI | `@google/genai` 3.6.1 | Optional structured intent interpretation is implemented; provider calls require enabled configuration and a key. |
| Tests | Vitest, Supertest, Testing Library, jsdom, user-event | Backend isolated tests and frontend dashboard/order/store/route/interaction tests. |

## Frontend Architecture

- `client/src/App.jsx`: initializes authentication and UI theme, mounts `BrowserRouter`, route tree, and toast notifications.
- `client/src/routes/`: `AppRoutes`, protected/public route guards, permission guard, and route tests.
- `client/src/pages/`: login, optional registration, profile, forbidden/not-found, database-backed dashboard, functional Orders, Inventory and Reports pages; customer/workflow/action-history pages remain development-stage shells.
- `client/src/components/layout/`: authenticated app shell, responsive sidebar, and header/profile controls.
- `client/src/components/common/`: shared status/loading elements, including system status.
- `client/src/components/intent/`: keyboard-openable intent palette connected to interpretation API; structured result, clarification, unsupported and restriction states are shown. Execution remains pending.
- `client/src/services/`: Axios client and authentication API wrappers.
- `client/src/stores/authStore.js`: login, registration, session restoration, refresh, logout, and protected-session invalidation.
- `client/src/stores/uiStore.js`: theme and non-sensitive UI preferences.
- `client/src/utils/`: token storage and permission/session helpers.
- `client/src/test/`: Vitest and DOM test setup.

Tokens are kept in `sessionStorage` for prototype session restoration; they survive refresh but are JavaScript-readable, unlike HttpOnly cookies. This is documented as a limitation. Protected 401 responses invalidate the session; login 401, 403, and 503 do not incorrectly clear an existing session.

## Backend Architecture

- `server/src/server.js`: validates startup config, connects to MongoDB, imports the Express app, starts listening, and wires graceful shutdown.
- `server/src/app.js`: Express middleware, health/readiness endpoints, API router registration, 404 handling, and centralized JSON errors.
- `server/src/config/`: Zod-validated environment configuration and MongoDB connection/readiness lifecycle.
- `server/src/routes/`: authentication, dashboard analytics, orders, inventory, reports and intent routes are implemented.
- `server/src/engine/`: action registry, intent schemas/parser, Gemini integration, context resolution and semantic validation.
- `server/src/actions/`: trusted registered action and frontend-command definitions.
- `server/src/controllers/`: HTTP request/response orchestration.
- `server/src/services/`: business operations; authentication, reusable dashboard/analytics and reusable order services are implemented.
- `server/src/middleware/`: auth, authorization, validation, and auth rate limiters.
- `server/src/policies/`: explicit permission and resource ownership policies.
- `server/src/validators/`: request schemas, currently authentication.
- `server/src/models/`: seven Mongoose models.
- `server/src/constants/`: roles, permissions, business statuses, workflow statuses.
- `server/src/utils/`: password, JWT, monetary, structured-data, and application error helpers.
- `server/scripts/`: database check/inspection, seed scripts, date utilities, and demo-login verification.

## Database Design

Database name: `intentflow_os`. Collections and purpose:

| Collection | Main data and relationships |
|---|---|
| `users` | Name, normalized unique email, hidden password hash, role, active state, last login. |
| `products` | Name, unique SKU, category/brand, price/cost in paise, stock/reorder threshold, status, supplier metadata. |
| `customers` | Name, unique email/customer code, contact/location, status, customer-since date. |
| `orders` | Unique order number, customer reference, embedded bounded historical item snapshots, paise totals, order/payment status, failure details and lifecycle timestamps. |
| `workflows` | User reference, original intent, bounded context, planned steps/dependencies, status, idempotency key and lifecycle data. |
| `action_logs` | User/workflow/action references, event/source/status, bounded input/output and permission/verification summaries; append-oriented by design. |
| `reports` | User/workflow references, type/status/format, date range and bounded result metadata. |

Relationships: customer-to-orders is one-to-many; orders embed product snapshots referencing products; users own workflows, reports, and action logs; workflows contain embedded steps and may relate to action logs/reports. MongoDB references do not provide relational foreign-key enforcement.

Money is represented as non-negative safe integer paise, not floating-point rupees. Order validation covers item quantities, line totals, subtotal, final total, failure metadata, payment consistency, and date ordering. Workflow data is bounded and validates unique step IDs and dependency integrity/cycles. Indexes support unique business identifiers, statuses/dates, ownership and workflow history. See [../database-design.md](../database-design.md) for detailed constraints.

Seed behavior is deterministic and repeatable: 50 synthetic products, 40 customers, and 300 orders over a 90-day fixture period (40 failed orders). Stable seed keys and `$setOnInsert` avoid duplicates and preserve edits. Demo users are separately gated and require explicit passwords. Seed scripts must not be run automatically at startup.

## API Architecture

Base API path: `/api`.

Implemented endpoints:

- `GET /` and `GET /api/health`: liveness/API status; health is independent of MongoDB.
- `GET /api/ready`: checks the database ping and returns 503 when database readiness fails.
- `POST /api/auth/register`: employee-only public registration when explicitly enabled.
- `POST /api/intents/interpret`: authenticated intent interpretation without mutation execution.
- `GET /api/intents/capabilities`: authenticated sanitized registry metadata.
- `GET /api/products`, `GET /api/products/:id`, `POST /api/products/compare`, `PATCH /api/products/:id/stock`: inventory read and mutation capabilities.
- `POST /api/reports/generate`, `GET /api/reports`, `GET /api/reports/:id`: report generation and ownership-aware retrieval.
- `POST /api/auth/login`: validate credentials, authenticate active user, update last login, return access token and permissions.
- `GET /api/auth/me`: authenticate bearer token, reload current user from MongoDB, return sanitized profile and current permissions.
- `GET /api/dashboard/overview`: protected Asia/Kolkata analytics overview requiring `dashboard:read`.
- `GET /api/orders`: protected paginated order search/filter/sort requiring `orders:read`.
- `GET /api/orders/:id`: protected order details requiring `orders:read`.
- `PATCH /api/orders/:id/status`: protected fulfillment transition requiring `orders:update`.
- `POST /api/orders/:id/cancel`: administrator-only cancellation requiring `orders:cancel`.

Errors use stable JSON application codes. Protected responses avoid public caching. Customer CRUD and workflow execution remain unimplemented. Intent interpretation is read-only and does not execute business mutations.

## Authentication and Authorization

- Passwords are bcrypt-hashed. Password input must be at least 12 characters and no more than 72 UTF-8 bytes; text is not trimmed or transformed.
- HS256 access JWTs have subject, issuer, audience, issued/expiry time, and unique token ID. Default lifetime is 2 hours and config is validated.
- Protected requests verify the token then reload the current user, so role changes and deactivation are applied without a revocation database.
- Registration is off by default and always assigns `employee`; public clients cannot self-assign privileged roles.
- Role permission policy is deny-by-default. Resource ownership policy separately distinguishes own-resource access from explicit cross-user permission.
- Login and registration have configurable in-memory rate limits; multi-instance deployments need a shared limiter store.
- Logout clears frontend token state. Tokens otherwise remain usable until expiry or account deactivation/signing-secret change; refresh-token rotation and server-side revocation are not present.
- Detailed role permissions and flow are in [../authentication-and-authorization.md](../authentication-and-authorization.md).

## AI and Workflow Integration Plan

The intended design, inferred from schemas/UI/docs, is:

1. Receive and validate a natural-language intent from an authenticated user.
2. Interpret locally first and optionally use Gemini after server-side key/configuration checks.
3. Convert model output into a bounded, schema-validated plan; model output is not executable code.
4. Check permissions, resource ownership, action allowlists, and risk/confirmation policy outside the model.
5. Request clarification or confirmation where required.
6. Dispatch only known action IDs through the trusted action registry/service layer in the future executor.
7. Record attempts and outcomes; verify resulting database/application state.
8. Persist append-oriented audit events and expose workflow/action history to authorized users.

Interpretation and a trusted action catalogue are implemented. Gemini structured-output calls are optional and disabled by default. The dynamic workflow planner, executor, confirmation lifecycle, retries, execution verification and realtime updates remain future work.

## Security and Design Decisions

- Keep MongoDB, JWT, seed passwords, and Gemini secrets only in backend environment files. Do not commit `.env` or expose secrets through `VITE_*`.
- Use Helmet, restrictive CORS configuration, payload limits, API/auth rate limiting, Zod request/config validation, bcrypt, JWT checks, and server-side authorization.
- Do not log passwords, tokens, connection URIs, or secret-bearing error details.
- Seed code is explicit, guarded in production, and separate from server startup.
- Liveness and readiness are separate so a healthy process is not confused with a usable database.
- Frontend permissions are UX controls only; backend services must enforce authorization themselves.
- Intent execution must use an allowlisted action registry and explicit confirmation/verification rather than unrestricted model-generated commands.

## Project Structure (High Level)

```text
IntentFlow OS/
|-- client/
|   |-- src/
|   |   |-- components/{common,intent,layout}/
|   |   |-- constants/
|   |   |-- hooks/
|   |   |-- pages/
|   |   |-- routes/
|   |   |-- services/
|   |   |-- stores/
|   |   |-- test/
|   |   `-- utils/
|   `-- package.json
|-- server/
|   |-- scripts/
|   |-- src/
|   |   |-- config/
|   |   |-- constants/
|   |   |-- controllers/
|   |   |-- middleware/
|   |   |-- models/
|   |   |-- policies/
|   |   |-- routes/
|   |   |-- services/
|   |   |-- utils/
|   |   `-- validators/
|   `-- package.json
|-- docs/
|   |-- context/
|   `-- existing architecture/database/auth docs
|-- README.md
`-- .gitignore
```
