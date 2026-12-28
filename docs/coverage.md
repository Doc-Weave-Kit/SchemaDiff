# Coverage · prototype

SQL Server 2019 and 2022 are candidate engines. No live-verified features yet. No production migration output. Unrecognized structural input blocks planning. Recognition, comparison, trial generation and live verification are independent gates.

| Feature | Recognition | Comparison limits | Live verification |
| --- | --- | --- | --- |
| SSMS | USE, standalone GO, common SET, nested comments, bracketed/quoted names | GO repeat counts, SQLCMD and unsafe settings blocked | None |
| Tables | CREATE, single ALTER ADD/DROP/ALTER, LOCK_ESCALATION | Explicit nullability preferred. Unsupported transitions block | None |
| Columns | Standard built-ins, identity, computed, persisted, sparse, rowguid, masked, encrypted, generated row markers | Expression tokens only. Unknown types, typed XML, column sets blocked | None |
| Constraints | Inline and named PK/UQ/FK/CHECK/DEFAULT, trust and disable | No expression solver. No inference of system-generated names | None |
| Indexes | Rowstore keys, includes, filters, common options, disable/drop, CCI/NCCI, ordered CCI (2022) | Storage options and compression compared conservatively. XML, spatial, full-text and rebuild blocked | None |
| Partitions | RANGE functions, schemes, ON mapping, compression tokens | No relocation, SPLIT, MERGE or SWITCH | None |
| Other | CREATE SCHEMA, alias declaration | Alias use, temporal, graph, memory-optimized, ledger, programmable objects and conditional DDL blocked | None |

Recognition is a subset grammar. It does not establish SQL Server validity. Do not use comparison as a syntax validator.
