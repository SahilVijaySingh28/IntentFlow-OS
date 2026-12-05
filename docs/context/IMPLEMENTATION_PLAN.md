# IntentFlow OS Implementation Plan

## Provenance Warning

The original numbered step prompts were pasted into the conversation as attachments, but the saved transcript only contains placeholders such as `Pasted text #1`; it does not contain the attachment text. Consequently, the exact original plan, all original substeps, and original acceptance wording are not recoverable in this workspace. The step sequence below preserves milestones confirmed by surviving transcript summaries, README, code, and the latest handoff. Any elaboration beyond those milestones is labeled **reconstructed acceptance guidance**, not original prompt text. Do not claim this is a verbatim or complete copy of the missing source plan.

Known order from available evidence: Step 2 scaffold -> Step 3 database connection/readiness -> Step 4 data models/seeding -> Step 5 authentication/authorization -> Step 6 authenticated frontend shell -> Step 7 dashboard analytics. Step 1 title/scope and exact later ordering are unavailable.

## Milestone Status

### Step 1 - Original scope unavailable

- **Status:** Unknown; likely predated the readable execution history, but that is not confirmed.
- **Original title/substeps:** Unavailable. Do not invent a title or acceptance criteria.
- **Evidence:** Readable session work begins with an assistant calling the task Step 2.

### Step 2 - Project scaffold and temporary landing experience

- **Status:** Completed.
- **Confirmed scope:** Initialize a Vite React client and Express server; install planned dependencies; configure Tailwind; create a temporary IntentFlow landing screen; provide root and `/api/health` endpoints; establish env examples, `.gitignore`, basic tests, and run services.
- **Dependencies:** Repository/workspace bootstrap and Node/npm environment.
- **Outcome:** Separate client/server packages, initial health integration, five backend tests, frontend build/lint, and live health check. The temporary landing screen was later replaced by the Step 6 authenticated shell.
- **Acceptance evidence:** `client` production build and lint passed; backend health tests passed; `/api/health` returned HTTP 200 in the Step 2 report.

### Step 3 - MongoDB connection, configuration, and readiness

- **Status:** Completed.
- **Confirmed scope:** Centralize and validate env config; connect Mongoose before listening; set pool/timeouts; report lifecycle state; distinguish liveness from database readiness; handle reconnection; graceful shutdown; add an independent DB check script; expose frontend backend/database status.
- **Dependencies:** Step 2 scaffold and configured MongoDB Atlas URI.
- **Acceptance evidence:** 23 backend tests passed at that checkpoint; frontend lint/build passed; zero vulnerabilities reported after nodemon remediation; `db:check`, `/api/health`, and `/api/ready` succeeded after the user configured Atlas. Secrets remained ignored by Git.

### Step 4 - Database models and deterministic synthetic data

- **Status:** Completed.
- **Confirmed scope:** Shared role/business/workflow constants; integer paise helpers; seven Mongoose models; indexes and validation; deterministic business seed; separately gated demo-user seed; DB inspection and verification tools; tests and documentation.
- **Models:** User, Product, Customer, Order, Workflow, ActionLog, Report.
- **Seed outcome:** 50 products, 40 customers, 300 synthetic orders (including 40 failed orders) across a 90-day sample period; stable seed keys and `$setOnInsert` upserts; no seed workflows/action logs/reports. Demo users are optional and independently seeded.
- **Dependencies:** Step 3 database connection/config.
- **Reconstructed acceptance guidance:** model validation/index tests pass; seed is repeatable without duplicate records or overwriting edited records; DB counts and relationships are inspected; no real user data or credentials in fixtures. Exact original criteria unavailable.

### Step 5 - Live JWT authentication and role authorization

- **Status:** Completed.
- **Confirmed scope:** Backend registration/login/current-user endpoints; bcrypt password handling; signed access tokens; auth middleware that reloads current users; deny-by-default role permissions and resource ownership; rate limiting; optional employee-only registration; demo accounts for admin/manager/employee.
- **Dependencies:** Step 4 User model and Step 3 MongoDB/configuration.
- **Acceptance evidence:** Existing conversation summary reports 72 backend tests passing and successful live login/profile responses for all three demo roles. Registration is disabled by default; demo passwords are not documented publicly.
- **Known limits:** Stateless logout, no refresh-token rotation or server-side revocation. These are documented limitations, not bugs to silently redesign.

### Step 6 - Authenticated role-aware frontend shell

- **Status:** Completed; this was the last authorized implementation step.
- **Confirmed scope:** Replace the temporary landing page with login/session restoration; protected and permission-aware routes; responsive authenticated shell/sidebar/header; themes; profile; intent placeholder; system/backend/database status; tests and architecture documentation.
- **Dependencies:** Step 5 API/authentication, permissions, and demo roles.
- **Acceptance evidence:** Frontend production build, lint, and 12 frontend tests passed; backend 72-test suite preserved; live role login/profile checks passed. Browser password automation was intentionally not performed to avoid exposing private demo credentials.
- **Explicit scope boundary:** No business modules or AI execution were to be implemented in Step 6.

### Step 7 - Dashboard analytics

- **Status:** Pending; next planned numbered milestone only when explicitly authorized by the user.
- **Confirmed title:** The compacted conversation summary says a future prompt can begin "Step 7 dashboard analytics." The exact source prompt and substeps are unavailable.
- **Dependencies:** Steps 3-6 provide database data, user permissions, and frontend shell; any dashboard API should use backend authorization and existing data invariants.
- **Reconstructed acceptance guidance (not original):** dashboard displays meaningful operational summaries from real API data; date/time grouping respects the documented `Asia/Kolkata` business timezone; loading/empty/error states are handled; metric aggregation is server-authorized and tested; role visibility follows permissions; no fabricated live metrics.
- **Do not begin Step 7 under the context-preservation request.** Wait for the user's next numbered prompt.

## Later Product Work - Sequence Not Recoverable

The source prompts did not preserve enough information to assign authoritative step numbers or exact ordering to these features. Keep them pending and do not collapse or omit them from the product vision:

- Business REST APIs and functional Orders, Inventory, and Customers experiences.
- Reports (including planned PDF/CSV capabilities).
- Gemini-backed intent interpretation and clarification.
- A constrained action registry and permission-aware workflow planner/executor.
- Confirmation gates, action retries/cancellation, state verification, durable audit history, and appropriate realtime updates.
- Full acceptance/integration/security testing and final hackathon-ready product verification.

This list is drawn from current route/model/dependency/docs and the compacted summary; it is not the missing original numbered plan. The exact dependencies and order among these later capabilities must be confirmed from a restored original prompt or user direction. A sensible implementation dependency is that APIs/services and authorization precede AI-triggered actions, and the action registry precedes execution, but this is an engineering inference only.

## Global Constraints Across Steps

- Preserve the original ordered milestones and all future planned features when source prompts are available.
- Implement only the numbered step explicitly requested. Do not start later business modules or AI/workflow execution from this handoff.
- Keep secrets out of source, frontend env, chat, logs, and committed files.
- Preserve deterministic, non-destructive database seeding and existing verified DB contents.
- Frontend permission checks never replace backend authorization.
- Update relevant docs/tests alongside authorized implementation, and report exact verification outcomes.
