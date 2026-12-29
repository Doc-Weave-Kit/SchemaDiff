# ADR 001 · local, single-dialect comparisons

Accepted 2026-12-28. Updated 2026-12-29 for TypeScript. Strict TypeScript compiles to ES2022 modules for Node 22+ and browser module workers. The public entry point `src/index.ts` emits `dist/index.js` and `dist/index.d.ts`. One request selects one registered dialect. No cross-database conversion.

* createEngine(adapters) validates unique ids. compare(current, target, options, signal?) returns a serializable snapshot. Cancellation throws AbortError. The UI terminates a busy worker on edits.
* parse(text, side, options) returns {objects, diagnostics, context}. Objects have a kind, logical path array, native properties, source span and dependency paths. Keep native semantics within the adapter. Missing objects differ from unknown metadata. Never infer absence from a failed parse.
* normalize(snapshot, options) produces deterministic unique paths. key(path, options) owns identifier policy. compare(before, after, options) returns status and property changes. scope(pair, options) selects coverage. validate(pair, options) covers completeness and external context.
* plan(diff, pair, options) returns steps with old and target objects, prerequisite IDs, risk, group and blockers. graph.ts handles stable dependency ordering and cycle diagnostics. render(plan, pair, options) owns guard predicates, transaction, dialect quoting and verification. Only fully live-verified, unblocked selections can expose Guarded SQL through compare. Read-only checks can be available earlier.
* Each diagnostic carries code, severity, message, source span when known and remediation. Source positions use UTF-16 offsets, one-based line and column. Reports contain sensitive data and stay in memory.

## Type boundaries

`core/model.ts` defines generic dialect, snapshot, diagnostic, result and plan contracts. SQL Server options and native metadata live in `dialects/sqlserver/model.ts`. The narrower types in `recipes.ts` describe validated migration groups. Keep all runtime guards for JavaScript callers and untrusted input. Types are erased at build time.

The UI and worker share request and response types through type-only imports. `tsconfig.worker.json` checks the worker and its dependencies with Web Worker globals. Browser assets retain their original relative paths. The Pages smoke check compares the deployed bytes with a fresh build.

## Adapter onboarding

Register only after defining grammar and version matrix, native types, identifier resolution, default schema, SET context, equivalence rules, dependencies, risk classification, metadata visibility checks, transaction ownership, lock strategy and exact typed OLD/TARGET predicates. Add contract fixtures and independent database tests for drift, data preservation, rollback and reruns. Mark each capability separately. Do not weaken existing dialects.

## ADR 002 · migration gates

The engine renders only complete, explicitly supported plans. The SQL Server adapter builds a closed set of ordinary heap groups, isolated reviewed operations or aligned columnstore creation. Each group owns exact old and target predicates. Changes that require multiple actions must also verify each intermediate state. All integration fixtures use the public compare entry point. The organization card links to the same build as the project Pages site.

Reviewed exceptions require additional flags, exact metadata and the [safety contract](safety.md). No permission flag bypasses an unknown definition. Table rebuilds, partition relocation and identity changes remain manual pending a dedicated design and engine evidence. The application stays in preview until all release gates are met.

## ADR 003 · Separate review from deployment (2026-12-29)

The initial UI made even an ordinary length expansion depend on deployment attestations. The worker now returns two independent outputs in one serializable result. The browser defaults to `basic` in Migration SQL. `migration`, `blocked`, `preflight` and `verify` retain their guarded meanings. Read-only outputs, plan and JSON have their own availability. Do not substitute one output for another.

The adapter validates structural recipes separately from deployment context. Typed actions, quoted names, dependency ordering and data predicates are shared. Basic renders direct DDL with a review warning. The guarded writer requires deployment checks and retains typed catalog predicates, locks, transaction ownership, step verification, drift detection and rerun rules. Steps mark deployment-only reasons explicitly. Every other blocker, including graph and capability failures, applies to both exports. Incomplete comparisons return no SQL. No subset is presented as a complete migration.

The synthetic-only shortcut requires a built-in example identity, unchanged editor contents and explicit confirmation of the dummy database and any additional permissions. Its options are added to the worker request only. Input and option edits discard the simulation, cancel pending work and clear exports. A custom modal handles confirmations, cancellation and notices without native blocking prompts.
