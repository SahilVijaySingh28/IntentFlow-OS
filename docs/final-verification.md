# Step 14 verification

**Checkpoint date** · December 7, 2026

**Starting point** · Clean `main` at `847c1d3`, the Step 13 release.

**Environment** · Windows, Node.js 22.17.1, npm 10.9.2, Chrome, MongoDB Atlas for read-only inspection, and disposable loopback MongoDB for automated writes and fault injection.

## Automated checks

| Check | Command | Result |
| --- | --- | --- |
| Backend default | `npm test` in `server` | 129 passed. The 19 isolated cases are skipped by default. |
| Backend isolated | `STEP11_TEST_MONGODB_URI=mongodb://127.0.0.1:27082` then `npm test` in `server` | 148 passed, including 19 fixture-based cases |
| Frontend | `npm run test` in `client` | 36 passed |
| Frontend lint and build | `npm run lint` and `npm run build` in `client` | Passed |
| Dependencies | `npm audit` in both packages | Zero reported vulnerabilities |
| Database | `npm run db:check` and `npm run db:inspect` in `server` | Connected and inspected |
| Repository | `git diff --check` and `git status --short` | Reviewed at checkpoint |

On PowerShell set `$env:STEP11_TEST_MONGODB_URI='mongodb://127.0.0.1:27082'` first. The isolated suite creates and drops uniquely named fixture databases behind the loopback guard. The ordinary suite and disposable mutation checks used no Atlas business writes. The isolated integration tests exercise write permissions, currency/stock rules, concurrent execute and resume claims, stale confirmations, run cancellation, idempotency, scoped reports and audit, and expired-lease fencing.

## Authenticated Chrome

The production-built frontend ran through a local SPA host against the Express application in production mode with a disposable synthetic database. Hosted proxy, TLS, and provider behavior require their own smoke check.

| Scenario | Observed result |
| --- | --- |
| Authentication and Dashboard | Admin and manager signed in. Wrong credentials returned 401, registration returned 403, session restored on reload, and Dashboard loaded MongoDB analytics. |
| All-time order navigation | The browser applied Failed and the workflow verified 40 matching records. The frontend acknowledgment persisted. |
| Date filtering | The seven-day scope was pinned to December 7 in the Asia/Kolkata business calendar and returned zero matches on this fixture. |
| Inventory and comparison | Inventory showed 15 reorder-needed products. The comparison showed the three selected products in the requested order. |
| Compound comparison report | Both comparison and report creation ran in a four-action plan. Its recorded fact reuse was zero. |
| Compound failed-order PDF | The report had 40 failed orders out of 300. The downloaded PDF was 5,832 bytes. Its heading, report number, matching count, failed count and 13.3% rate matched the stored snapshot. The one-page PDF was rendered and inspected. |
| Workflow details and Action History | Browser showed the actual dependency graph, timeline, and a page of 20 persisted events. The audit drawer linked to its workflow. |
| Stock clarification and approval | Clarification continued the same workflow at plan version 2. Stock stayed at 20 through review and approval, then reached 70 after execution. The record version advanced once and reload preserved the result. |
| Stale confirmation | A synthetic external change made approval stale. Renewal replaced plan version 1 with 2 and required a fresh approval. Rejecting the replacement left the fixture at 71. |
| Transient read | One isolated network-style failure retried on attempt two. Both retry events persisted. |
| Pending browser recovery | Reload while an acknowledgment was intercepted restored the same persisted workflow. The successful acknowledgment appeared once in that trial. |
| Uncertain write | A controlled failure after an isolated stock commit produced one recorded attempt. The UI reconciliation showed stock 11 and an unknown outcome. Resume returned 409. |
| Responsive and routing | Login and seven protected routes loaded at 360, 768, 1024, and 1440 px without page-level horizontal overflow. Back/forward, mobile navigation, the command palette, mobile confirmation, theme switching, and distinct chart labels were checked. |
| Controlled startup interruption | A simulated 503 during session restoration kept the token. Retry session recovered after the request became available. |
| Employee permissions and ownership | Employee stock objective and direct update were denied. Another user’s workflow returned 404 and report and audit queries returned 403. Manager order cancellation returned 403. Expired credentials cleared the session. Chrome reported zero uncaught page errors. |

The published repository evidence comes from the authenticated local run. Fixture credentials and tokens are absent from screenshots.

| Screenshots |
| --- |
| [Login](screenshots/01-login.png) · [Dashboard](screenshots/02-dashboard.png) · [Ask IntentFlow](screenshots/03-ask-intentflow.png) |
| [Filtered Orders](screenshots/04-filtered-orders.png) · [Product comparison](screenshots/05-product-comparison.png) · [Stock review](screenshots/06-stock-confirmation.png) |
| [Dependency graph](screenshots/07-workflow-graph.png) · [Execution timeline](screenshots/08-workflow-timeline.png) · [Generated report](screenshots/09-generated-report.png) |
| [Action History](screenshots/10-action-history.png) · [Permission denial](screenshots/11-employee-denial.png) · [Clarification](screenshots/12-clarification.png) |

## Interpreter verification

- **Local** · With Gemini disabled, `Analyze failed orders and download a PDF report` resolved to failure analysis and an explicitly authorized failed-orders PDF goal. Other tests checked synonyms, ranges, insufficient-stock failure filters, bare synthetic SKUs, selected products, conflicting stock operations, and disallowed instructions.
- **Live Gemini** · The existing `gemini-3.5-flash-lite` configuration handled `Give me a month-to-date overview of revenue` in about 1.75 seconds. It returned `analyze_sales` with `range=this_month` through the structured JSON schema and semantic validation.
- **Controlled provider tests** · Timeouts, a rate-limit response, malformed structured output, and extra goal parameters were simulated. The local parser continued to handle supported requests. [Registry and goals](action-registry.md)

## Security review

- JWTs use HS256 signature validation, expiry, issuer and audience checks, and a fresh active-account and role lookup. The HTTPS frontend origin is exact in production. Public registration is off. Login and register have bounded limiters. Authentication and protected responses use no-store.
- Production request logs report methods, route templates, status, and duration. They omit raw query strings and record IDs. Request bodies are limited to 1 MB. Structured schemas and escaped search values constrain ordinary database queries.
- The browser only attaches the bearer token inside the configured API origin and path. Workflow permissions and ownership stay server-side. Tests cover cross-account resources, confirmations, idempotency, concurrent claims, and rejected unsafe instructions. Browser acknowledgments are checked against the exact frontend command and cannot complete a backend step.
- The repository audit checked tracked, staged, and generated files plus reachable Git blobs for the configured credential values and common secret patterns. No matching credential was found. Example files contain placeholders and runtime credentials remain ignored.
- Atlas confirmed 3 demo users, 50 products, 40 customers, 300 orders, 86 workflows, 969 action events and 9 reports at inspection time. The check found zero orphaned customer or product references and zero future timestamps in the checked order fields. Counts are snapshots. The release tests used temporary databases for mutations.

## Performance

| JavaScript entry | Before | After |
| --- | ---: | ---: |
| Initial chunk | 963.41 kB / 278.26 kB gzip | 408.77 kB / 131.71 kB gzip |
| Largest generated chunk | 963.41 kB | Dashboard 486.19 kB / 135.09 kB gzip |
| PDF engine | 399.26 kB lazy | 399.25 kB lazy |

The initial chunk fell by about 58%. Lazy workspaces keep the authenticated shell, session state, and browser runner mounted while routes load. Inventory health now aggregates on MongoDB and returns totals plus a bounded attention list when requested. Order summaries supply the matching row count, saving a duplicate count query. Case-insensitive customer-name fallback can still scan matching customer names. Workflow and audit reads are paginated, audit plan lookup is batched per page, and report/workflow documents and retry/polling work are bounded. The release build reported no Vite chunk-size warning.

The failed-order PDF plan actually fell from 5 actions to 4, with an estimated cost change of 12 to 9. The comparison-report compound used selected product IDs without recording fact reuse. Action counts, heuristic costs, browser timings, and user interactions measure distinct things. [Measured interaction benchmarks](interaction-efficiency.md)

## Deployment status

The Vercel build configuration was exercised locally with a test HTTPS API origin. It rejected a localhost API setting and compiled the expected HTTPS origin into a hosted-mode build. The backend production entry point bound the supplied port and returned healthy/ready responses plus 401 for an unauthorized resource. Real hosted URLs, Atlas ingress from Render, cloud cold starts, and hosted authenticated flows remain pending. [Deployment runbook](deployment.md)

## Known limitations

- The parser and planner cover scoped, registered operations. Gemini is optional and subject to availability and quota. Declared action costs and a bounded search guide selection.
- Evaluation data is synthetic and may be shared. Free-tier hosting can suspend idle services. The demo uses sessionStorage-backed bearer tokens, with expiry and active-account checking but without full token revocation on logout.
- Running workflows use in-process execution and persistent claims. Expired or uncertain work may need user action. Observing a matching stock value after a failed write cannot establish who performed that write.
- Browser verification confirms download initiation. Action logs are append-oriented through the application and lack cryptographic tamper evidence.
- Customer CRUD, genuine payments/refunds, external fulfillment, realtime infrastructure, and arbitrary generated execution are outside the release.
