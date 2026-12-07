# Agent Instructions for IntentFlow OS

## Start Here in a New Conversation

1. Read this file plus `PROJECT_VISION.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, and `CURRENT_PROGRESS.md`.
2. Read the relevant existing documentation under `docs/` and inspect the actual code/tests for the requested area.
3. Check current repository/worktree state before editing; preserve user changes and database contents.
4. Confirm which numbered step the user authorized. If the task is only a handoff, review, or question, do not implement a future step.
5. Because original pasted prompts are missing from the transcript, do not describe reconstructed plan details as verbatim original requirements. Ask the user for the original prompt if exact missing acceptance criteria matter.

## Scope and Product Boundaries

- Implement one explicitly requested numbered step at a time, in the established order.
- Steps 6–13 and the Step 14 local release are complete. Use the current verification and deployment docs for hosting status. Publishing, cloud account actions, and submission require their own authorization.
- Do not silently remove, simplify, reorder, or replace planned product features.
- Do not add business modules, analytics, report functionality, Gemini calls, action registry, or workflow execution when the authorized task is context documentation only or limited to an earlier step.
- Preserve the existing React/Vite SPA, Express/Mongoose backend, MongoDB Atlas data, JWT/RBAC decisions, and separate client/server packages unless the user explicitly approves an architecture change.
- Keep placeholder pages and intent UI clearly labeled as placeholders; never imply disabled/future functionality works.

## Engineering Conventions

- Follow nearby JavaScript/JSX conventions and existing folder ownership. Reuse local helpers, constants, policies, and tests.
- Keep edits small and task-scoped. Fix root causes rather than adding broad workarounds. Avoid unrelated cleanup/refactors and extra files unless the repository pattern requires them.
- Preserve public APIs and existing behavior unless the authorized task requires a change.
- Add/update focused tests for meaningful behavior. Backend tests should avoid real Atlas dependencies unless the test is explicitly an integration verification; use the existing Vitest/Supertest/mock patterns.
- For frontend work, use the existing React Router/Zustand/Axios/Tailwind conventions and Testing Library setup.
- Validate after edits with the narrowest relevant tests first, then required lint/build/audit gates. Report the exact commands and outcomes; do not claim a check that was not run.
- Update relevant project documentation when implementation changes architecture, contracts, configuration, or limitations.
- Keep documentation clear about confirmed, inferred, and pending behavior.

## Security and Data Rules

- Never ask the user to paste secrets into chat. Do not print or copy credentials, MongoDB URIs, demo passwords, JWT secrets, or Gemini keys into docs, logs, or reports.
- Secrets belong in backend local environment configuration only. Never put secrets into `VITE_*`; keep `.env` ignored by Git.
- Preserve current authentication policy: bcrypt hashes, validated HS256 access tokens, server-side user reload, deny-by-default role permissions, resource ownership checks, and server enforcement even when UI controls permissions.
- Do not widen public registration privileges. Registration is disabled by default and assigns employee role only when enabled.
- Preserve database data. Never run destructive database operations or reseed over user-managed values without explicit approval. Seed scripts must remain explicit, repeatable, and guarded; never run them automatically during server startup.
- Store INR money as non-negative safe integer paise. Preserve model/order consistency and bounded payload validation.
- Future AI output must be treated as untrusted data: validate it, use a constrained action registry, apply current-user permissions, require confirmation where appropriate, verify side effects, and record safe audit summaries. Never execute arbitrary model-generated code or commands.
- Avoid logging sensitive payloads or exposing topology/database errors in client responses.

## Auth and UI Decisions Not to Change Casually

- Client token persistence currently uses `sessionStorage`; it is a documented prototype tradeoff, not an accidental local-storage decision.
- Login 401 must not clear an unrelated session. Protected 401 invalidates it; 403 and 503 do not log the user out.
- Frontend permissions are for UX only and cannot replace backend authorization.
- Liveness (`/api/health`) is independent of MongoDB; readiness (`/api/ready`) depends on DB ping.
- Theme and other UI preferences are non-sensitive Zustand state.
- Keep mobile navigation, role-aware routes, and session restoration behavior while extending the shell.

## Working With the Plan

- The milestone sequence recoverable from project evidence is Step 2 scaffold, Step 3 MongoDB connection/readiness, Step 4 models/seeding, Step 5 authentication/RBAC, Step 6 authenticated frontend shell, Step 7 dashboard analytics, Step 8 order management, Step 9 inventory/comparison/reports, Step 10 action registry/hybrid interpretation.
- Step 1 and the exact full original step/substep text are unavailable. Later feature ordering is also unavailable. The context docs label proposed acceptance criteria as reconstructed guidance; do not promote them to original requirements.
- Before beginning a future numbered step, obtain or preserve the user's exact prompt if available. Clearly label reconstructed scope and do not advance inventory, customer, report or AI features by inference.
- Keep pending modules visible in the plan: customer APIs/UI, dynamic workflow planner/executor, execution confirmation and verification, audit UI and realtime work. Dashboard, orders, inventory, reports and intent interpretation/action metadata are implemented.

## Documentation-Only Requests

For tasks like the context handoff, create or update only the requested documentation files. Do not modify application code, package manifests, runtime configuration, environment files, data, or architecture. Verify that every requested document exists and is readable, and report source limitations clearly.
