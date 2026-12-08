# Step 19 release verification

December 8, 2026. Local candidate: `feature/extended-intentflow`. The protected `main` checkpoint remains `889d71b`. Step 18 code was preserved in `a5b3687` before release preparation. Public deployment and submission are pending.

## Actual status

| Area | Status | Evidence and boundary |
| --- | --- | --- |
| Dashboard, Orders, Inventory, Customers, Analytics, Reports, Workflows, Action History, Profile | Implemented and automated-test verified | Database-backed routes, services and lazy React workspaces; earlier authenticated Chrome evidence in [Step 16](step-16-verification.md) and [final baseline](final-verification.md). Current Step 19 browser regression is blocked by unavailable computer access. |
| Local intent, structured goals, conditional objectives, follow-ups, clarification | Implemented but limited | Typed schemas, deterministic parser and isolated workflow tests. Supported wording and conditions are bounded. |
| Gemini interpretation | Implemented but optional | Prior authorized live calls verified both a simple order goal and a ranked two-goal response. No Step 19 provider calls or billing changes. Production blueprint defaults off. |
| Dependency planner and bounded minimum-cost search | Implemented but limited | Uniform-cost search has an exact guarantee only for its eligible, grounded read segment. Independent exhaustive fixture found cost 5 where greedy alternatives cost 6. Other workflows use a validated feasible planner. |
| Permissions, confirmations, backend and frontend execution, state verification, recovery and audit | Implemented and automated-test verified | Role and owner policies, registered actions, versioned approval, backend read-back and browser acknowledgment contracts, durable audit events. |
| Durable receipts, idempotency, crash recovery and parallel reads | Implemented but limited | Atomic record receipts cover supported stock, order, customer and report effects. Missing or replaced evidence preserves uncertainty. Dependency-ready reads run up to 3 per workflow and 6 process-wide. No universal exactly-once or global optimality claim. |
| Live progress | Implemented but not fully browser-verified | Owner-authenticated fetch stream of persisted workflow state, bounded connections and polling fallback; automated stream tests pass. |
| General result selectors and unrestricted natural language | Incomplete and outside the release claim | Verified top/bottom ranked product comparison is supported; general highest/lowest, selected-record and bounded-all selectors are not advertised. |
| Saved workflows, templates, favourites, undo and voice | Intentionally deferred | Not acceptance requirements for this release. |

## Seven WebIntentOS requirements

| Requirement | Implementation and automated evidence | Prior browser evidence | Demonstration objective |
| --- | --- | --- | --- |
| Intent interpretation | `server/src/engine/localIntentParser.js`, `geminiInterpreter.js`, `intentValidator.js`; parser and provider-contract tests | Step 16 objectives A–I | `Show all failed orders` |
| Workflow generation | `workflowPlanner.js`, `boundedReadPlanner.js`, `workflowValidator.js`; independent optimality and integration tests | Step 16 compound workflow | `Analyze failed orders and generate a PDF report` |
| Permission validation | `permissionEngine.js`, policies and confirmation engine; role and ownership tests | Employee denial and manager workflows | Employee tries an inventory update |
| Application/API execution | Trusted actions in `server/src/actions`, business services and `client/src/engine`; isolated mutation and browser acknowledgment tests | Orders, comparison, reports and stock flows | `Compare these selected products` |
| State verification | `stateVerifier.js`, action read-back and frontend acknowledgments; isolated tests | Filter, report and stock observations | `Show failed orders from last month` |
| Failure handling | `executionErrors.js`, `workflowRecovery.js`, receipt reconciliation and bounded retries; interruption tests | Earlier retry, stale approval and reload checks | Clarify a missing SKU, then inspect recovery |
| Action History | `audit.service.js`, `ActionLog.js`, Action History workspace; ownership and pagination tests | Earlier audit timeline | Open the completed workflow's Action History |

The browser evidence column refers to earlier verified builds. It does not prove the current candidate passed a new browser regression.

## Final local checks

- Backend default suite: **192 passed, 63 isolated-database tests skipped**. With the documented loopback test MongoDB, the full suite passed **255/255 tests across 25 files**. Disposable databases were used for writes and the temporary MongoDB process was stopped.
- Frontend: **50/50 tests, 15 files passed**; lint and production build passed.
- Both `npm audit` commands reported **0 vulnerabilities**.
- `db:check` and read-only `db:inspect` passed against the ordinary synthetic database: **3 users, 50 products, 40 customers, 300 orders, 87 workflows, 982 action logs, 9 reports**. Read-only index inspection found the unique stock, order, customer creation/update, and report receipt indexes present. No ordinary records were mutated during Step 19 checks.
- Final build: initial JavaScript **430.08 kB / 138.13 kB gzip**; largest lazy chart chunk **422.68 kB / 120.18 kB gzip**; PDF export chunk **399.26 kB / 129.74 kB gzip**. No build warning. Route pages and PDF export remain lazy.
- The protected API uses Helmet, exact-origin CORS, 1 MB body limits, rate limiting, JWT/current-account checks, resource ownership, no-store responses, and sanitized server errors. CSV export guards formula injection. Repository scan found no credential signature in intended source or docs; ignored `.env` files are not tracked. No history rewrite or credential rotation was performed.
- Local HTTP smoke: `/api/health` and `/api/ready` returned 200; the built Vite preview served `/`, `/orders`, `/analytics`, and `/workflows` with 200 HTML responses; preview `/api/health` reached the API proxy. The configured local origin received a CORS allow-origin header, while an unrelated origin did not. This tests routing and connectivity, not authenticated browser execution. Temporary API and preview processes were stopped.

## Browser and deployment boundary

The local API and frontend started during Step 18. A new Step 19 browser session could not start: the browser access host was unavailable and the Windows native computer-use pipe was absent. Therefore current responsive, login, export, streaming and cross-workspace browser scenarios are **not verified**. Earlier screenshots in `docs/screenshots/` are genuine prior-build evidence, not fresh Step 19 captures.

The [Render blueprint](../render.yaml) is configured for a free Node service with a private MongoDB URI, generated JWT secret, no automatic seeding and Gemini disabled by default. The [Vercel configuration](../client/vercel.json) builds the Vite SPA with a deep-link rewrite. [Render Free](https://render.com/docs/free), [Vercel Hobby](https://vercel.com/docs/plans/hobby), and [Atlas Free](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) remain available in their official documentation; account eligibility and quotas must be checked in the owner's dashboards. No account was created, no paid service was enabled, and no URL is claimed.

Before public release: authorize a push of the reviewed candidate, create or connect the hosting projects, set private environment values and exact origins, allowlist only the actual Render outbound addresses in Atlas, deploy, then perform the [hosted smoke checklist](deployment.md#hosted-smoke-tests). The local Vercel CLI has no saved login and `client/.vercel/project.json` is absent; its sign-in flow was stopped without authentication. Render account access is also unavailable in this workspace. Do not present this candidate as publicly deployed or submitted until hosted checks succeed.

## Honest measurements and limits

Earlier local trials found 5 manual versus 3 intent interactions for failure-analysis PDF (40% fewer), 8 versus 3 for a failure-and-inventory report (62.5% fewer), and 7 versus 3 for a period comparison (about 57.1% fewer). The manual path had lower latency in those recorded samples. These are scenario measurements, not a universal speed claim. [Method and samples](interaction-efficiency.md)

Step 18 did not finish every advanced result selector. The current candidate is usable for the seven required capabilities within its registered actions, but lacks a fresh authenticated browser regression and hosted smoke results. It remains a **local release candidate**, not a production-verified final release.
