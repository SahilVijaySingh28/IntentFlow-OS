# IntentFlow OS

**Think it. Say it. Execute it.**

IntentFlow OS is a natural-language business workspace built for the **Spectov Hackathon 2026**, problem **SNH-WD-05: WebIntentOS**. A user can work manually in Orders, Inventory, Customers, Analytics, and Reports, or describe an objective in **Ask IntentFlow**. The app interprets supported language, plans registered actions, checks permissions, executes real application operations, verifies the result, and records what happened.

> **Deployment status on December 8, 2026:** The release candidate was merged into GitHub `main` through pull request #1. The [public frontend](https://intent-flow-os.vercel.app/login) and [Render API](https://intentflow-os.onrender.com/api/health) are online. Public HTTP, database readiness, and exact-origin CORS checks pass. Authenticated browser workflows and official hackathon submission are **not yet verified**. Gemini is optional and disabled in the prepared Render configuration.

## The problem and the solution

A business task such as investigating failed orders and exporting a report normally requires navigation, filters, repeated analysis, and a download. A chat response alone cannot prove that work happened. IntentFlow OS maps the user's objective to structured goals and trusted actions. It calls the same protected business services used by the manual UI, opens the relevant workspace, checks the actual state, and saves a workflow and audit trail.

For example, `Analyze failed orders and generate a PDF report` can reuse the verified failure analysis as a prerequisite to report generation. The user can inspect the plan, outputs, report, and Action History.

## Hackathon requirements

The seven WebIntentOS requirements are implemented within the documented action scope. The table maps each requirement to working behavior, source, and a demo.

| Requirement | Implementation and proof | Demo |
| --- | --- | --- |
| **1. Intent interpretation** | `server/src/engine/localIntentParser.js`, `intentValidator.js`, and the optional `geminiInterpreter.js` produce validated structured goals. Missing inputs can trigger clarification. Parser and provider-contract tests passed. | `Show all failed orders` |
| **2. Workflow generation** | `workflowPlanner.js`, `boundedReadPlanner.js`, and `workflowValidator.js` build dependency plans from registered actions and reuse compatible facts. The eligible read search has a bounded minimum-cost guarantee; other paths use a validated feasible plan. | `Analyze failed orders and generate a PDF report` |
| **3. Permission validation** | The current account, role, ownership, action requirements, and sensitive approvals are checked on the server through `permissionEngine.js`, policies, and `confirmationEngine.js`. Role tests passed. | An employee attempts a stock update and is denied. |
| **4. Application/API execution** | `server/src/actions/` dispatches to MongoDB-backed business services. `client/src/engine/` runs allowlisted navigation, filters, detail views, comparison, and export commands. Integration tests cover reads and writes. | Compare selected products or confirm a disposable stock change. |
| **5. State verification** | `stateVerifier.js` checks backend outcomes and supported write read-back. The browser runner acknowledges the actual loaded route and data through an authenticated protocol. | Apply a failed-order filter, then inspect the verified step. |
| **6. Failure handling** | Clarification, bounded retries, safe resume, stale-review renewal, and receipt reconciliation handle supported interruptions. Fault-injection tests passed. Possible writes without proof remain uncertain. | Omit a SKU, answer the clarification, then inspect the workflow. |
| **7. Action History** | Workflow steps and sanitized events are persisted through the audit service and shown in the Workflows and Action History workspaces. Ownership and pagination are tested. | Open the completed workflow's Action History. |

Earlier authenticated browser runs demonstrated these flows on prior builds. A fresh authenticated browser regression of this exact release candidate has **not** been completed.

## Application workspaces

| Workspace | User-facing functionality |
| --- | --- |
| **Dashboard** | Database-backed operational summaries, trends, and navigation. |
| **Orders** | Search, filter, sort, paginate, inspect details, analyze failures, and make authorized status changes. |
| **Inventory** | Browse products, inspect stock, find restocking needs, compare selections, and confirm stock changes. |
| **Customers** | Browse and inspect profiles, related orders, purchasing activity, comparisons, and role-gated profile changes. |
| **Business Analytics** | Investigate failed orders, related products, inventory impact, customer segments, and period performance. |
| **Reports** | Generate authorized reports from live or verified results; view and export supported PDF/CSV artifacts. |
| **Workflows** | View planned steps, confirmation requests, live progress, dependency graph, results, recovery state, and history. |
| **Action History** | Filter and inspect permitted persisted business and workflow events. |
| **Profile** | View account details and current permissions. |

**Ask IntentFlow** opens from the authenticated shell or with **Ctrl+K**. Suggested commands are grouped by business area and filtered by permissions and current context. Clicking one only fills the objective field. **Run objective** starts eligible work; **Preview plan** shows it first. Sensitive writes always stop for review and explicit confirmation.

### Representative objectives

| Objective | Context and expected result |
| --- | --- |
| `Show all failed orders` | Opens Orders with the failed scope and a persisted workflow. |
| `Show failed orders from the last seven days` | Applies verified status and date filters; an empty result is valid. |
| `Analyze failed orders and generate a PDF report` | Reuses analysis, creates an authorized report, and initiates the PDF export. |
| `Compare these selected products` | Select products in Inventory first; the comparison preserves selection order. |
| `Increase the stock of this product by 50 units` | Open an approved disposable product; inspect the exact change and version before confirming. |
| `Show this customer's failed orders` | Open a customer profile first; the goal uses that verified customer context. |
| `Analyze this customer's purchasing activity` | Calculates authorized customer activity from related orders. |
| `Identify products appearing in insufficient-stock failed orders from last month` | Opens the cross-module investigation with related records. |
| `Show which of these products require restocking` | Uses a permitted, verified prior investigation result. |

Supported language is bounded. The app asks for missing facts or reports unsupported objectives instead of executing arbitrary model-generated code.

## Architecture

```mermaid
flowchart LR
  User[Authenticated user] --> UI[React workspaces and Ask IntentFlow]
  UI --> API[Express API with JWT and RBAC]
  API --> Interpreter[Local parser and optional Gemini]
  Interpreter --> Goals[Validated goals and context]
  Goals --> Planner[Trusted action registry and planner]
  Planner --> Policy[Permissions and confirmation]
  Policy --> Executor[Versioned workflow executor]
  Executor --> Services[Business services]
  Services --> Mongo[(MongoDB)]
  Executor --> Browser[Allowlisted browser commands]
  Browser --> UI
  Browser --> Evidence[Authenticated state acknowledgment]
  Services --> Evidence
  Evidence --> History[Workflow and Action History]
  History --> Mongo
```

The frontend is a React/Vite SPA with React Router, Zustand, Tailwind CSS, Axios, Recharts, and jsPDF. The backend uses Node.js, Express, Mongoose, Zod, bcrypt, JWT, and an optional Google GenAI SDK. Tests use Vitest, Testing Library, and Supertest. Each package has its own `package.json` and lockfile.

A workflow stores structured goals, scoped context, steps, dependencies, claims, attempts, results, and verification state. Only registered action IDs can run. Facts retain parameters, owner, reference time, and provenance, so one user's or period's result cannot silently satisfy another scope. The planner may reuse a compatible verified prerequisite. For eligible grounded read segments, bounded uniform-cost search finds the lowest registered action cost within its search space; other workflows retain the dependency planner.

The server checks permissions before execution and again at relevant boundaries. Sensitive order, inventory, and customer changes use current record versions and separate approval. Backend writes are read back. Browser steps wait for the destination workspace to load and send an authenticated acknowledgment tied to the issued command and plan version.

Supported stock, order, customer, and report mutations store bounded operation receipts atomically with their business records. On interrupted execution, a matching receipt plus current state can establish that a write committed without replaying it. Missing or conflicting evidence keeps the outcome uncertain. Workflow and audit writes are separate, so this is not a universal exactly-once guarantee. Independent ready reads run in batches of at most three per workflow and six process-wide. Live progress uses an authenticated stream with polling fallback.

### Data and access

MongoDB contains seven principal collections: `users`, `products`, `customers`, `orders`, `workflows`, `action_logs`, and `reports`. Orders reference customers and preserve bounded historical product/price snapshots. Money is stored as non-negative integer **paise**; timestamps are stored in UTC and business periods use the India-local calendar. The demo dataset is synthetic.

| Capability | Admin | Manager | Employee |
| --- | --- | --- | --- |
| Read dashboard, orders, and inventory | Yes | Yes | Yes |
| Update orders or stock | Yes | Yes | No |
| Cancel orders | Yes | No | No |
| Read customer profiles | Yes | Yes | Limited by field and action |
| Generate reports | Yes | Yes | No |
| Run permitted intents | Yes | Yes | Yes |
| Read all users' workflows, reports, or audit events | Yes | No | No |

These are broad role summaries; the API also checks exact permissions and resource ownership. Passwords are hashed with bcrypt. HS256 access tokens have issuer, audience, expiry, and unique ID; protected requests reload the current user, so role changes and deactivation take effect. The client keeps its access token in `sessionStorage`. Registration is disabled by default. The API uses exact-origin CORS, Helmet, request limits, rate limiting, no-store API responses, and sanitized server errors.

## Local setup

### Requirements

- Node.js **22.17.1 or later within version 22** and npm 10. Verification used Node.js 22.17.1 and npm 10.9.2.
- A reachable local MongoDB or Atlas database. Use synthetic demo data; use a **separate disposable database** for tests that write.
- Two terminals, one for the API and one for the SPA.

### 1. Server

Copy [server/.env.example](server/.env.example) to `server/.env`. At minimum, set a private `MONGODB_URI` and a unique `JWT_SECRET` of at least 32 bytes. Keep `CLIENT_URL=http://localhost:5173` for the default local frontend. Do not commit `.env`.

```powershell
cd server
npm ci
npm run dev
```

The API listens on port **5000** by default. `GET /api/health` checks liveness; `GET /api/ready` checks database readiness.

### 2. Client

In a second terminal from the repository root:

```powershell
cd client
npm ci
npm run dev
```

Open <http://localhost:5173>. The default client API address is `http://localhost:5000/api`. Copy [client/.env.example](client/.env.example) to `client/.env` only when an override is needed.

### 3. Accounts and seed data

The seed commands are manual and guarded. Only run them against a database you intend to populate. Set demo account passwords privately according to `server/.env.example`, then use `npm run db:seed` or `npm run db:seed:users` from `server` as appropriate for that database. Startup does **not** seed automatically. Share judge credentials through a private channel, never in the repository or public README.

### Environment settings

| Variable | Location and meaning |
| --- | --- |
| `MONGODB_URI`, `MONGODB_DB_NAME` | Server only; private MongoDB connection and selected database. |
| `JWT_SECRET` | Server only; unique secret of at least 32 bytes. |
| `CLIENT_URL` | Server; exact frontend origin, without a path. Production requires HTTPS. |
| `NODE_ENV`, `PORT` | Server; `production` on hosting and platform-provided port. |
| `ALLOW_PUBLIC_REGISTRATION` | Server; keep `false` for the hackathon demo. |
| `SEED_DEMO_USERS`, `ALLOW_PRODUCTION_SEED` | Server; keep `false` at ordinary runtime. |
| `GEMINI_ENABLED`, `GEMINI_API_KEY` | Server; optional provider integration, disabled by default. |
| `VITE_API_URL` | Client; public API base URL ending in `/api`. Production Vercel build requires HTTPS. |
| `VITE_ALLOW_PUBLIC_REGISTRATION` | Client display flag; keep `false` unless registration is deliberately enabled server-side. |

Other bounded timeout, JWT, database-pool, bcrypt, and rate-limit defaults are listed in `server/.env.example`. Never put MongoDB credentials, JWT secrets, or Gemini keys in a `VITE_*` value. With `GEMINI_ENABLED=false`, core supported requests use the local interpreter without provider usage. To test Gemini deliberately, enable it and supply the key privately on the server; provider calls may consume quota.

## Verification

Run commands from their package directories.

| Directory | Command | Purpose |
| --- | --- | --- |
| `server` | `npm test` | Unit, API, policy, planner, and workflow tests. |
| `server` | `npm run db:check` | Check configured DB connectivity. |
| `server` | `npm run db:inspect` | Read-only synthetic database inspection. |
| `server` | `npm audit --audit-level=low` | Dependency audit. |
| `client` | `npm test` | Component and browser-command contract tests. |
| `client` | `npm run lint` | Frontend lint. |
| `client` | `npm run build` | Production bundle. |
| `client` | `npm audit --audit-level=low` | Dependency audit. |

The full isolated backend suite needs `STEP11_TEST_MONGODB_URI` pointing to a disposable local database. Do **not** point it to the ordinary demo database; integration tests create and clean up records.

**Last local result, December 8, 2026:** 255/255 backend tests passed with disposable MongoDB, 50/50 frontend tests passed, frontend lint/build passed, and both audits reported zero vulnerabilities. The ordinary synthetic database passed connectivity and read-only inspection: 3 users, 50 products, 40 customers, 300 orders, 87 workflows, 982 action logs, and 9 reports. Local API `/api/health` and `/api/ready` returned 200. A built Vite preview served SPA routes and proxied `/api/health`; configured-origin CORS was allowed and an unrelated origin was not. The final initial JS chunk was 430.08 kB (138.13 kB gzip).

**Hosted HTTP checks, December 8, 2026:** The Vercel `/login` route returned HTTP 200. Its built JavaScript points to `https://intentflow-os.onrender.com/api`. Render `/api/health` returned HTTP 200, `/api/ready` returned HTTP 200 with `database.status=connected`, and an OPTIONS preflight from `https://intent-flow-os.vercel.app` returned HTTP 204 with that exact `Access-Control-Allow-Origin`. These checks establish routing, configuration, and database connectivity; they do not establish that login, authorized workflows, downloads, or browser state verification succeed on the hosted app.

Earlier authenticated Chrome demonstrations verified filtered orders, product comparison, a PDF download, stock preview/recovery, employee denial, workflow graph, and Action History on prior builds. [Screenshots: login](docs/screenshots/01-login.png) · [Dashboard](docs/screenshots/02-dashboard.png) · [Ask IntentFlow](docs/screenshots/03-ask-intentflow.png) · [Workflow timeline](docs/screenshots/08-workflow-timeline.png) · [Action History](docs/screenshots/10-action-history.png). Fresh current-build and hosted screenshots remain to be captured.

### Measured interaction results

| Local scenario | Manual interactions | Intent interactions | Observation |
| --- | ---: | ---: | --- |
| Failed-order analysis and PDF | 5 | 3 | 40% fewer interactions in the recorded path. |
| Failure, inventory, and PDF investigation | 8 | 3 | 62.5% fewer interactions in the recorded path. |
| Current versus previous business period report | 7 | 3 | About 57.1% fewer interactions in the recorded path. |

The manual UI had lower latency in those recorded trials. In the failed-order PDF plan, one compatible analysis was reused: five candidate actions became four scheduled actions. Counts describe the tested paths, not a universal speed claim.

## Five-minute judge demo

1. **0:00 — Problem and UI.** Sign in as a manager, show Dashboard and Ask IntentFlow. Explain that examples populate the field and that a workflow performs real application actions.
2. **0:35 — Intent and navigation.** Run `Show all failed orders`. Show the Orders filter, actual count, and saved workflow.
3. **1:15 — Multi-step execution.** Run `Analyze failed orders and generate a PDF report`. Open the report, PDF, workflow steps, graph, and Action History. Point to the verified result and reused analysis.
4. **2:15 — Context.** In Inventory select three products, then run `Compare these selected products`. Show that the comparison uses the selection.
5. **3:00 — Permission and confirmation.** On an approved disposable product, preview `Increase the stock of this product by 50 units`. Show current/proposed values and record version. On a shared demo database, stop before changing stock.
6. **3:45 — Clarification.** Request a stock change without a selected product; supply a verified disposable SKU when asked. The same workflow continues toward confirmation.
7. **4:20 — RBAC.** Sign in as an employee and attempt the same restricted stock change. Show the denial and the permitted history view.
8. **4:50 — Close.** State the measured interaction result and current limits. Use actual on-screen counts and downloaded artifacts.

A short submission video can use the same sequence. Provide the verified public app URL and manager/employee credentials privately only after hosted testing. Do not describe the project as submitted until the actual submission is complete.

## Public deployment and remaining checks

GitHub `main` contains the release candidate. The [Vercel frontend](https://intent-flow-os.vercel.app/login) and [Render API](https://intentflow-os.onrender.com/api/health) are publicly reachable, and the API reports its MongoDB connection ready. [render.yaml](render.yaml) records the prepared API settings and [client/vercel.json](client/vercel.json) records the SPA build and rewrite. The Render service was configured through its Web Service form. The frontend build uses `VITE_API_URL=https://intentflow-os.onrender.com/api`; Render permits `CLIENT_URL=https://intent-flow-os.vercel.app`. Gemini and automatic seeding were disabled in the prepared configuration; check the actual Render dashboard values before relying on those settings.

Before sharing the app as a verified hackathon submission:

1. Confirm manager and employee evaluation accounts exist in the selected Atlas database. Supply credentials only through a private evaluation channel.
2. Sign in as manager on the hosted frontend, reload, and open Dashboard, Orders, Inventory, Customers, Analytics, Reports, Workflows, Action History, and Profile directly. Test browser back and forward.
3. Run a filtered-order workflow, a multi-step PDF report workflow, a product comparison, and one clarification. Confirm persisted step evidence, downloads, and Action History. Use a designated disposable record for any confirmed write.
4. Sign in as employee and verify a restricted stock update is denied. Check role-sensitive page access and ownership.
5. Revisit the site after Render's free-service idle period and check session recovery. Capture fresh screenshots or video from the hosted version.
6. Finalize the submission with the actual frontend URL and privately supplied judge credentials. Do not claim official submission until it is completed.

## Limits and deferred scope

- Supported natural language is bounded by registered goals, recognized phrasing, verified context, and current permissions. General highest/lowest, arbitrary selected-record, and broader result selectors are unfinished; verified ranked product comparison is supported.
- The bounded minimum-cost proof applies only to eligible grounded read segments. Conditional and mutating workflows have validated plans without a global optimum claim.
- Receipts cover supported stock, order, customer, and report effects. They do not make workflow, audit, and business records one atomic transaction or guarantee universal exactly-once execution.
- The API executes workflows in process. The demo is not a distributed worker platform. Missing evidence after an interrupted write stays uncertain.
- The synthetic dataset represents recorded business facts. Real payment, refund, fulfillment, and external CRM integrations are outside this hackathon demo.
- Saved workflows, reusable templates, favourites, undo/compensating actions, and voice input were deliberately deferred.
- The public app and API pass basic hosted HTTP, database-readiness, and CORS checks. Authenticated hosted workflows, downloads, account switching, and the official submission remain unverified.

Source repository: <https://github.com/SahilVijaySingh28/IntentFlow-OS>. GitHub `main` includes the extended release candidate through pull request #1.
