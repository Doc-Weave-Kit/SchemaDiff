// Closed grammar for ordinary PRIMARY heaps. No expression or input SQL is replayed.
import { reviewed, reviewState, reviewData } from './reviewed.js';
import { attach, relationPredicates } from './relations.js';
import { physicalRecipe, physicalState, placement } from './physical.js';
import { complete } from './plan.js';
export const quote = (s) => '[' + s.replaceAll(']', ']]') + ']';
export const literal = (s) => "N'" + s.replaceAll("'", "''") + "'";
const qualified = (p) => p.map(quote).join('.');
const collations = ['Latin1_General_100_BIN2'];
const safe = (s) => typeof s === 'string' && /^[A-Za-z_][A-Za-z_0-9]{0,127}$/.test(s);
const eq = (field, s) => field + ' COLLATE Latin1_General_100_BIN2 = ' + literal(s);
const sized = (t) => ['nvarchar', 'varchar'].includes(t.name);
const bytes = (t) => t.name === 'int' ? 4 : t.name === 'bigint' ? 8 : t.name === 'decimal' ?
    t.precision <= 9 ? 5 : t.precision <= 19 ? 9 : t.precision <= 28 ? 13 : 17 : t.bytes;
const capacity = (t) => bytes(t) === -1 ? Infinity : bytes(t);
const numeric = (t) => 'decimal(' + t.precision + ',' + t.scale + ')';
function identityPredicate(n) {
    if (!n.identity)
        return 'c.is_identity=0';
    const { seed, increment, replication } = n.identity;
    return `c.is_identity=1 AND EXISTS (SELECT 1 FROM sys.identity_columns ic WHERE ic.object_id=c.object_id
          AND ic.column_id=c.column_id AND TRY_CONVERT(decimal(38,0),ic.seed_value)=${seed}
          AND TRY_CONVERT(decimal(38,0),ic.increment_value)=${increment} AND ic.is_not_for_replication=${+replication})`;
}
const reviewName = (s) => /^[\p{L}\p{N}_ \]\[-]{1,128}$/u.test(s);
function heaps(snapshot, o, basic = false) {
    const valid = basic ? reviewName : safe;
    const tables = new Map();
    for (const x of snapshot.objects) {
        if (x.kind !== 'table')
            continue;
        if (x.path[0] !== 'dbo' || !valid(x.path[1]) || Object.keys(x.native).some(k => k !== 'storage') ||
            (x.native.storage && (x.native.storage.space !== 'PRIMARY' || x.native.storage.partition.length)))
            return null;
        tables.set(x.path[1], new Map());
    }
    for (const x of [...snapshot.objects].sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))) {
        if (x.kind === 'table')
            continue;
        if (['index', 'constraint'].includes(x.kind))
            continue;
        if (x.kind !== 'column' || !valid(x.path[3]))
            return null;
        const n = x.native, t = n.type;
        if (!t || !['varchar', 'nvarchar', 'int', 'bigint', 'decimal'].includes(t.name) || typeof n.nullable !== 'boolean' ||
            Object.keys(n).some(k => !['type', 'nullable', 'collation', 'identity'].includes(k)) ||
            (!sized(t) && n.collation !== undefined) ||
            (sized(t) && ((basic ? n.collation !== undefined && !safe(n.collation) : n.collation !== o.collation) || !(t.bytes > 0 || t.bytes === -1))))
            return null;
        if (n.identity && (!['int', 'bigint'].includes(t.name) || n.nullable ||
            ![n.identity.seed, n.identity.increment].every(v => /^-?\d{1,18}$/.test(v))))
            return null;
        tables.get(x.path[1])?.set(x.path[3], n);
    }
    for (const columns of tables.values()) {
        if (!columns.size || columns.size > 64 || [...columns.values()].filter(n => n.identity).length > 1 || !basic && [...columns.values()].reduce((a, n) => a + (bytes(n.type) === -1 ? 24 : bytes(n.type)) + 2, 0) > 7900)
            return null;
    }
    return tables;
}
const switches = ['full', 'rerun', 'strictOrder', 'completeColumns', 'completeConstraints', 'completeIndexes',
    'backfill', 'confirmDatabase', 'maintenance', 'mapDatabases', 'columnstore', 'convert', 'dropTable', 'dropColumn', 'dropIndex',
    'dropConstraint', 'referencesReviewed', 'allowRename', 'dependencies', 'matchConstraints', 'matchIndexes', 'rebuild'];
export function deploymentGates(o) {
    const codes = [];
    if (!safe(o.database) || !o.confirmDatabase)
        codes.push('CONFIRM_DATABASE');
    if (!collations.includes(o.collation))
        codes.push('BINARY_COLLATION');
    if (!o.maintenance)
        codes.push('MAINTENANCE_REQUIRED');
    if (!complete(o))
        codes.push('EXPORT_CONFIRMATION');
    return codes;
}
export function recipe(steps, pair, o) {
    if (deploymentGates(o).length)
        return null;
    return groupsFor(steps, pair, o, false);
}
export function basicRecipe(steps, pair, o) {
    return groupsFor(steps, pair, o, true);
}
function groupsFor(steps, pair, o, basic) {
    if (switches.some(k => o[k] !== undefined && typeof o[k] !== 'boolean'))
        return null;
    if (pair.current.diagnostics.some(d => d.severity === 'error') || pair.target.diagnostics.some(d => d.severity === 'error'))
        return null;
    if (o.matchConstraints || o.matchIndexes || o.strictOrder || o.names !== 'exact' ||
        ![2019, 2022].includes(o.version) || !steps.length || o.selected || o.schema !== 'dbo')
        return null;
    const readHeaps = (snapshot, config) => heaps(snapshot, config, basic);
    if (o.renames || o.full || steps.some(s => ['add-schema', 'drop-column', 'drop-table'].includes(s.feature)))
        return reviewed(steps, pair, o, { heaps: readHeaps, quote, safe, literal });
    if (steps.some(s => s.after?.native.columnstore))
        return physicalRecipe(steps, pair, o, { safe, quote, heaps: readHeaps });
    const before = heaps(pair.current, o, basic), after = heaps(pair.target, o, basic);
    if (!before || !after || !after.size || after.size > 16 || steps.length > 64)
        return null;
    const groups = [];
    for (const [name, columns] of after) {
        const old = before.get(name), ops = [];
        if (old) {
            for (const [k] of old)
                if (!columns.has(k))
                    return null;
            for (const [k, n] of columns) {
                const a = old.get(k);
                if (!a) {
                    if (n.identity || (!n.nullable && !o.backfill))
                        return null;
                    ops.push({ kind: 'ADD', k, n });
                }
                else {
                    if (a.identity || n.identity) {
                        if (JSON.stringify(a) !== JSON.stringify(n))
                            return null;
                        continue;
                    }
                    const decimalChange = n.type.name === 'decimal' && (n.type.scale !== a.type.scale || n.type.precision !== a.type.precision);
                    const integerChange = ['int', 'bigint'].includes(a.type.name) && ['int', 'bigint'].includes(n.type.name) && a.type.name !== n.type.name;
                    if ((a.type.name !== n.type.name && !integerChange) || a.collation !== n.collation)
                        return null;
                    const narrower = capacity(a.type) > capacity(n.type);
                    if ((integerChange || narrower || decimalChange || n.type.length === 'max' && a.type.length !== 'max') && !o.convert)
                        return null;
                    if (decimalChange || bytes(a.type) !== bytes(n.type) || a.nullable !== n.nullable)
                        ops.push({ kind: 'ALTER COLUMN', k, n, check: a.nullable && !n.nullable, narrower, integerChange, decimalChange, original: a.type });
                }
            }
        }
        if (ops.length > 8 || !old && [...columns.values()].some(n => n.identity))
            return null;
        groups.push({ name, table: qualified(['dbo', name]), old, columns, ops, before: [], after: [], incoming: [], removal: [], addition: [] });
    }
    // A referencing table can be outside partial scope even though its FK is known.
    if (pair.current.objects.some(x => x.native.kind === 'FK' && x.native.reference &&
        !after.has(x.path[1]) && after.has(x.native.reference[1]) &&
        groups.some(g => g.name === x.native.reference[1] && g.ops.length)))
        return null;
    if (!attach(groups, pair, o, { quote, safe }))
        return null;
    const allowed = ['expand', 'nullability', 'convert', 'add-column', 'add-table', 'add-index', 'add-constraint',
        'change-index', 'change-constraint', 'drop-index', 'drop-constraint'];
    if (steps.some(s => !allowed.includes(s.feature)))
        return null;
    const cost = groups.reduce((sum, g) => sum + (g.columns.size + g.before.length * 4 + g.after.length * 4) *
        (6 + 2 * (g.ops.length + g.removal.length + g.addition.length)), 0);
    if (cost > 6000)
        return null;
    return groups;
}
function definition(k, n, basic = false) {
    const t = n.type;
    const type = (t.name === 'decimal' ? numeric(t) : t.name) + (sized(t) ? '(' + t.length + ')' : '');
    return quote(k) + ' ' + (basic ? type.toUpperCase() : type) + (sized(t) && n.collation ? ' COLLATE ' + n.collation : '') + (n.nullable ? ' NULL' : ' NOT NULL');
}
function columnPredicate([k, n], extras) {
    const t = n.type;
    return `EXISTS (SELECT 1 FROM sys.columns c JOIN sys.types y ON y.user_type_id=c.user_type_id
      WHERE c.object_id=t.object_id AND ${eq('c.name', k)} AND y.name=${literal(t.name)}
      AND y.is_user_defined=0 AND c.system_type_id=c.user_type_id AND c.max_length=${bytes(t)}
      AND c.is_nullable=${+n.nullable} AND ${sized(t) ? eq('c.collation_name', n.collation) : 'c.collation_name IS NULL'}
      AND ${identityPredicate(n)} AND c.is_computed=0
      ${t.name === 'decimal' ? 'AND c.precision=' + t.precision + ' AND c.scale=' + t.scale : ''} AND c.is_rowguidcol=0 AND c.is_sparse=0
      AND c.is_filestream=0 AND c.is_column_set=0 AND c.is_hidden=0 AND c.is_masked=0
      AND c.generated_always_type=0 AND c.encryption_type IS NULL AND c.default_object_id${extras.some(x => x.kind === 'D' && x.column === k) ? '<>' : '='}0
      AND c.rule_object_id=0 AND c.is_replicated=0 AND c.is_merge_published=0${sized(t) ? ' AND c.is_ansi_padded=1' : ''})`;
}
function state(g, columns, o, extras = columns === g.columns ? g.after : g.before) {
    if (!columns)
        return `NOT EXISTS (SELECT 1 FROM sys.objects WHERE schema_id=SCHEMA_ID(N'dbo') AND name=${literal(g.name)})`;
    const p = g.physical, target = columns === g.columns;
    return `EXISTS (SELECT 1 FROM sys.tables t
    JOIN sys.indexes i ON i.object_id=t.object_id AND i.index_id=${p?.clustered && target ? 1 : 0}
    WHERE t.schema_id=SCHEMA_ID(N'dbo') AND ${eq('t.name', g.name)} AND ${placement(p, eq, literal)}
    AND t.is_ms_shipped=0 AND t.is_memory_optimized=0 AND t.temporal_type=0
    AND t.is_filetable=0 AND t.is_external=0 AND t.is_node=0 AND t.is_edge=0
    AND t.is_replicated=0 AND t.is_merge_published=0 AND t.is_tracked_by_cdc=0
    AND t.lock_escalation=0 AND t.is_remote_data_archive_enabled=0${o.version === 2022 ? ' AND t.ledger_type=0' : ''}
    AND ${p ? physicalState(p, target, o, eq) : relationPredicates(g, extras, eq, literal)}
    AND NOT EXISTS (SELECT 1 FROM sys.computed_columns WHERE object_id=t.object_id)
    AND NOT EXISTS (SELECT 1 FROM sys.fulltext_indexes WHERE object_id=t.object_id)
    AND NOT EXISTS (SELECT 1 FROM sys.extended_properties ep WHERE ep.class IN (1,7)
      AND (ep.major_id=t.object_id OR ep.major_id IN (SELECT object_id FROM sys.objects WHERE parent_object_id=t.object_id)))
    AND NOT EXISTS (SELECT 1 FROM sys.database_permissions dp WHERE dp.class=1 AND
      (dp.major_id=t.object_id OR dp.major_id IN (SELECT object_id FROM sys.objects WHERE parent_object_id=t.object_id)))
    AND NOT EXISTS (SELECT 1 FROM sys.sql_expression_dependencies un WHERE un.referenced_id IS NULL
      AND un.referenced_entity_name=t.name AND (un.referenced_schema_name IS NULL OR un.referenced_schema_name=N'dbo'))
    AND NOT EXISTS (SELECT 1 FROM sys.security_predicates WHERE target_object_id=t.object_id)
    AND NOT EXISTS (SELECT 1 FROM sys.change_tracking_tables WHERE object_id=t.object_id)
    ${p ? '' : 'AND NOT EXISTS (SELECT 1 FROM sys.partitions WHERE object_id=t.object_id AND data_compression<>0)'}
    AND (SELECT COUNT(*) FROM sys.columns WHERE object_id=t.object_id)=${columns.size}
    AND ${[...columns].map(entry => columnPredicate(entry, extras)).join('\n    AND ')})`;
}
function header(o) {
    return `-- SchemaDiff | isolated maintenance window required. Use a fresh connection.
-- Expected database ${o.database} | SQL Server ${o.version} | ${o.collation}
-- ${o.rerun ? 'Skip exact target groups' : 'Require old state for every changed group'}. Review backups, external dependencies and transaction log capacity.
IF @@TRANCOUNT <> 0 OR (@@OPTIONS & 2) <> 0 THROW 51000, 'Ambient or implicit transaction', 1;
IF DB_NAME() COLLATE Latin1_General_100_BIN2 <> ${literal(o.database)} OR DB_ID()<=4
  THROW 51001, 'Unexpected database', 1;
IF ISNULL(CONVERT(int,SERVERPROPERTY('ProductMajorVersion')),0)<>${o.version === 2022 ? 16 : 15}
  OR ISNULL(CONVERT(nvarchar(128),DATABASEPROPERTYEX(DB_NAME(),'Collation')),N'')<>${literal(o.collation)}
  THROW 51002, 'Unexpected engine or collation', 1;
IF ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),0)<>1 OR ISNULL(HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','VIEW DEFINITION'),0)<>1
  THROW 51003, 'Insufficient metadata visibility', 1;
IF EXISTS (SELECT 1 FROM sys.triggers WHERE parent_class=0 AND is_disabled=0)
 OR EXISTS (SELECT 1 FROM sys.server_triggers WHERE is_disabled=0)
 THROW 51004, 'DDL trigger requires manual review', 1;`;
}
const dynamic = (sql) => 'EXEC sys.sp_executesql ' + literal(sql) + ';';
function checkData(g, wrap = dynamic) {
    const checks = [];
    for (const x of g.addition) {
        const check = x.check?.(g.table);
        if (check)
            checks.push(wrap(check));
    }
    for (const op of g.ops) {
        const k = quote(op.k);
        function reject(condition, code, reason) {
            checks.push(wrap(`IF EXISTS (SELECT 1 FROM ${g.table} WHERE ${condition}) THROW ${code}, '${reason} in ${g.table}.${k}', 1;`));
        }
        if (op.check)
            reject(k + ' IS NULL', 51006, 'NULL data');
        if (op.decimalChange) {
            const dest = numeric(op.n.type), src = numeric(op.original);
            const converted = 'TRY_CONVERT(' + dest + ', ' + k + ')';
            const back = 'TRY_CONVERT(' + src + ', ' + converted + ')';
            reject(k + ' IS NOT NULL AND ' + converted + ' IS NULL', 51018, 'Decimal overflow');
            reject(k + ' IS NOT NULL AND (' + back + ' IS NULL OR ' + back + ' <> ' + k + ')', 51019, 'Decimal rounding');
        }
        else if (op.narrower) {
            if (op.integerChange)
                reject(k + ' < -2147483648 OR ' + k + ' > 2147483647', 51014, 'Integer overflow');
            else
                reject('DATALENGTH(' + k + ') > ' + bytes(op.n.type), 51015, 'Byte length exceeds target');
        }
    }
    return checks.join('\n');
}
// Acquire an exclusive table lock before data-dependent checks. The caller
// must still isolate schema changes and stop writers for the entire deployment.
function lock(g, o) {
    if (!g.old || g.review)
        return '';
    const stmt = 'DECLARE @marker int; SELECT TOP (1) @marker=1 FROM ' + g.table + ' WITH (TABLOCKX,HOLDLOCK);';
    return 'IF ' + state(g, g.old, o) + ' ' + dynamic(stmt);
}
function pre(g, o) {
    if (g.review) {
        const old = reviewState(g, false, o, { state, literal, eq }), target = reviewState(g, true, o, { state, literal, eq });
        const data = reviewData(g, quote, dynamic);
        return `IF NOT (${old})${o.rerun ? ' AND NOT (' + target + ')' : ''} THROW 51005, 'Unexpected schema or dependency', 1;
${data ? 'IF ' + old + ' ' + data.replace(' WITH (TABLOCKX,HOLDLOCK)', '') : ''}`;
    }
    const target = state(g, g.columns, o), old = state(g, g.old, o);
    const changed = g.physical || !g.old || g.ops.length || g.addition.length || g.removal.length;
    const conflicts = g.addition.filter(x => x.kind !== 'IX' && x.name && !g.removal.some(r => r.name === x.name))
        .map(x => `IF (${old}) AND EXISTS (SELECT 1 FROM sys.objects WHERE schema_id=SCHEMA_ID(N'dbo') AND name=${literal(x.name)}) THROW 51013, 'Constraint name conflict', 1;`);
    const checks = checkData(g);
    return `IF NOT (${old})${o.rerun && changed ? ' AND NOT (' + target + ')' : ''}
  THROW 51005, 'Unexpected schema or dependency in ${g.table}', 1;
${conflicts.join('\n')}
${checks ? 'IF ' + old + ' BEGIN\n' + checks + '\nEND;' : ''}`;
}
function post(g, o) {
    if (g.review)
        return `IF NOT (${reviewState(g, true, o, { state, literal, eq })}) THROW 51007, 'Target mismatch', 1;`;
    return `IF NOT (${state(g, g.columns, o)}) THROW 51007, 'Target mismatch in ${g.table}', 1;`;
}
// Both exports use the same ordered mutations. Only the guarded writer can
// wrap them with intermediate catalog predicates and transaction ownership.
function actions(g, basic, emit, transition, intermediate, extras) {
    if (g.physical)
        emit(g.physical.ddl);
    if (!g.old) {
        emit('CREATE TABLE ' + g.table + ' (' + [...g.columns].map(([k, n]) => definition(k, n, basic)).join(', ') + ') ON [PRIMARY];');
    }
    for (const x of g.removal) {
        transition(x.kind === 'IX' ? 'DROP INDEX ' + quote(x.name) + ' ON ' + g.table + ';' :
            'ALTER TABLE ' + g.table + ' DROP CONSTRAINT ' + quote(x.name) + ';', () => extras.splice(extras.indexOf(x), 1));
    }
    if (g.backfill) {
        const [op] = g.ops, d = g.backfill;
        transition('ALTER TABLE ' + g.table + ' ADD ' + definition(op.k, op.n, basic) + ' CONSTRAINT ' + quote(d.name) +
            ' DEFAULT (' + d.value + ') WITH VALUES;', () => {
            intermediate.set(op.k, op.n);
            extras.push(d);
        });
        emit("IF EXISTS (SELECT 1 FROM " + g.table + " WHERE " + quote(op.k) + "<>" + d.value +
            ") THROW 51022, 'Unexpected backfill value', 1;");
    }
    for (const op of g.backfill ? [] : g.ops) {
        transition('ALTER TABLE ' + g.table + ' ' + op.kind + ' ' + definition(op.k, op.n, basic) + ';', () => intermediate.set(op.k, op.n));
    }
    for (const x of g.backfill ? [] : g.addition)
        transition(x.ddl(g.table), () => extras.push(x));
}
function ordered(groups) {
    return [...groups].sort((a, b) => Number(a.addition.some(x => x.kind === 'FK')) - Number(b.addition.some(x => x.kind === 'FK')));
}
export function basicSQL(groups) {
    const checks = [], ddl = [];
    for (const g of ordered(groups)) {
        if (g.review) {
            checks.push(reviewData(g, quote, sql => sql).replace(' WITH (TABLOCKX,HOLDLOCK)', ''));
            ddl.push(g.review.ddl);
        }
        else {
            checks.push(checkData(g, sql => sql));
            const emit = (sql) => ddl.push(sql);
            actions(g, true, emit, emit, new Map(), []);
        }
    }
    if (!ddl.length)
        return '';
    return ['-- SchemaDiff | Review only. Live dependencies, data and runtime feasibility are unverified.',
        ...checks, ...ddl].filter(Boolean).join('\n');
}
function write(g, o) {
    if (g.review) {
        const old = reviewState(g, false, o, { state, literal, eq });
        return `IF ${old}
BEGIN
${reviewData(g, quote, dynamic)}
IF NOT (${old}) THROW 51008, 'Concurrent drift', 1;
${dynamic(g.review.ddl)}
${post(g, o)}
PRINT N'Applied ${g.table}';
END
ELSE
BEGIN
${o.rerun ? post(g, o) + "\nPRINT N'Skipped " + g.table + "';" : "THROW 51010, 'Expected original state', 1;"}
END;`;
    }
    if (!g.physical && g.old && !g.ops.length && !g.removal.length && !g.addition.length)
        return '';
    const lines = [], intermediate = new Map(g.old), extras = [...g.before];
    function transition(sql, advance) {
        lines.push(`IF NOT (${state(g, intermediate, o, extras)}) THROW 51008, 'Concurrent drift in ${g.table}', 1;`);
        lines.push(dynamic(sql));
        advance();
        lines.push(`IF NOT (${state(g, intermediate, o, extras)}) THROW 51009, 'Step mismatch in ${g.table}', 1;`);
    }
    actions(g, false, sql => lines.push(dynamic(sql)), transition, intermediate, extras);
    return `IF ${state(g, g.old, o)}
BEGIN
${lines.join('\n')}
${post(g, o)}
PRINT N'Applied ${g.table}';
END
ELSE
BEGIN
${o.rerun ? post(g, o) + "\nPRINT N'Skipped " + g.table + "';" : "THROW 51010, 'Expected original state', 1;"}
END;`;
}
export function scripts(groups, o) {
    const locks = groups.map(g => lock(g, o)).join('\n');
    const preflight = groups.map(g => pre(g, o)).join('\n');
    const verify = groups.map(g => post(g, o)).join('\n');
    return { preflight: header(o) + '\n' + preflight, verify: header(o) + '\n' + verify,
        migration: `${header(o)}
SET XACT_ABORT ON;
SET LOCK_TIMEOUT 10000;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET QUOTED_IDENTIFIER ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @result int;
  EXEC @result=sys.sp_getapplock @Resource=N'SchemaDiff', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000;
  IF @result<0 THROW 51011, 'Deployment coordination timeout', 1;
${locks}
${preflight}
${ordered(groups).map(g => write(g, o)).join('\n')}
${verify}
  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;` };
}
