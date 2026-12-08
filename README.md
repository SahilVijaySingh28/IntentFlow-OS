# IntentFlow OS

**Think it. Say it. Execute it.**

Spectov Hackathon 2026 · Web Development · **SNH-WD-05 WebIntentOS**

IntentFlow OS turns natural-language objectives into verified operations in an authenticated business workspace. Dashboard, Orders, Inventory, Customers, Business Analytics, and Reports are available alongside Ask IntentFlow.

**Deployment status** · The local release candidate passes automated checks. Public app and API URLs are pending an authorized push, hosting setup, and hosted smoke tests. See the [deployment guide](docs/deployment.md) and [source repository](https://github.com/SahilVijaySingh28/IntentFlow-OS).

## The problem and solution

A task such as analyzing failed orders and exporting a report can require several pages, duplicate filter choices, and an export. IntentFlow maps the objective to structured goals and builds a dependency plan from registered capabilities. It calls the same protected services as the manual UI, observes the resulting workspace, and records what happened.

## Mandatory requirements

| Requirement | Implemented evidence |
| --- | --- |
| Intent interpretation | Deterministic local parser, optional Gemini fallback, validated goals and context |
| Workflow generation | Dependency planning, scoped fact reuse, bounded cost-aware action selection |
| Permission validation | Current-account permissions, resource ownership, whole-plan checks, version-bound confirmations |
| Application and API execution | MongoDB-backed services, browser commands for navigation, filters, details, comparisons, and PDF export |
| State verification | Backend result contracts and write read-back, browser route and data checks, authenticated acknowledgments |
| Failure handling | Clarification, bounded read retries, safe resumption, stale-review renewal, uncertain-write inspection |
| Action History | Persistent, filtered audit events, workflow timeline, and dependency graph |

## Try it

1. Start the app locally or use the hosted evaluation URL when available. Sign in with the privately supplied synthetic manager account.
2. Open **Ask IntentFlow** or press **Ctrl+K**. Enter `Show all failed orders` and choose **Run objective**. The workflow opens Orders with the verified filter.
3. Enter `Analyze failed orders and generate a PDF report`. Open **View workflow details** to inspect the report steps, dependency graph, and history.
4. In Inventory, select three products and enter `Compare these selected products`. Use **Preview plan** if you want to review before execution.
5. For a sensitive demonstration on an approved disposable product, say `Increase the stock of this product by 50 units`. Review the exact change and approve it. For the read-only employee, the same operation is denied.
6. In Customers, open a profile and say `Show this customer's failed orders` or `Analyze this customer's purchasing activity`. An authorized manager can select two to five profiles and say `Compare these selected customers`.
7. In Analytics, run an inventory impact investigation or say `Identify products appearing in insufficient-stock failed orders from last month`. Follow up with `Show which of these products require restocking` or `Export this investigation as CSV`.

[Full demo guide](docs/demo-guide.md) · [Live browser evidence](docs/final-verification.md#authenticated-chrome) · [Action inventory](docs/action-registry.md)

[Dashboard](docs/screenshots/02-dashboard.png) · [Ask IntentFlow](docs/screenshots/03-ask-intentflow.png) · [PDF report workspace](docs/screenshots/09-generated-report.png)

## Architecture

```mermaid
flowchart LR
  Browser["React workspace and browser runner"] -->|Objective and context| API["Express API and JWT/RBAC"]
  API --> Intent["Local parser plus optional Gemini"]
  Intent --> Planner["Goals, dependency planner, and bounded read search"]
  Planner --> Policy["Authorization and confirmation"]
  Policy --> Engine["Execution and verification"]
  Engine --> Services["Orders, inventory, customer analytics and reports"]
  Services --> DB[("MongoDB Atlas")]
  Engine -->|Registered browser command| Browser
  Browser -->|State acknowledgment| API
  Engine --> History["Workflow history and audit events"]
  Engine --> Receipt["Atomic record receipts for supported writes"]
  History --> DB
  Receipt --> DB
```

The stack uses React, Vite, Tailwind CSS, React Router, Zustand, Axios, Recharts, jsPDF, Express, Mongoose, Zod, bcrypt, JWT, and the Google GenAI SDK. Tests use Vitest and Supertest. [Architecture, execution, and recovery diagrams](docs/architecture.md)

## Local installation

Use Node.js 22 and npm 10. The release was tested with Node.js 22.17.1 and npm 10.9.2.

Copy [server/.env.example](server/.env.example) to `server/.env` if one does not exist. Supply a MongoDB URI and private JWT secret before starting the server. Use [client/.env.example](client/.env.example) if the client needs a custom API address.

```powershell
cd server
npm ci
npm run dev
```

In a second terminal from the repository root:

```powershell
cd client
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). The local API listens on port 5000 by default. Use dedicated synthetic fixtures for write testing. Run the optional `db:seed` and `db:seed:users` scripts separately when initializing a new demo database. [Setup and environment reference](docs/deployment.md)

## Verification and performance

- The compound failed-order PDF benchmark used **5 manual interactions and 3 intent interactions**. The planner separately reduced **5 candidate actions to 4** by reusing failure analysis. The direct UI finished faster on all five single-run timings. [Benchmark method and results](docs/interaction-efficiency.md)
- The current initial JavaScript chunk is **430.08 kB (138.13 kB gzip)**. The largest chunk is the lazy chart module at **422.68 kB (120.18 kB gzip)**; the PDF exporter also loads on demand. The build reports no chunk-size warning.
- Final local checks passed **255 backend tests** with disposable loopback MongoDB databases, **50 frontend tests**, frontend lint and build, both package audits, database connectivity and read-only inspection. The ordinary synthetic data remained at 3 users, 50 products, 40 customers, 300 orders, 87 workflows, 982 audit logs, and 9 reports. [Step 19 verification](docs/step-19-verification.md)
- Customer profiles, purchasing activity, comparison, role-aware changes and PDF reports use the same services as customer intent actions. [Customer management](docs/customer-management.md) · [Customer intent execution](docs/customer-intent-execution.md) · [Architecture gap audit](docs/project-gap-analysis.md)
- Business Analytics combines recorded failures, customer activity, historical item prices and current stock. Reports can reuse an owned verified result and export bounded PDF or CSV outputs. [Advanced analytics](docs/advanced-analytics.md) · [Investigation workflows](docs/cross-module-investigations.md) · [Advanced reporting](docs/advanced-reporting.md) · [Step 16 verification](docs/step-16-verification.md)

## Security, limits, and future scope

Access tokens are kept in sessionStorage and expire. Logout clears the active browser session. Sensitive writes use optimistic record versions and server-side confirmation. Supported stock, order, customer, and report writes store operation receipts with their business records; recovery rechecks receipt and state evidence before marking an interrupted step committed. Missing evidence remains uncertain. The audit trail records bounded events and is append-oriented at the application level.

Coverage is limited to registered application actions and supported wording. Minimum-cost planning is proven only within the bounded, grounded read search space. Gemini is optional and defaults off on Render; core demo commands work through the local parser. The demo uses shared synthetic data and the API executes workflows in process. Customer deactivation preserves historical orders. Payments, refunds, external fulfillment, broader result selectors, and current hosted browser verification remain outside this release candidate. [Current limitations](docs/step-19-verification.md)
