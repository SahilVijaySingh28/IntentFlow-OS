# IntentFlow OS architecture

## System components

```mermaid
flowchart TB
  User["Authenticated user"] --> React["React Router workspaces and Ask IntentFlow"]
  React --> Auth["Express API · JWT and current account"]
  Auth --> Interpret["Hybrid interpreter"]
  Interpret -. optional constrained JSON .-> Gemini["Gemini API"]
  Interpret --> Plan["Goal resolver and bounded dependency planner"]
  Registry["Trusted action registry"] --> Plan
  Plan --> Policy["Whole-plan permissions and execution mode"]
  Policy --> Execute["Versioned claim, confirmation, and executor"]
  Execute --> Services["Orders, inventory, customers, analytics and report services"]
  React --> Customers["Customers workspace and scoped activity report"]
  Customers --> Auth
  Services --> Mongo[("MongoDB Atlas")]
  Execute --> Verify["Backend state verifier"]
  Verify --> Mongo
  Execute --> Browser["Registered frontend command runner"]
  Browser --> React
  Browser -->|Authenticated acknowledgment| Auth
  Execute --> Audit["Workflows and ActionLog"]
  Auth --> Audit
  Audit --> Mongo
```

React Router lazily loads workspace pages inside the authenticated shell. The shell owns one workflow runner. It waits for the destination page to report actual data readiness before the acknowledgment. MongoDB stores the workflow, verified outputs, browser commands, claim, and audit events. The browser stores its session token and a workflow reference. Audit data can be read through bounded, permission-filtered queries.

Customer reads and writes share a policy and service layer across manual API operations and intent actions. Customer order history calls the existing order service. A scoped aggregation calculates activity, comparisons, and report metrics. Status changes use the customer's version and leave historical Orders and authentication Users intact. [Customer module](customer-management.md) · [Customer intent flow](customer-intent-execution.md)

## Execution

```mermaid
flowchart LR
  A["Objective and context"] --> B["Typed goals"] --> C["Plan dependencies and share scoped facts"]
  C --> D{"Current permissions"}
  D -->|Allowed| E{"Sensitive action?"}
  D -->|Denied| X["Record denial"]
  E -->|Sensitive| F["Build current preview and collect approval"]
  E -->|Ordinary| G["Claim and dispatch"]
  F --> G --> H["Verify data or browser evidence"]
  H --> I["Persist result and audit event"]
  I --> J{"More actions?"}
  J -->|Yes| E
  J -->|No| K["Show completion"]
```

The planner searches a bounded, grounded set of eligible read actions with uniform-cost search. Its state retains scoped facts and satisfied goals; the optimization objective is minimum registered action cost within that search space. If a limit is reached, it falls back to a validated feasible plan without an optimality claim. Other workflows use the existing dependency planner. Facts distinguish owner, outcome, parameters, reference time, and provenance. Planned facts are not treated as verified results. Conditions and sensitive writes retain their permission, confirmation, and verification steps. [Planning guarantees](advanced-workflow-planning.md)

## Recovery

```mermaid
flowchart LR
  F["Failure, interruption, or ambiguity"] --> C{"Classify"}
  C -->|Transient read| R["Bounded retry with current permissions"]
  C -->|Missing input| Q["Persist clarification and await answer"]
  C -->|Stale approval| P["Refresh prerequisite, version the plan, and review"]
  C -->|Possible write commit| U{"Atomic receipt verifies commit?"}
  U -->|Yes| V
  U -->|No or stale| W["Preserve uncertain outcome"]
  C -->|Permanent or denied| S["Preserve completed steps and stop"]
  R --> V["Verify successful result"]
  Q --> V
  P --> V
  V --> H["Persist result and audit event"]
  W --> H
  S --> H
```

A running workflow can record cancellation for its next safe boundary. An execution claim and record versions constrain competing runners. Independent, dependency-ready backend reads run in batches of at most three, with a process-wide cap of six. Stock, order, customer, and report effects store bounded operation receipts atomically with their business records. On an expired claim, a matching receipt and current state can recover a committed step without repeating the write; missing evidence preserves uncertainty. Workflow state and audit events are separate writes. Authenticated fetch-based progress streaming uses persisted state and falls back to polling. [Execution contracts](execution-engine.md) · [Durability](durable-execution.md) · [Progress](live-execution-progress.md)

## Hosting layout

The selected architecture is GitHub for source, Vercel Hobby for the static SPA, Render Free for Express, and the existing Atlas synthetic database. This diagram describes the prepared layout. Hosted URLs and connectivity remain pending.

```mermaid
flowchart LR
  GitHub["GitHub repository"] --> Vercel["Vercel builds client"]
  GitHub --> Render["Render hosts Express"]
  Judge["Judge browser"] -->|HTTPS| Vercel
  Judge -->|HTTPS and approved origin| Render
  Render -->|TLS and Atlas allowlist| Atlas[("MongoDB Atlas Free")]
  Render -. optional HTTPS .-> Gemini["Gemini Developer API"]
```

[Deployment and HTTPS smoke checklist](deployment.md)
