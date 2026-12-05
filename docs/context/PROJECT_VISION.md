# IntentFlow OS Project Vision

## Evidence and Source Limits

This handoff was assembled from the readable session transcript, current repository, README, and existing architecture/database/authentication documents. Some user requests in the transcript appear only as `Pasted text #1`; the pasted attachment bodies are not available in the transcript. Therefore, the exact original wording of the hackathon problem statement, the complete original requirements list, and parts of the original implementation roadmap cannot be reproduced verbatim.

This document distinguishes:

- **Confirmed**: stated in surviving project docs, recent user instructions, or implemented code.
- **Inferred**: a reasonable description based on the implemented architecture and product framing; not a claim about exact original wording.
- **Unavailable**: source text is missing and must not be reconstructed as if quoted.

## Problem and Idea

**Confirmed project framing:** IntentFlow OS is described in the README as an intent-based web navigation system that converts natural-language objectives into secure, verifiable application workflows. Its recorded event is Spectov Hackathon 2026, Web Development track, problem statement ID `SNH-WD-05`, with the tagline "Think it. Say it. Execute it."

**Unavailable:** The source problem statement and the user's initial full project-idea text were included in pasted prompt content that is no longer readable. The description above is the project's surviving summary, not a verbatim copy of that original problem statement.

**Proposed solution, confirmed at the product/architecture level:** A user expresses an objective in natural language. The system is intended to interpret it, prepare a bounded plan, enforce the current user's role and permissions, request clarification or confirmation where appropriate, execute approved operations through controlled application actions, verify resulting state, and retain an audit trail. The intent interface is present only as a disabled foundation; planning and execution are not implemented.

## Objectives

### Confirmed or directly evidenced

- Deliver the WebIntentOS hackathon concept as a usable web application.
- Provide authenticated, role-aware access for admin, manager, and employee accounts.
- Model the business records and workflow/audit data needed by later application steps.
- Make workflow actions secure and verifiable rather than allowing unrestricted natural-language execution.
- Preserve a strict step-by-step development sequence; do not jump ahead to later features without an explicit user request.
- Stop at Step 6 until a new numbered development prompt authorizes the next step.

### Inferred from the architecture and codebase

- Let business users navigate and operate a small-business management system through both conventional UI and, eventually, natural-language intent.
- Reduce manual navigation across orders, inventory, customers, reports, and workflow history.
- Make user-facing state, permissions, action outcomes, and failures understandable and auditable.

## Target Users

Role names and permissions are confirmed by the current authorization policy. Their business personas are inferred:

- **Admin**: manages users and has cross-user access to workflows, reports, and audit history.
- **Manager**: handles operational tasks such as order updates and inventory changes, and can execute intents, but has fewer cross-user privileges than an admin.
- **Employee**: can access permitted operational views and execute intents, with restricted modification and sensitive-data access.

The exact industry, organization size, and original persona wording were not available in the pasted source. Do not assume a more specific vertical than the business-management domain reflected by the implemented models.

## Functional Requirements

### Implemented

- Public login page and optional registration UI; public registration is disabled by default and backend registration creates employee-role users only.
- JWT-backed login, current-user profile retrieval, session restoration, logout, and inactive-account rejection.
- Server-side role and permission checks, plus frontend route/navigation permission checks.
- User profile, role-aware responsive navigation, light/dark theme preference, system health/readiness status, and a disabled intent command palette foundation.
- MongoDB schemas for users, products, customers, orders, workflows, action logs, and reports.
- Deterministic synthetic product/customer/order seed data and separately controlled demo-user provisioning.
- Health and database readiness endpoints, environment validation, graceful shutdown, and database inspection/check scripts.

### Future product capabilities evidenced by routes, models, README, or the Step 7 summary

- Dashboard analytics.
- Business APIs and functional UI for orders, inventory, and customers.
- Reports, including PDF/CSV-oriented report metadata or output.
- Intent interpretation, clarification/confirmation, bounded planning, controlled action dispatch, execution verification, retries/cancellation, and workflow/action history.
- Gemini integration through the Google GenAI SDK.
- Realtime updates through Socket.IO where needed.

These are future capabilities, not current implementations. Their exact original acceptance criteria and sequencing beyond Step 7 are unavailable.

## Non-Functional Requirements

The following are evidenced by code/docs or are explicit project constraints; where not explicitly stated in the missing prompt, they should be treated as implementation requirements rather than verbatim original requirements:

- **Security:** backend secrets only; never expose credentials in `VITE_*` variables, chat, logs, or committed files. Passwords are bcrypt-hashed. JWTs are validated and authorization is deny-by-default. Frontend permissions never replace backend enforcement.
- **Reliability:** startup requires valid MongoDB and JWT configuration; liveness is separate from readiness; readiness fails when the database is unavailable; graceful shutdown closes server/database resources.
- **Data integrity:** MongoDB schema validation, unique/compound indexes, bounded payloads, integer paise for INR, stable seed identities, and non-destructive repeatable seed behavior.
- **Usability:** responsive layout, keyboard access for the intent palette foundation, clear loading/error/status states, and theme support.
- **Maintainability:** separate client/server packages, layered server code, centralized config, documented decisions, and automated tests.
- **Verification:** validate focused changes with tests/build/lint and preserve backend tests while implementing frontend work.

## Distinctive Features

- Natural-language intent is planned to become a first-class navigation/action interface, not merely a chatbot.
- Permissions and resource ownership are intended to constrain actions before execution.
- Workflow steps include dependencies, bounded attempts, confirmation requirements, and verifiable outcomes in the persistence model.
- Action logs are designed as an append-oriented audit history.
- The current frontend establishes an authenticated shell and disabled intent palette without pretending that AI execution exists.

## Expected Final Product

A secure, responsive web application for business operations, with conventional role-aware screens and a natural-language intent interface. The intended end state is that authorized users can describe an objective, review/clarify/confirm the resulting plan, execute only permitted actions through controlled services, verify changes, and inspect durable workflow/audit history. Dashboard, business modules, reports, live updates, and AI/workflow execution remain pending.

## Constraints Preserved From the Conversation

- The latest scope was **context preservation only**: create the five `docs/context/` documents and verify them.
- Do not implement features, edit application code, change architecture, or begin the next numbered step in this task.
- The immediately preceding development request was to complete Step 6 only. Do not add business modules or AI execution until explicitly requested.
- Preserve the original feature scope and implementation order; do not remove, simplify, or silently replace planned features.
- Clearly separate known original context from inference. Call out missing source text rather than inventing it.
- Never disclose real database connection strings, demo passwords, JWT secrets, or other credentials in docs or reports.
