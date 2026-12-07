# IntentFlow OS

IntentFlow OS is an intent-based web navigation system that converts natural-language objectives into secure, verifiable application workflows. The project demonstrates the WebIntentOS problem statement for the Spectov Hackathon 2026.

- Hackathon: Spectov Hackathon 2026
- Track: Web Development
- Problem statement ID: SNH-WD-05
- Tagline: Think it. Say it. Execute it.

## Technology stack

- React, Vite, Tailwind CSS, React Router, Zustand
- Express, MongoDB/Mongoose, JWT, Zod
- Vitest and Supertest
- Google GenAI SDK for later intent interpretation integration

## Current development status

Open Ask IntentFlow, enter “Show failed orders from the last seven days,” and choose **Run objective**. IntentFlow opens Orders, applies the filters, and verifies the loaded result. **Preview plan** is available when you want to review the steps first. Stock and order changes require approval. Workflow Details shows progress and recovery, and Action History lists persisted events.

See [workflow recovery](docs/workflow-recovery.md), [Action History](docs/action-history.md), and [Chrome benchmarks](docs/interaction-efficiency.md).

The dashboard provides protected date-range analytics, previous-period comparisons, delivered-and-paid sales, order and payment distributions, failed-order analysis, inventory snapshots, historical top products and recent orders. Inventory supports URL-backed filters, optimistic stock mutations and selected-product comparison. Reports support sales, failed-order, inventory, low-stock and product-comparison snapshots with PDF export from the Reports workspace. Local interpretation works independently of Gemini.

## Prerequisites

- Node.js 20 or 22 LTS
- npm 10 or newer
- Git
- A MongoDB Atlas M0 cluster for live verification

## Install dependencies

```powershell
cd client
npm install

cd ../server
npm install
```

## MongoDB Atlas setup

1. Create or sign in to a MongoDB Atlas account.
2. Create a project named `IntentFlow OS`.
3. Create an M0 Free Tier cluster.
4. Create a dedicated database user with access limited to the `intentflow_os` database when supported by your setup.
5. Add only trusted development IP addresses to Network Access.
6. Copy the MongoDB driver connection string.
7. URL-encode reserved characters in the database username or password.
8. Set `MONGODB_URI` in `server/.env`.

Example format, with placeholders only:

```text
mongodb+srv://<database-user>:<url-encoded-password>@<cluster-host>/intentflow_os
```

Do not paste credentials into chat or commit `server/.env`. The database may not appear in Atlas until a later step creates its first collection or document.

## Environment configuration

Copy `.env.example` files only if local environment files do not exist. Actual `.env` files are ignored by Git.

Server variables:

- `PORT=5000`
- `NODE_ENV=development`
- `CLIENT_URL=http://localhost:5173`
- `MONGODB_URI=`
- `MONGODB_DB_NAME=intentflow_os`
- `DB_SERVER_SELECTION_TIMEOUT_MS=10000`
- `DB_MAX_POOL_SIZE=10`
- `DB_MIN_POOL_SIZE=0`
- `SHUTDOWN_TIMEOUT_MS=10000`
- `JWT_SECRET=`
- `GEMINI_API_KEY=`
- `GEMINI_ENABLED=false`
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `GEMINI_TIMEOUT_MS=10000`
- `GEMINI_MAX_OUTPUT_TOKENS=1024`
- `SEED_DEMO_USERS=false`
- `SEED_ADMIN_PASSWORD=`
- `SEED_MANAGER_PASSWORD=`
- `SEED_EMPLOYEE_PASSWORD=`
- `ALLOW_PRODUCTION_SEED=false`
- `JWT_SECRET=`
- `JWT_EXPIRES_IN=2h`
- `JWT_ISSUER=intentflow-os`
- `JWT_AUDIENCE=intentflow-os-api`
- `BCRYPT_ROUNDS=12`
- `ALLOW_PUBLIC_REGISTRATION=false`
- `AUTH_RATE_LIMIT_WINDOW_MS=900000`
- `AUTH_LOGIN_RATE_LIMIT_MAX=15`
- `AUTH_REGISTER_RATE_LIMIT_MAX=5`

Client variables:

- `VITE_API_URL=http://localhost:5000/api`

Never place credentials or secrets in `VITE_*` variables.

## Start frontend

```powershell
cd client
npm run dev
```

Open http://localhost:5173.

## Start backend

Configure `MONGODB_URI`, then start the API:

```powershell
cd server
npm run dev
```

The API waits for its initial MongoDB connection before listening for HTTP requests.

## Verify MongoDB independently

```powershell
cd server
npm run db:check
```

This command connects to the configured database, performs a lightweight ping, reports the configured database name, and disconnects safely.

## Seed and inspect synthetic data

```powershell
cd server
npm run db:seed
npm run db:inspect
```

The seed is deterministic and repeatable. It uses stable seed identifiers and `$setOnInsert` upserts, so a repeated run does not create duplicate records or overwrite existing records. The seed writes 50 products, 40 customers and 300 synthetic orders. It creates no workflows, action logs or reports.

Production seeding is rejected unless `ALLOW_PRODUCTION_SEED=true` and `MONGODB_DB_NAME=intentflow_os`. Demo users are disabled unless `SEED_DEMO_USERS=true`; when enabled, all three demo passwords must be explicitly configured and contain at least 12 characters.

Do not run the seed script automatically during server startup.

For schema relationships, validation rules, index strategy and synthetic data characteristics, see [docs/database-design.md](docs/database-design.md).

For implementation details, see [docs/inventory-management.md](docs/inventory-management.md), [docs/report-generation.md](docs/report-generation.md), [docs/business-capabilities.md](docs/business-capabilities.md), [docs/action-registry.md](docs/action-registry.md), [docs/intent-interpretation.md](docs/intent-interpretation.md), [docs/workflow-planner.md](docs/workflow-planner.md), and [docs/execution-engine.md](docs/execution-engine.md).

## Frontend architecture

The React application uses React Router, Zustand, Axios and Tailwind CSS. It includes login, session restoration, protected and permission routes, responsive sidebar navigation, theme management, profile data, a future intent palette and development-stage business page shells.

```powershell
cd client
npm run test
npm run lint
npm run build
npm run dev
```

Frontend authentication tests use mocks and do not access MongoDB. For the frontend architecture, route hierarchy and session security decisions, see [docs/frontend-architecture.md](docs/frontend-architecture.md).

## Authentication endpoints

- `POST /api/auth/register` - ordinary employee registration when public registration is enabled
- `POST /api/auth/login` - active-account login with JWT access token
- `GET /api/auth/me` - authenticated profile and current permissions

Registration is disabled by default. Public registration cannot assign admin or manager roles. Authentication responses are not cached.

Logout is implemented on the frontend by clearing the access token because this step uses stateless JWT access tokens. Existing tokens remain valid until expiry or account deactivation/signing-secret change.

## Demo account provisioning

Set `SEED_DEMO_USERS=true` and configure `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD` and `SEED_EMPLOYEE_PASSWORD` privately in `server/.env`. Each password must meet the shared 12-character, 72-byte validation rules.

```powershell
cd server
npm run db:seed:users
```

This command creates only the reserved admin, manager and employee demo accounts. It does not reseed business data or overwrite existing passwords or roles.

Do not put demo passwords or JWT secrets in the public README or `VITE_*` frontend variables.

For authentication flows and permissions, see [docs/authentication-and-authorization.md](docs/authentication-and-authorization.md).

## API endpoints

- `GET /` - API running status
- `GET /api/health` - Express liveness; does not depend on MongoDB
- `GET /api/ready` - Database readiness; returns 503 when MongoDB is unavailable
- `GET /api/dashboard/overview` - Protected database-backed analytics overview; requires `dashboard:read`
- `GET /api/orders` - Protected paginated order search and filters; requires `orders:read`
- `GET /api/orders/:id` - Protected order details; requires `orders:read`
- `PATCH /api/orders/:id/status` - Authorized fulfillment status update; requires `orders:update`
- `POST /api/orders/:id/cancel` - Administrator cancellation; requires `orders:cancel`
- `GET /api/products` - Inventory listing and filters; requires `inventory:read`
- `GET /api/products/:id` - Sanitized product details; requires `inventory:read`
- `POST /api/products/compare` - Two-to-five product comparison; requires `inventory:read` and `inventory:compare`
- `PATCH /api/products/:id/stock` - Optimistic stock mutation; requires `inventory:update`
- `POST /api/reports/generate` - Generate a stored report snapshot; requires `reports:generate`
- `GET /api/reports` - List authorized reports; requires own-report or cross-user report permission
- `GET /api/reports/:id` - Retrieve an authorized report; rechecks ownership and permissions
- `POST /api/intents/interpret` - Interpret a natural-language objective without executing business mutations; requires `intents:execute`
- `GET /api/intents/capabilities` - Return sanitized registered action metadata; requires `intents:execute`
- `POST /api/workflows/start` — Plan and automatically run an eligible objective, or request a preview
- `POST /api/workflows/:id/clarify` — Answer a question on an existing workflow
- `POST /api/workflows/:id/resume` — Resume recoverable steps or renew a stale confirmation
- `GET /api/workflows/:id/reconciliation` — Inspect an uncertain write and the current record
- `GET /api/audit` — List authorized persisted action events
- `POST /api/workflows/plan` - Generate and persist a validated executable workflow; requires `intents:execute`
- `GET /api/workflows` - List authorized workflows
- `GET /api/workflows/:id` - Retrieve authorized workflow details
- `POST /api/workflows/:id/confirm` - Approve or reject exact server confirmation
- `POST /api/workflows/:id/execute` - Atomically start or continue a workflow
- `POST /api/workflows/:id/cancel` - Prevent unstarted workflow steps from executing
- `POST /api/workflows/:id/steps/:stepId/acknowledge` - Record verified browser state or a browser failure
- `POST /api/workflows/:id/steps/:stepId/claim` - Reserve a PDF download attempt

See [frontend workflow execution](docs/frontend-workflow-execution.md) for context capture, workspace verification and demonstrations.

Dashboard ranges are `today`, `yesterday`, `last_7_days`, `last_30_days`, `last_90_days`, `this_month`, `last_month`, `all_time`, and `custom`. Custom ranges use `startDate=YYYY-MM-DD` and `endDate=YYYY-MM-DD`.

Realized sales means delivered and paid orders, attributed to `completedAt`, and measured in integer paise using `totalAmountPaise`. Inventory health is a current snapshot: active products with stock greater than reorder level are healthy, stock greater than zero and less than or equal to reorder level is low, and stock equal to zero is out of stock.

## Database troubleshooting

- Missing URI: add `MONGODB_URI` to `server/.env`.
- Authentication failure: verify the database username, password, URL encoding and database access.
- Connection timeout: verify the cluster state, Network Access IP list, DNS and internet access.
- Invalid URI: use `mongodb://` or `mongodb+srv://` syntax.
- Frontend database status unknown: the backend may be unreachable.

## Security considerations

- Atlas credentials remain outside Git and the browser bundle.
- Restrict Atlas Network Access to trusted addresses.
- Use a dedicated database user rather than Atlas account credentials.
- Health logs avoid connection strings and credentials.
- Readiness responses do not expose topology or database errors.
