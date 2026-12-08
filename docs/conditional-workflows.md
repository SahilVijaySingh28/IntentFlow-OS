# One-time conditional workflows

The Step 17 condition is `{field:'stock', operator:'lt|lte|gt|gte|eq|neq', value:integer}` on an `inspect_product` or `update_stock` goal. The planner requires an authorized `inventory.get` fact. The executor evaluates its verified stock and records the observed value. A false condition marks the gated branch `skipped`; it does not report a mutation. Missing facts fail closed.

For a true stock update, the existing inventory permission and confirmation remain mandatory. Confirmation binds the plan, predicate, observed value, product version, exact operation and quantity. Before approval and execution, the product is read again; a changed version or false predicate invalidates approval. The existing recovery path fetches current stock and retains the original condition. The versioned stock update prevents duplicate writes. This is a one-time check only; continuous monitoring is unsupported.

Both the plan panel and Action History expose the condition evaluation. A correct false branch is a completed workflow with a skipped action, not a successful stock mutation.
