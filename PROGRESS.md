# SchemaDiff — development progress

Current status · 0.1.0-preview.4, SQL Server only. See the final section for the latest evidence and next steps. Earlier entries are chronological checkpoints.
## 2026-12-28 — initial design

- Repository initialized with Apache License 2.0.
- Detailed implementation roadmap and safety contract committed in TODO.md: 6624ffc46e472079e5f8b8f30bc6a120cbfb4ea7.
- Product scope: SQL Server only for V1; architecture must support future database dialect adapters. No PostgreSQL/MySQL/Oracle implementation in V1.
- Current phase: P0 (architecture, capability model, public contracts, project scaffolding, test infrastructure).
- Implementation status: not started. No runtime code, unit tests, database tests or website deployment yet.
- Tests executed: none (design-only commit).
- Blockers: none identified for beginning P0. Real SQL Server integration environment and supported version/edition matrix must be established before claiming production-ready migration support.
- Next step: read TODO.md and repository state; write architecture ADR, define generic schema/diagnostic/diff/plan interfaces and SQLServerDialect boundary, establish fixtures/CI and coverage matrix. Implement the parser only after the core contracts are reviewed.

## Resume protocol

1. Read TODO.md and PROGRESS.md and inspect recent commits/worktree.
2. Continue the next unfinished item in the current phase.
3. Record changes, exact test commands/results, limitations and commit references.
4. Keep unsupported or unverified capabilities explicitly pending. Do not treat skipped tests as passed.
5. Update this file before stopping. Mark/remove only completed TODO items with evidence.

## 2026-12-28 · P0 contracts

Reviewed history through 9e0e260 and the entire roadmap. ADR 001 defines the public API before implementation. Node 24.24.0 available. Docker and sqlcmd unavailable locally. Next implement the orchestrator and test dialect contract. No database evidence.

## P0 · engine

Contracts and build 5374fed (npm run check and npm run build passed). Implemented typed model, stable comparison, adapter registration, capability gates, cancellation and iterative SCC ordering. npm test passed 2 tests including a 15,000-step chain. Next add SSMS lexer and parser.

## P1 · token stream

Core 1a24661 passed GitHub Checks run 52237589457, including TypeScript checks. Initial scaffolding CI failed before src was populated. npm test passed 4 tests after lexer and batch splitter. Next parse statements and handle settings.

## P1 · parser

Lexer f395230. Added cursor grammar, SQL Server types, SSMS transitions, constraint/index and partition models. npm test passed 7 tests including synthetic non-semicolon exports and 11 unsupported inputs. See coverage for partial syntax. Next normalize and plan.

## P2–P3 · comparison and plan

Parser 220c6d9. npm test passed 11 tests. Added SQL Server registry, canonical native property comparison, completeness flags, partial/full scope, dependency order, rename hints and risk classifications. Unknown expressions remain uncertain. Complex transitions, name mappings and exact dependency preservation remain pending. Next implement narrow metadata guard and real integration checks.

## P4–P5 · isolated recipe and integration matrix

Comparison e18d0f9. Added bounded dbo heap trial, metadata guards, preflight and transactional revalidation. npm test passed 13 local tests. Real 2019/2022 runs pending on GitHub Actions. Public migrations remain disabled. Next inspect both SQL jobs and fix failures.

## P5 / P8 · guarded browser preview

ab77b08, GitHub Actions run 52238486642 passed Checks, SQL Server 2019 CU28 (15.0.4385.2, job 161542282443) and 2022 CU16 (16.0.4165.4, job 161542282438). Confirmed log markers for the synthetic fixture. Exposed that bounded heap recipe through the engine with explicit confirmations. Added responsive editors, worker, synthetic examples, reports and language/theme preferences. npm test passed 14 tests. Local browser binary missing, browser run delegated to CI. Pages was disabled at initialization.

## P8 · browser regression

UI 7f67eb7. Run 52239029855 reached the end of the browser assertions including actual clipboard and SQL download. Console check failed on a missing favicon. Added a local SVG and retained the strict check. Re-run pending.

## P3 / P7 · regression matrix

15a8935 browser job 161544370267 passed clipboard, download, examples, language, theme and 390px responsive checks. npm test passed 20 tests, including 500 malformed fixtures, 2,000-table permutation, category completeness, FK candidate keys and deterministic migration checks. Added a public-API varchar(100) to varchar(200) live exercise and negative cases. Awaiting both SQL jobs for the added exercise.

## P5 / P6 · additive secondary objects

Pages deployment 52239352463 succeeded from 15a8935 via gh-pages e49ab66. Added published browser check. 712fede live job 161544951880 passed initial drift matrix and isolated expansion but failed while creating a negative test table. Changed computed-only fixture to use a stored base column and added per-case logs. Added trial-only named integer defaults, nonclustered indexes, nonclustered PK and UQ. npm test passed 21 tests. Do not expose secondary objects before live jobs pass.

## P6 / P8 · explicit review

Published browser smoke 52239604804 passed against https://doc-weave-kit.github.io/SchemaDiff/ with generated SQL, clipboard, download and 390px checks. Added mapping/collision checks, reset confirmations on edits, review flags and retained unsupported tokens for special definitions. npm test passed 23 tests. Mapping is review-only. No automatic rename, rebuild, partition move or destructive execution.

938fd5b CI 52239604600 passed browser, JS and both SQL Server jobs including secondary shape, uniqueness, independent reference catalog, reruns and wrong-state tests. Enabled only these tightly bounded additions. Switched secondary live cases to the public API for the next run.

## P5 · trial-only length and numeric boundaries

98b30a1 enabled live-checked additive objects. Added opt-in trial checks for same-collation VARCHAR and NVARCHAR byte limits, including trailing spaces, and INT / BIGINT bounds. No general cast or lossy conversion. npm test passed 25 tests. Public conversion gate stays closed pending real database results.

## Preview 0.1.0-preview.2 · release candidate

dccb4cb passed run 52240041355 on SQL Server 2019 and 2022 including byte limits, trailing spaces and integer extremes. Exposed only those conversions with explicit acknowledgement, off by default. The follow-up CI uses public compare() for the conversion cases. Local npm test passed 26 tests. V1 remains incomplete. Never describe the preview as general production migration support.

## P7 · independent browser and parser checks

18d6e66 local npm run check, npm test (26 passed), npm run build and diff checks passed. Organization card and diagram updated in Doc-Weave-Kit/doc-weave-kit.github.io at bf4ca05, deployment 52240499087 succeeded. Added CI-only WebKit and ScriptDom tests, pending first run. The SQL integration runs are separate from those checks.

## 2026-12-28 · published scope and next work

- Source 18d6e66 passed GitHub Actions 52240483112 (26 unit/contract cases, syntax and type checks, build, Chrome, SQL Server 2019 and 2022). Public API tests covered both supported conversions and all secondary additions. The exact src tree was pushed to gh-pages at 560b7ef. The organization entry is a preview, per user request.
- Test tooling 86c51bd added TSql150Parser and TSql160Parser checks. Job 161549926957 matched all 30 accepted/rejected fixtures. These measure syntax acceptance only.
- Next implement typed dependencies and guards for existing indexes and constraints, then FK/CHECK validation, additional storage and partition metadata. Broaden collation and deployment privileges only after fixture verification. Do not drop or rebuild dependent objects automatically. Dedicated approval and recovery designs are still required for destructive paths. Complete real-device, concurrency and independent safety reviews before a production release.

Pages run 52240984064 succeeded at https://doc-weave-kit.github.io/SchemaDiff/. WebKit job 161549927285 passed mobile viewport, UTF-16 file import, local-only requests and worker cancellation. Added a live navigation check for the project card, version marker, coverage link and shared language/theme. No real iPhone was used.

## P3–P5 · relational state guards

Resumed from 66194fd with a matching local Git tree. Added exact old, intermediate and target predicates for multiple objects per heap, named integer CHECK, anonymous integer defaults, composite FK, retained indexes and opt-in standalone index replacement/removal. npm test passed 28 tests. npm run check passed. New shapes gated pending disposable server tests in tests/integration/relations.js.

## P1–P2 · native semantics

After f8f5e06, added contextual nullability, forward alias resolution, typed XML references, sparse column sets, versioned generated columns, ordered multi-column ALTER, ALTER INDEX SET/REBUILD, NEXT USED, range and destination validation, resource dependencies, option defaults, independent index and constraint identity policies and ambiguity diagnostics. npm test passed 33 cases. SQLCLR, schema collections and opaque statements remain manual. Definition-based matching is explicitly comparison-only.

## P6 · aligned columnstore trial

7807df1 covered native semantics. Added opt-in creation and verification templates for CCI, NCCI and aligned integer partition schemes, archive compression and ordered CCI on SQL Server 2022. npm test passed 34 tests. Dry construction of fixtures exercised the generator only. Feature remains blocked in the public adapter until the server matrix succeeds. First relational job 161679108833 passed on 2019.

## P4–P5 · reviewed operations

f8f5e06 relational matrix passed both engines in run 52280431106. Enabled relational paths and added gated isolated schema, exact rename, empty table and all-NULL column removal trials. No row-bearing table or populated column removal is allowed. npm test passed 35 cases. Awaiting live rollback, reference and rerun evidence. Columnstore trial 948498d pending.

## P5 · precision and identity

2c565c1 recorded reviewed operation trials. Added typed precision and scale guards, unchanged identity seed/increment/replication checks, MAX support and lossless conversion preflight. Round-trip decimal conversion distinguishes rounding from overflow. Data checks run only for OLD groups. npm test passed 36 tests. Awaiting both database jobs before public use.

## P3 / P6 · dependency review

0148cb5 added precision fixtures. Exposed dependency edges in the local report, including constraint-owned indexes, partition columns and filegroups, temporal history and trigger targets. Unknown statements remain incomplete and retain source tokens. Plan includes bilingual risk notes and exact dependency actions. Stale worker messages are ignored. npm test passed 37 tests.

## P6 · columnstore evidence and filter trial

948498d passed 52281137036 on both engines including ordered CCI on SQL Server 2022, NCCI and aligned integer partitions with archive compression. Exposed the columnstore opt-in. After dependency commit 2c5fe89 added trial-only IS NULL / IS NOT NULL filtered indexes, verified INCLUDE/key direction predicates and a closed option list. npm test passed 38 tests. Rebuilding requires explicit dependency approval and forbids unknown storage, options or compression.

## P7 · contention and cyclic constraints

6d7c5df SQL Server 2019 job 161684306772 reported Msg 1934 when creating the independent filtered-index fixture with SQLCMD defaults. Added -I to use quoted identifiers for this session, retaining all script checks. Added two-session lock timeout, concurrent drift and cyclic FK fixtures. JS syntax checks and 38 local tests passed. Awaiting live evidence.

## P5 · catalog drift

2c5fe89 passed both engines in 52281831250 including identity and decimal fixtures. fe687d0 failed on the filtered source guard in 52282195115. Isolate index references to the same table when a filter is modeled and keep checking every index definition and external dependency. Added catalog diagnostics, strict boolean options, unresolved references, computed/full-text exclusions and tighter reviewed drop guards. Local suite passed 39 tests.

## P6 / P7 · public API and browser controls

7d134a6 submitted typed filtered-index guards to both engines. All SQL fixtures now call compare() through the same public entry point as the browser. Added default replacement/restoration, strict mode, reference and rollback checks, explicit UI review controls, paste checks and new examples. Fixed overly broad table rename hints. Local npm test passed 39 tests. Preview.3 publication waits for the public matrix.

## P5 / P7 · preserve unmodeled metadata

After 7ec2049, added rejection of explicit object grants and extended properties, an exclusive table lock for existing ordinary groups before in-transaction data checks and refusal of DML-only targets for table removal. Added destructive-drift, schema rollback and reference checks. Expanded WebKit mobile testing to 1,500 tables per editor using the iPhone 13 profile. Local suite passed 40 tests. Database and mobile checks pending.

## P4 / P7 · guarded default backfill and independent checks

7d134a6 passed both real SQL Server jobs in 52282784219. Confirmed local filtered-index dependencies, options, cyclic FKs, lossless conversions, identity checks, reviewed changes, concurrent drift and lock timeout. 268e3a8 passed 52283421547 including WebKit iPhone 13 emulation with 1,500 tables per editor (813 ms in that run). Checked roadmap lines 27, 30, 88, 94, 95, 104 and 115 within the published coverage limits.

Added a separate opt-in for one new NOT NULL integer column with a named literal default. The script verifies all backfilled rows and never rewrites later values on rerun. Added independent public-output checks across 20 operations, versioned ScriptDom cases for outer and inner batches, and a live rollback/rerun fixture. Local suite passed 42 tests. Wait for real engine evidence before publishing this source.

## P7 · independent references and resource limits

6eeab67 passed ScriptDom and mobile WebKit in 52283812919. The reference job compares 262 versioned inputs, including the generated migration, verification, preflight and nested dynamic batches. Strengthened independent database comparisons for anonymous defaults, CHECK constraints, replacement and removal of indexes and both nullability directions. Added a CI performance gate. Local Node 24.24.0 with a 256 MiB old-space limit processed 2,500 tables on each side plus JSON in 2,124 ms with peak process RSS of 303,844 KiB. This measures a synthetic workload, not a universal memory guarantee.

## P7 / P9 · audit and publication checks

7ec2049 passed both SQL Server versions via the public API in 52283148482. 68860b6 passed the benchmark and Chromium jobs of 52284025274 and the WebKit / ScriptDom workflow 52284025255. Updated README in both languages, the coverage matrix, the safety checklist and the architecture decision. The [verification record](docs/verification.md) distinguishes live, emulated and unverified environments. Mobile evidence is Playwright WebKit with iPhone 13 parameters. No physical phone was attached.

Added a separate three-node transitive closure oracle (512 graphs), explicit composite FK edges, injection and browser policy checks. npm test passed 45 tests locally. Reviewed all remaining gates and the common preflight, mutation and postcondition paths. Added an exact-content check for the 25 files served from the Pages root. The independent review and production release rows stay open. Automated regression and parser cross-checks cannot certify independent security approval.

268e3a8 passed both real server jobs in 52283421507. The additional nullability regression in 68860b6 failed after the test dropped and recreated OneColumn without reseeding it. The earlier guard checks and both extended relational runs had passed by then. Added a fresh seed and an explicit assertion before migration. Split the two SQL Server jobs into six isolated suites per engine for shorter feedback and fewer dependencies between fixtures. Both standalone integration commands still run the entire matrix. No application files changed. Awaiting the corrected database runs before publishing.

## P8 / P9 · preview.3

6eeab67 passed 52283812894 on SQL Server Developer 2019 CU28 and 2022 CU16, including the explicit integer backfill, application lock, drift, identity and precision checks. The browser tree 9205332996c782915e7815a78db23a898c7c9990 is identical in 6eeab67, 68860b6 and 5c6aeb9. The last two commits changed the test harness and documentation only.

[5c6aeb9](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/5c6aeb901f25f3ea38f2964a3697ef81413c9fe6) passed all [14 checks](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285202958) and [both compatibility jobs](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285203092). All six SQL suites passed on both engines, including the corrected seed, drift, rollback, exact repeat, strict rerun and independent catalog assertions. The Node suite passed 45 tests. Published the tested source via [9db635c](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/9db635cb80da2c518ddf1bbea52f61fd26198fb2). Updated the bilingual organization project card in [01faab0](https://github.com/Doc-Weave-Kit/doc-weave-kit.github.io/commit/01faab0142e654849000c771ef63783a262ffa89).

Remaining gates are independent review and a production-ready release. Before lifting Preview, obtain an independent review of parser ambiguity, security, dependency handling and transaction behavior. Resolve any findings, repeat the full matrix on the release tree and publish the verified release with its scope. No user databases or private exports were used.

[Project Pages deployment](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285789319) and [organization deployment](https://github.com/Doc-Weave-Kit/doc-weave-kit.github.io/actions/runs/52285811372) both completed successfully. See [published browser smoke](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/workflows/pages-check.yml) for the live bilingual card, asset and browser checks on this documentation commit.

## 2026-12-28 · preview acceptance

Verified [e815c31](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/e815c31f86b36f0ed249bfb58737bd7b9619f3e1) against the final workflow results. All [14 main jobs](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285994531) passed, including six suites each on SQL Server 2019 and 2022. [WebKit and ScriptDom](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285994451) passed. The [live browser check](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285994374) verified the bilingual organization entry, preference transfer, SQL copy and download, and byte equality for all 25 published files.

Preview acceptance is complete within the documented scope. The 74/76 count preserves the original checklist. The remaining work is independent review followed by V1 release. This status update changes documentation only.

## 2026-12-29 · TypeScript migration

Converted all 22 application modules to strict TypeScript. The browser and Node suites use the compiled ES modules. TypeScript is pinned as a development dependency. CI checks the worker separately and compiles a consumer of the emitted public declarations. The Pages check compares runtime assets against a clean build after deployment.

Local checks on Node 24.24.0 passed with 45 Node tests and the Chromium smoke suite. The 2,500-table benchmark completed in 1,861 ms under a 256 MiB V8 old-space limit. A one-off comparison with d1f1483 produced identical JSON for 456 comparisons across both engine versions and six option sets. All 262 reference cases matched byte for byte. This checks generated inputs to ScriptDom. Live engine and ScriptDom results are tracked separately in CI. No change to the preview release gates.


## 2026-12-29 · P0 migration SQL · preview.4

Before the fix, fresh Chromium contexts on the [project Pages site](https://doc-weave-kit.github.io/SchemaDiff/) showed seven blocked migrations, two scoped no-ops and one incomplete rename. All ten disabled SQL copy and download. The example loader provided a binary collation but no database, maintenance or completeness confirmations. The guarded group validator declined the recipe, the worker returned an empty migration, and the UI tied both export buttons to that single field. Pasted plain strings without a collation also failed normalization. The original invoice fixture combined a clustered anonymous PK with a DECIMAL default and index key outside the supported group.

[Engine 03cdfd0](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/03cdfd0f077d914e83278773f99c6f65681fd6d6) shares typed operations and data checks between Basic and Guarded SQL. It preserves deployment gates and handles an implicit default on both sides of plain string changes. The invoice example now uses a named nonclustered key and integer total. Regression coverage keeps the former unsupported shape blocked. [UI and tests a5183a2](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/a5183a255ec1c241cd01c4853e961945b5921be5) add bilingual mode-specific guidance and exports, a custom keyboard-accessible modal, demo-only confirmations and edit invalidation. See the [example matrix](docs/coverage.md).

- Local Node 24.24.0 with TypeScript 5.9.3 passed `npm run check`, `npm test` (49 passed, zero skipped), and `node --max-old-space-size=256 scripts/benchmark.js` (2,500 tables per editor). A separate comparison against 113a386 found all 226 guarded SQL, read-only and nested batches in the release fixtures byte-identical. Local Chromium passed `scripts/browser.py`, including actual clipboard and downloaded file equality.
- [Checks](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52421596890) passed all 14 jobs, including Chrome, Node and six guarded suites each on SQL Server 2019 CU28 and 2022 CU16 Developer (columns, keys, core, references, storage, defaults). [Compatibility](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52421596904) passed WebKit with an iPhone 13 profile and all 302 ScriptDom parser cases, including Basic SQL. These integration tests exercise Guarded SQL. Basic SQL remains review-only.
- [Published build d321bf9](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/d321bf98990cc8f4e44d3bbe3c289d84e5cf815d) from a5183a2 passed [Pages deployment](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52422194343). Ran the published smoke checks directly against https://doc-weave-kit.github.io/SchemaDiff/ with Chromium and the environment proxy. All ten examples passed both mode expectations, including fresh-session widening, real clipboard and download equality, custom dialogs, invalidation, manual narrowing approvals, EN/ZH and 390px layout. The bilingual organization card opened preview.4 with shared preferences. All 28 runtime files matched the local build byte for byte.

No required P0 test was skipped. Mobile testing used emulation. There was no physical phone test, production database connection or independent human sign-off. The remaining gates are independent review and V1 release.
