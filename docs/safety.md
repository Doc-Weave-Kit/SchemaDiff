# Deployment review

**Basic SQL is review-only.** It contains real DDL. Copying it does not confirm database identity, export completeness, live dependencies, concurrency, drift, transaction safety or repeatability. Do not deploy this preview. A data check in the text has not been executed. Inspect DATALENGTH in bytes including trailing spaces (2 × n bytes for NVARCHAR(n)), NULLs, integer limits and DECIMAL overflow and round-trip rounding. Do not truncate, backfill or delete rows to silence a check. Review the entire dependency group before approving replacement.

The example dialog supplies simulated acknowledgements only for an unmodified built-in example and the dummy database `SchemaDiff_Demo`. It never populates real deployment fields. Discard simulated artifacts before reviewing real exports. Editing input or settings invalidates the simulation and output.

## Guarded SQL checklist

Only Guarded SQL has the deployment safeguards described below. A blocker never triggers automatic fallback to Basic SQL.

1. Compare complete synthetic or sanitized exports before handling sensitive definitions. Verify the source database and intended deployment connection independently. Check schema names, exact case, collation, default schema, export options and the entire target scope.
2. Review incoming references, triggers, statistics, replication, change tracking, dynamic SQL, external clients, cross-database references and positional INSERT or SELECT consumers. The local graph and server catalogs cannot prove the absence of all external dependencies. No automatic dependency drops. The current guard demands an already authorized sysadmin session for broad catalog visibility. Do not grant privileges simply to run the tool.
3. Verify current backups and restore procedures. Test the actual script and negative cases on a representative staging copy with the same build and settings. Budget disk, transaction log, tempdb, lock duration and rollback time. No online rebuild guarantee. Full data scans and duplicate checks may block other work.
4. Use an isolated maintenance window covering DDL and DML. An exclusive application lock coordinates cooperating deployments only. Another session can ignore it. The migration uses a 10-second lock timeout and no automatic retries.
5. Use a fresh SSMS connection directly to the confirmed database. Disable SQLCMD mode. Never add USE or wrap in a transaction. Run standalone preflight first. Review all emitted SQL. The migration repeats checks inside its transaction and sets XACT_ABORT, LOCK_TIMEOUT and ANSI options for this session. Close the session afterwards.
6. Only an exact old group may change. A converged group skips in rerunnable mode. Mixed unrecognized states stop. A constraint name conflict, unmodeled dependencies, invalid data or catalog mismatch throws. Errors caught inside the transaction roll back the owned transaction and rethrow. PRINT messages before COMMIT do not prove success.
7. After a confirmed commit, run standalone verification and independent row/value checks. On interruption or unexpected state, preserve logs, inspect the connection and transaction, compare fresh exports and follow the approved recovery plan. Never infer success from a lost connection.

## Review the exact operation

- The migration acquires an application lock and takes exclusive table locks for existing ordinary groups in the old state. Data checks run again within the transaction. Removal checks take exclusive locks before destructive DDL. Standalone preflight leaves these exclusive locks out. Keep the full maintenance window in effect across all steps.
- When approving a backfill, check the business meaning of the literal for every existing row. Verify the default also belongs on future inserts. A successful rerun verifies schema only and does not reset changed values.
- Approving dependency replacement allows temporary removal and restoration of the listed definitions. Check the Plan tab for each action. Investigate grants, extended properties, user statistics and out-of-scope dependencies instead of deleting them to bypass a guard.
- Allow space for full scans, columnstore construction, sorting, the transaction log, tempdb and rollback. No script requests an edition-specific online fallback. Watch for blocking and plan a recovery window on multi-million-row tables.

| Error | What to check before retrying |
| --- | --- |
| 51000–51004 | Connection, transaction ownership, database, version, collation, metadata visibility and DDL triggers. |
| 51005, 51007–51010, 51013 | Refresh exports, inspect object definitions, constraint names and dependencies, then reconcile any partial state. |
| 51011 | Check for another deployment and coordinate exclusive access. Native SQL Server lock errors can also surface. |
| 51006, 51012, 51014–51019 | Investigate NULLs, duplicate keys, overflow, excess bytes, invalid CHECK values, orphan keys or decimal rounding. Never silently change data to force a pass. |
| 51021–51022 | Removal would discard values or a backfill failed its data check. Stop and review the migration. |
