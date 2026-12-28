# ADR 001 · local, single-dialect comparisons

Accepted 2026-12-28. Plain JavaScript ES modules with JSDoc contracts run in Node 22+ and browser module workers without transpilation. Public entry point in src/index.js. One request selects one registered dialect. No cross-database conversion.

* createEngine(adapters) validates unique ids. compare(current, target, options, signal?) returns a serializable snapshot. Cancellation throws AbortError. The UI terminates a busy worker on edits.
* parse(text, side, options) returns {objects, diagnostics, context}. Objects have a kind, logical path array, native properties, source span and dependency paths. Keep native semantics within the adapter. Missing objects differ from unknown metadata. Never infer absence from a failed parse.
* normalize(snapshot, options) produces deterministic unique paths. key(path, options) owns identifier policy. compare(before, after, options) returns status and property changes. scope(pair, options) selects coverage. validate(pair, options) covers completeness and external context.
* plan(diff, pair, options) returns steps with old and target objects, prerequisite IDs, risk, group and blockers. graph.js handles stable dependency ordering and cycle diagnostics. render(plan, pair, options) owns guard predicates, transaction, dialect quoting and verification. Only fully live-verified, unblocked selections can expose migration SQL through compare. Read-only checks can be available earlier.
* Each diagnostic carries code, severity, message, source span when known and remediation. Source positions use UTF-16 offsets, one-based line and column. Reports contain sensitive data and stay in memory.

## Adapter onboarding

Register only after defining grammar and version matrix, native types, identifier resolution, default schema, SET context, equivalence rules, dependencies, risk classification, metadata visibility checks, transaction ownership, lock strategy and exact typed OLD/TARGET predicates. Add contract fixtures and independent database tests for drift, data preservation, rollback and reruns. Mark each capability separately. Do not weaken existing dialects.

## ADR 002 · migration gates

The engine renders only complete, explicitly supported plans. The SQL Server adapter builds a closed set of ordinary heap groups, isolated reviewed operations or aligned columnstore creation. Each group owns exact old and target predicates. Changes that require multiple actions must also verify each intermediate state. All integration fixtures use the public compare entry point. The organization card links to the same build as the project Pages site.

Reviewed exceptions require additional flags, exact metadata and the [safety contract](safety.md). No permission flag bypasses an unknown definition. Table rebuilds, partition relocation and identity changes remain manual pending a dedicated design and engine evidence. The application stays in preview until all release gates are met.
