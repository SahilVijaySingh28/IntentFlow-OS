# IntentFlow OS

**Think it. Say it. Execute it.**

IntentFlow OS is a business workspace built for the Spectov Hackathon 2026, problem **SNH-WD-05: WebIntentOS**. Users can manage orders, inventory, customers, analytics, and reports directly, or describe an objective in natural language. The app turns supported objectives into permission-checked workflows, executes registered actions, verifies the resulting state, and records an audit trail.

> **Release status:** This is a locally tested release candidate. It has not been pushed, deployed, or verified on public hosting. See the [release evidence](docs/step-19-verification.md) and [deployment guide](docs/deployment.md).

## What it does

| Workspace | Main capabilities |
| --- | --- |
| Dashboard | Database-backed operational summaries and charts. |
| Orders | Search, filter, inspect, analyze failures, and make authorized status changes. |
| Inventory | Search products, review stock, compare selections, and confirm stock changes. |
| Customers | Inspect profiles and purchase activity, compare customers, and make role-gated updates. |
| Business Analytics | Investigate order failures, related products, customer segments, and period performance. |
| Reports | Generate reports from authorized data and export supported PDF or CSV results. |
| Workflows | Review plans, approvals, progress, verified outputs, recovery status, and history. |
| Action History | Inspect persisted business and workflow events with role-aware access. |
| Profile | View the signed-in account and its permissions. |

**Ask IntentFlow** opens from the authenticated app or with **Ctrl+K**. Its examples fill the objective field; the user must choose **Run objective** or **Preview plan** to proceed. Examples are filtered by permission and page context.

### Seven WebIntentOS requirements

1. **Intent interpretation:** A deterministic parser converts supported language into validated structured goals. An optional Gemini fallback can interpret additional requests; its output is validated before planning.
2. **Workflow generation:** A dependency planner chooses registered actions, reuses compatible facts, and previews steps. Exact minimum-cost search applies only to eligible, grounded read segments.
3. **Permission validation:** The API checks the current account, role, resource ownership, and plan. Sensitive writes require separate, version-bound confirmation.
4. **Application and API execution:** Trusted services read or change MongoDB records. Registered browser commands navigate, filter, show results, and initiate supported exports.
5. **State verification:** The backend checks results and supported writes against stored state. The authenticated browser runner acknowledges the actual page and data it observed.
6. **Failure handling:** Clarification, bounded retries, safe resumption, stale-review renewal, and receipt-based reconciliation address supported interruptions. Unproven writes remain uncertain.
7. **Action history:** Workflows, step outcomes, and sanitized audit events are persisted and available through the app.

These work within the registered action and language scope. [Verification matrix](docs/step-19-verification.md) · [Action and goal registry](docs/action-registry.md)

## How an objective runs

```mermaid
flowchart LR
  User[User objective] --> Interpret[Local parser or optional Gemini]
  Interpret --> Goals[Validated goals and context]
  Goals --> Plan[Dependency planner]
  Plan --> Policy[Permissions and confirmation]
  Policy --> Engine[Workflow executor]
  Engine --> API[Business services]
  API --> DB[(MongoDB)]
  Engine --> Browser[Registered browser actions]
  Browser --> Verify[State acknowledgment]
  API --> Verify
  Verify --> History[Workflow and Action History]
```

The frontend is a React and Vite SPA using React Router, Zustand, Tailwind CSS, Recharts, and jsPDF. The Node.js API uses Express, Mongoose, Zod, JWT, bcrypt, and an optional Google GenAI integration. Client and server have separate package manifests. [Architecture](docs/architecture.md) · [Authentication and roles](docs/authentication-and-authorization.md)

## Run locally

### Prerequisites

- Node.js **22.17.1 or later within version 22** and npm 10. The candidate was checked with Node.js 22.17.1 and npm 10.9.2.
- A reachable MongoDB instance or Atlas database. Use synthetic data and a separate disposable database for write-oriented tests.
- Two terminals, one for `server` and one for `client`.

### Configure and start the API

Copy `server/.env.example` to `server/.env`. Set `MONGODB_URI` to a private connection string and set a unique `JWT_SECRET` of at least 32 bytes. Keep `CLIENT_URL=http://localhost:5173` for the default local frontend. Never commit `.env` files or put private keys in `VITE_*` variables.

Gemini is optional. `GEMINI_ENABLED=false` keeps supported local objectives working without provider calls. To use Gemini, set `GEMINI_ENABLED=true` and provide `GEMINI_API_KEY` in the **server** environment. Provider calls may incur usage; the release configuration defaults to off.

From the repository root:

```powershell
cd server
npm ci
npm run dev
```

The API listens on port **5000** by default. `/api/health` checks liveness; `/api/ready` also checks the database.

### Start the frontend

In a second terminal from the repository root:

```powershell
cd client
npm ci
npm run dev
```

Open <http://localhost:5173>. The default `client/.env.example` points to `http://localhost:5000/api`; copy it to `client/.env` only if you need an override. Public registration is disabled by default.

### Demo accounts and data

Seed commands are **manual**. Review [server/.env.example](server/.env.example) and [account provisioning](docs/authentication-and-authorization.md) before setting private seed passwords and running `npm run db:seed` or `npm run db:seed:users` from `server`. Only use a database you intend to populate. Application startup does not seed automatically. Share evaluation credentials privately.

### Checks

Run each command inside the indicated package directory.

| Directory | Command | Purpose |
| --- | --- | --- |
| `server` | `npm test` | API, policy, planner, and workflow tests; isolated database tests skip unless their test URI is set. |
| `server` | `npm run db:check` | Check configured database connectivity. |
| `server` | `npm run db:inspect` | Read-only inspection of demo data. |
| `client` | `npm test` | Frontend component and browser-command contract tests. |
| `client` | `npm run lint` | Frontend lint check. |
| `client` | `npm run build` | Production client build. |

The full isolated backend suite uses `STEP11_TEST_MONGODB_URI` pointing to a **disposable** MongoDB database. Its tests create and clean up data; never point it at the ordinary demo database. The last full local run passed **255 backend tests** and **50 frontend tests**; lint, build, both dependency audits, database checks, and local HTTP smoke tests also passed. See the [verification record](docs/step-19-verification.md) for test boundaries and bundle sizes.

## Representative objectives

Sign in with an authorized demo account, open **Ask IntentFlow**, and try:

| Objective | Expected result |
| --- | --- |
| `Show all failed orders` | Orders opens with the failed-order scope and a persisted workflow. |
| `Show failed orders from the last seven days` | Orders applies verified date and status filters. |
| `Analyze failed orders and generate a PDF report` | Analysis and report steps run; inspect the report, workflow details, and Action History. |
| `Compare these selected products` | Select products in Inventory first, then inspect their ordered comparison. |
| `Show this customer's failed orders` | Open a customer profile first; the objective uses that customer context. |
| `Identify products appearing in insufficient-stock failed orders from last month` | Analytics presents the investigation and related records. |
| `Increase the stock of this product by 50 units` | On an authorized disposable product, review the proposed change before confirming. |

The employee role can read permitted data but cannot perform restricted changes. For a presentation, follow the [five-minute demo guide](docs/demo-guide.md). Earlier authenticated browser screenshots in [docs/screenshots](docs/screenshots) show a prior build, not the current hosted release.

## Security and reliability

- JWT tokens authenticate protected requests, and the API reloads the current account. The client stores its token in `sessionStorage`.
- Server-side roles and ownership policies enforce access even if a UI control is bypassed. Sensitive writes use record versions and explicit confirmation.
- CORS allows the configured frontend origin. The API uses Helmet headers, body limits, rate limits, and sanitized errors.
- Supported stock, order, customer, and report mutations store operation receipts with their business records. Recovery checks matching receipts and current state before concluding an interrupted write committed.
- Workflow and audit records are separate writes from business effects. Missing evidence remains an explicit uncertainty rather than triggering automatic replay.
- Independent backend reads run in bounded batches. Live progress uses an authenticated stream with polling fallback.

See [execution and recovery](docs/architecture.md) and [durability guarantees](docs/durable-execution.md) for precise contracts.

## Deployment

The repository includes [render.yaml](render.yaml) for the API and [client/vercel.json](client/vercel.json) for the SPA. The planned setup is **Render + Vercel + MongoDB Atlas**. Gemini and automatic seeding are disabled by default.

The local release candidate is on `feature/extended-intentflow`; the stable `main` checkpoint remains separate. No public application or API URL is verified. When deployment is authorized, publish the reviewed commit, configure private backend settings and exact frontend/API origins, allowlist the actual Render outbound addresses in Atlas, and run authenticated hosted smoke tests before sharing a submission URL. The complete sequence and environment checklist are in the [deployment guide](docs/deployment.md). Keep credentials out of the repository and ordinary chat messages.

## Known limits

- Natural-language support is bounded by registered goals, recognized phrasing, available context, and the current user's permissions. Ambiguous requests can require clarification.
- Minimum-cost planning is proven only for the eligible bounded read search, not every conditional or mutating workflow.
- Durable receipts cover supported business effects, not universal exactly-once execution across workflow and audit collections.
- General result selectors, including broader highest/lowest and arbitrary selected-record forms, are unfinished. The documented ranked product comparison is supported.
- Fresh authenticated browser regression on this candidate and public hosted verification have not yet run. Earlier browser evidence is for prior builds.
- Saved workflows, reusable templates, favourites, undo, and voice commands were deliberately deferred. Payments, refunds, and external fulfillment integrations are outside this demo's scope.

## Documentation

| Document | Use |
| --- | --- |
| [Architecture](docs/architecture.md) | System components, workflow contracts, and diagrams. |
| [Action registry](docs/action-registry.md) | Supported actions, goals, facts, and browser commands. |
| [Deployment](docs/deployment.md) | Hosting setup, environment values, and live checks. |
| [Demo guide](docs/demo-guide.md) | Judge walkthrough and presentation sequence. |
| [Submission text](docs/submission.md) | Draft wording to finalize after deployment. |
| [Step 19 verification](docs/step-19-verification.md) | Latest test evidence, feature status, and remaining limits. |

Source repository: <https://github.com/SahilVijaySingh28/IntentFlow-OS>. The extended candidate remains local until a push is authorized.
