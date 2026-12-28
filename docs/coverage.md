# Coverage · prototype

Live fixtures passed on SQL Server Developer 2019 CU28 (15.0.4385.2) and 2022 CU16 (16.0.4165.4). Evidence applies only to the cases below. Unrecognized structural input blocks planning. Recognition, comparison, trial generation and live verification are independent gates.

| Feature | Recognition | Comparison limits | Live verification |
| --- | --- | --- | --- |
| SSMS | USE, standalone GO, common SET, nested comments, bracketed/quoted names | GO repeat counts, SQLCMD and unsafe settings blocked | Local fixtures |
| Tables | CREATE, single ALTER ADD/DROP/ALTER, LOCK_ESCALATION | Explicit nullability preferred. Unsupported transitions block | Create ordinary dbo heap |
| Columns | Standard built-ins, identity, computed, persisted, sparse, rowguid, masked, encrypted, generated row markers | Expression tokens only. Unknown types, typed XML, column sets blocked | Limited ADD and ALTER below |
| Constraints | Inline and named PK/UQ/FK/CHECK/DEFAULT, trust and disable | No expression solver. No inference of system-generated names | Add named integer DEFAULT, nonclustered PK or UQ |
| Indexes | Rowstore keys, includes, filters, common options, disable/drop, CCI/NCCI, ordered CCI (2022) | Storage options and compression compared conservatively. XML, spatial, full-text and rebuild blocked | Add one nonclustered rowstore index |
| Partitions | RANGE functions, schemes, ON mapping, compression tokens | No relocation, SPLIT, MERGE or SWITCH | None |
| Other | CREATE SCHEMA, alias declaration | Alias use, temporal, graph, memory-optimized, ledger, programmable objects and conditional DDL blocked | None |

Recognition is a subset grammar. It does not establish SQL Server validity. Do not use comparison as a syntax validator.

## Exact migration boundary

* Use Partial scope with exact names, the dbo schema, Latin1_General_100_BIN2, a non-system destination, simple ASCII identifiers, and PRIMARY uncompressed disk heaps. Both exports must contain complete table definitions. The engine requires an isolated maintenance window, destination confirmation and full metadata visibility. SQL runs in a fresh, non-implicit session. See [safety](safety.md).
* Tables may have INT, BIGINT, VARCHAR(n) and NVARCHAR(n) with known nullability. Up to 16 target tables, 64 columns per table, a conservative 7,900-byte row limit, eight column changes per table and 64 operations per script. MAX, custom collations, identity, computed columns and pre-existing indexes or constraints block writes.
* Eligible actions include creating an ordinary heap, adding nullable columns, same-type widening and nullability changes with a NULL scan when tightening. With the conversion control explicitly enabled, same-type narrowing uses DATALENGTH including trailing spaces and Unicode bytes. INT and BIGINT conversions check signed INT bounds when narrowing. No general casts, decimal rounding, transcoding or data fixes.
* An otherwise unchanged, empty-of-dependencies heap may receive one named integer literal default (0 to 999999999), one nonclustered primary or unique constraint, or one nonclustered rowstore index. Index keys are one to eight INT/BIGINT columns. Optional INCLUDE columns and key direction are checked. Unique keys get a duplicate scan. Custom options, storage clauses, filters and implicit names require manual work. Rebuilds, drops, rename execution, CHECK and FK generation are blocked.
* The table group must be exactly old or exactly target. Mixed groups can resume when individually recognized. A half-applied table group fails closed. Rerun off rejects already-converged changed groups. Standalone verification checks the modeled target only. Catalog predicates revalidate touched columns, dependencies, index keys, status, default definitions and unexpected objects. They cannot detect every dynamic or external consumer.
* Parsing limits per editor are 4 million UTF-16 units, 250,000 tokens, 30,000 objects and 64 nesting levels. The UI limits individual result views to 500 rows and cancels jobs after 20 seconds. JSON reports contain source excerpts. Opaque special definitions remain in report contexts. Uncertain expression changes are unknown.

## Evidence and gaps

[Heap and secondary fixtures](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52239604600) and [conversion fixtures](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52240041355) run in disposable Linux containers. Tests compare independently created reference tables, preserved values, duplicate and NULL rejection, drift, rollback, repeat execution, ambient transactions, database and permission guards. [Browser smoke](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52239604804) covers the deployed preview in Chrome.

No verified support for other builds or editions, online operations, database-wide convergence, cross-server metadata, live concurrent DDL, all SSMS options or data movement. Real-device testing, exhaustive security and independent release reviews remain open. Read [TODO](../TODO.md) and [PROGRESS](../PROGRESS.md) before extending support.

The [ScriptDom comparison](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52240912521) checks 15 synthetic inputs against each of the 150 and 160 parsers. Run bash scripts/reference.sh with Node, .NET 8 and access to NuGet. These fixtures do not establish complete grammar support.

Mobile WebKit passed a 390px viewport check, UTF-16 file import, local network request checks and cancellation on edit in the same compatibility workflow. This is browser emulation.

### Extended SSMS comparison

Declared aliases retain schema-qualified identity and base properties. Typed XML dependencies, special table features and unresolved aliases require manual review. ANSI_NULL_DFLT_ON and ANSI_NULL_DFLT_OFF supply contextual defaults when enabled. Multi-column ADD/DROP, ALTER INDEX DISABLE/REBUILD/SET and scheme NEXT USED are modeled. Exact or ASCII case-folding policy applies only to identifiers. Alternative definition-based constraint and index matching reports names and blocks ambiguous matches. These comparison policies never authorize an implicit rename.

### Dependency evidence

Report contexts include structural references, constraint ownership, partition keys, filegroups, history pairs and trigger targets when parsed. External and special definitions remain opaque, carry source tokens and block the plan. No static parser can prove absence of dynamic consumers. Catalog checks reject additional objects and references at deployment. Review cross-database references and application consumers separately.
