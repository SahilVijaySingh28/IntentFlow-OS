# Conversational context and clarification

The client submits bounded workspace state, current filters and recent workflow reference. Server references require the same owner, current permissions, a verified result, and a workflow updated within one hour. A changed reporting period creates a new order workflow preserving status. An exclusion can refine one verified order or inventory list. Current inventory is always read afresh; a prior stock observation cannot approve a new mutation. Logout and account switching clear client references.

Pending stock quantity corrections update the same unexecuted workflow, increment its plan version, clear approval and step results, and request a fresh preview. A completed mutation cannot be rewritten. `Update the stock` supports up to six clarification rounds in one workflow: SKU, operation and quantity are retained as answers arrive. A 20-minute clarification expiry applies; preview mode stays preview mode. Existing customer code disambiguation remains in place. Ambiguous names and unsupported corrections require a new explicit objective.

The intent palette shows example objectives and offers a clear-context control. Workflow panels show predicates, observed branch outcomes, supplied clarification values and quantity revisions.
