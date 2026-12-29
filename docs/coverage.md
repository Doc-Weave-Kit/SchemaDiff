# SchemaDiff · SQL Server coverage

The [preview](https://doc-weave-kit.github.io/SchemaDiff/) handles a subset of SSMS exports. Syntax recognition, semantic comparison and eligibility for migration are separate decisions. A successful comparison only covers the explicitly modeled properties. The [test evidence](verification.md) identifies tested builds and limits.

| Area | What the comparison recognizes | Guarded migration scope |
| --- | --- | --- |
| Script context | USE, standalone GO, common SET options, nested comments, bracketed and quoted identifiers. ANSI_NULL_DFLT_ON and ANSI_NULL_DFLT_OFF can supply a nullability default. | No replay of input batches or DML. Dynamic or conditional DDL, unsafe settings, SQLCMD and GO counts block generation. |
| Tables and schemas | CREATE, ALTER ADD/DROP/ALTER, multiple ADD/DROP members and lock escalation. Partial scope follows target tables. | Empty schema owned by dbo, ordinary heap creation, isolated reviewed rename or empty-table removal. |
| Columns | Built-ins, declared aliases, collation, identity, computed, persisted, sparse, rowguid, masking, encryption and generated markers. | Add nullable columns, checked type or nullability changes, one reviewed constant backfill, unchanged integer identity, isolated rename or all-NULL column removal. |
| Constraints | Inline and separate PK/UQ/FK/CHECK/DEFAULT, trust, replication and disabled state. | Integer defaults including system-named additions, simple named CHECK, named nonclustered PK/UQ and matching named foreign keys. |
| Rowstore | Keys, direction, INCLUDE, filter, options, placement and status. ALTER INDEX DISABLE/REBUILD/SET affect the modeled definition. | Nonclustered rowstore creation and approved replacement or removal, within the rules below. |
| Columnstore | CCI, NCCI, ordered CCI on 2022, compression and alignment. | Opt-in creation on an otherwise unchanged heap. No conversion of existing indexes or partition movement. |
| Partitioning | RANGE boundaries, schemes, destinations, NEXT USED, placement and compression. | Check a pre-existing aligned integer partition layout before creating a CCI. No SPLIT, MERGE, SWITCH or relocation. |
| Specialized definitions | Typed XML dependencies, external/temporal/ledger/graph tables, triggers and other unsupported syntax can contribute source tokens, references or diagnostics. | Manual review. No automatic plans for these features, custom types, computed columns, full-text, XML or spatial indexes. |

## Basic SQL and example outcomes

The default Basic SQL export renders the complete supported scope for review. Partial scope follows TARGET tables. Missing categories never imply permission to remove an object. Full scope still requires explicit schema names and completeness. Both modes reject selected subsets, unresolved structural errors, unsupported combinations and missing risk approvals. The same typed groups feed both writers.

For ordinary dbo heaps Basic SQL can quote additional table and column names, including spaces and escaped closing brackets. It permits wider variable-length rows beyond the guarded row estimate. Two omitted string collations compare as the same symbolic database default. Verify that assumption independently. Explicit matching collations are preserved. A collation change, unsupported type pair or ambiguous expression needs manual review. Review output does not imply that these extra forms have been verified on a live database.

| Synthetic example | Basic SQL on first comparison | Guarded SQL on first comparison | After explicit demo setup |
| --- | --- | --- | --- |
| Widen a column | ALTER COLUMN to VARCHAR(200) NULL | Deployment confirmations needed | Guarded expansion |
| Unexpected drift | ALTER COLUMN from 50 to 200 | Deployment confirmations needed | Checks 50 as OLD and 200 as TARGET |
| Add a nonclustered index | CREATE INDEX with INCLUDE | Deployment confirmations needed | Guarded index |
| Add CHECK constraint | Reject invalid rows and add CHECK | Deployment confirmations needed | Guarded CHECK |
| Equivalent definitions | No migration | No migration | No setup |
| Partial export | No change in TARGET scope | No migration | No setup |
| Constraints & indexes | Review dependency replacement | Also requires deployment confirmations | Approved replacement of named integer default and index |
| Create aligned CCI | Review columnstore creation | Also requires deployment confirmations | Approved aligned CCI |
| Rename column | Supply explicit mapping and review references | Also requires deployment confirmations | Approved single Name → FullName mapping |
| Partition split | Manual only | Manual only | No setup |

For the three approval examples, granting the stated operation permissions in settings also unlocks Basic SQL without deployment confirmations. Simulated deployment settings are available only on unedited examples. Basic checks are review text, never evidence that the data passed.

## Conditions for Guarded SQL

- Use exact identifier matching, dbo as default schema, Latin1_General_100_BIN2 and simple ASCII identifiers. Confirm the destination database, exports of all columns, constraints and indexes, and exclusive access during maintenance. Verify any export database mapping. Choose the matching server major version. Use an existing authorized session as described in the [safety checklist](safety.md).
- Use Partial for ordinary changes. Tables absent from the target remain outside the write plan. Full scope requires explicit schema and completeness declarations. The only supported table removal uses Full dbo scope and checks that no other user table exists there.
- Any unresolved diagnostic, ambiguous object match, unmodeled state or unsupported operation can block the complete script. Definition-based name matching, ASCII case folding, strict ordering and selected subsets are comparison or review features. Explicit name mappings never imply permission to rename.
- Nonpartitioned heaps must use PRIMARY. Ordinary groups reject hidden dependencies, compression, computed columns, unsupported table attributes, explicit object permissions, extended properties, full-text indexes and unknown user-created statistics. Exact checks include type IDs, byte sizes, nullability, identity properties, status and dependencies. A missing or different object is only accepted when that absence or definition is expected for the whole group.
- Normal plans allow up to 16 target tables, 64 columns per table, eight column operations and eight modeled secondary objects per table, and 64 steps. A conservative row estimate of 7,900 bytes and a separate predicate complexity limit can reject smaller plans. Each supported combination must also satisfy the operation-specific rules.

## Data and dependency rules

**Column values.** Use INT, BIGINT, DECIMAL(p,s), VARCHAR(n/MAX) or NVARCHAR(n/MAX), with known nullability and effective collation. Tightening requires a NULL scan. Reviewed conversions include signed integer bounds, byte limits measured with DATALENGTH including trailing spaces, and decimal round trips through the destination and source types. Overflow and rounding have different errors. No code page conversion or automatic truncation. Existing integer identities must match seed, increment, nullable and replication state.

**Defaults and backfill.** A default must be one nonnegative integer literal up to 999999999. Anonymous defaults are verified by parent, bound column, system naming and definition. Replacing or removing one by a guessed name is prohibited. A new NOT NULL column on an existing heap is allowed only as one isolated INT or BIGINT addition with its own named default and specific backfill approval. The migration checks all filled rows before commit. Once the target schema matches, reruns leave later user edits alone.

**Keys and constraints.** Index keys use one to eight INT/BIGINT columns. Unique keys get a duplicate scan. A named CHECK can compare one integer column with a supported integer literal. Foreign keys need matching integer columns in order and a single existing, unchanged, unfiltered unique key. Use NO ACTION and enabled, trusted constraints. Adding both sides of a cyclic reference is possible when both parent keys already exist. Orphan checks honor nullable composite keys. FK removal and key replacement require manual review.

**Secondary indexes.** INCLUDE, ASC/DESC, uniqueness, status, PRIMARY placement and optional single-column IS NULL or IS NOT NULL filters are checked. The closed option set includes FILLFACTOR from 1 through 99, PAD_INDEX with explicit fill factor, ALLOW_PAGE_LOCKS, ALLOW_ROW_LOCKS, STATISTICS_NORECOMPUTE and OPTIMIZE_FOR_SEQUENTIAL_KEY. Combinations outside the tested grammar are blocked. Only approved dependency replacement can remove and restore a supported named definition. Explicit removal controls are separate. No online rebuild, data movement or compressed rowstore replacement.

**Columnstore.** An unchanged ordinary heap supports one CCI or NCCI. SQL Server 2022 also supports ordered CCI. The partitioned recipe requires an unchanged integer RANGE function with at most 366 supported boundaries, an aligned scheme using ALL TO PRIMARY and a clustered columnstore target. The guard checks placement, partition ordinals, boundaries, per-partition COLUMNSTORE or COLUMNSTORE_ARCHIVE and column order where applicable. A change to the function, partition scheme or base table blocks the recipe.

**Renaming and removal.** Use one explicit same-schema table mapping or same-table column mapping with unchanged definitions. Confirm both rename authorization and review of external references. Only plain isolated heaps qualify. Dropping a column requires every value to be NULL. Dropping a table requires it to be empty and both removal controls enabled. The engine never infers these actions from resemblance.

## Operational limits

The parser limits each editor to 4 million UTF-16 code units, 250,000 tokens, 30,000 objects and 64 nesting levels. The browser shows up to 500 rows per view and terminates comparisons after 20 seconds. Editing invalidates previous output. JSON exports may contain source text. No static analysis can identify every dynamic SQL consumer or cross-database reference.

Developer editions of SQL Server 2019 CU28 and 2022 CU16 are the tested engines. Other builds, editions, online changes, arbitrary SSMS exports, live production workloads and database-wide convergence have no blanket guarantee. See [TODO](../TODO.md) and [PROGRESS](../PROGRESS.md).
