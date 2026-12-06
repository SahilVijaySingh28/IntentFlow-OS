# Workflow planner

Step 11 maps the validated structured intent to parameterized outcomes. The planner searches the trusted registry for each producer, binds its parameters and recursively resolves prerequisites. Candidate selection prefers authorized producers, then lower incremental estimated cost, then fewer steps and a stable action ID order. If no authorized producer can satisfy a goal, whole-plan authorization denies execution.

The planner searches at most 256 candidates and 12 dependency levels and produces up to 40 steps. Each candidate is validated before selection. The full DAG validates metadata, step and dependency IDs, cycles, parameter schemas and allowlisted references to dependency outputs. The executor visits the graph in topological order and validates again using actual verified outputs.

## Fact scope and reuse

A fact is keyed by its type, canonical parameters, authenticated user and workflow reference time. A proposed producer can satisfy another requirement in the same plan by contributing a dependency. At runtime only a completed step with a verified result can provide values. Runtime bindings are scoped to the claimed workflow and its direct dependencies.

The planner shares an analysis for a failed-order report when the range and filters match. Report generation consumes that verified analysis and queries the bounded explanation rows needed for the stored report snapshot. A distinct order-list goal still retrieves its own records. A write clears the planner's reusable reads so a later goal can resolve the new state. Repeated writes remain separate steps with separate confirmations.

The metrics show how many steps and cost units the selected path would have used before sharing duplicate producers. The analyzed seven-day PDF objective used three steps with estimated cost 8. Planning the analysis twice would have used four steps with estimated cost 11. Cost units are registry estimates.

## Ordered objectives

The local interpreter preserves simple `then`, `before` and `after` requests. Explicit ordering adds edges between goals, including a workspace navigation goal that must be observed before its dependent backend action can run. Browser presentation steps depend on their verified backend sources.
