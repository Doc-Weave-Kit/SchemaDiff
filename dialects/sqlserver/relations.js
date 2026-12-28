import { canonical } from '../../core/model.js';
import { secondary, predicates } from './secondary.js';
const integer = /^(0|[1-9][0-9]{0,8})$/;
const isInt = (cols, k) => ['int', 'bigint'].includes(cols.get(k)?.type.name ?? '');
const isIndex = (x) => ['IX', 'PK', 'UQ'].includes(x.kind);
const nameOf = (x, q) => x.name ? 'CONSTRAINT ' + q(x.name) + ' ' : '';
function scalar(tokens, cols, q) {
    if (tokens?.length !== 3)
        return null;
    const [[k, col], [sym, op], [type, value]] = tokens;
    if (k !== 'id' || !isInt(cols, col) || sym !== 'symbol' || !['<', '>', '>=', '<=', '=', '<>'].includes(op) ||
        type !== 'number' || !integer.test(value))
        return null;
    const sql = q(col) + op + '(' + value + ')';
    return { col, sql, expected: '(' + sql + ')' };
}
function object(x, cols, scope, { quote: q, safe }) {
    const n = x.native, name = x.kind === 'index' ? x.path[3] : n.name;
    if ((name !== null && !safe(name)) || n.disabled || n.replication || n.trusted === false)
        return null;
    const base = { id: JSON.stringify(x.path), name, shape: canonical(n), refs: x.refs };
    if (n.kind === 'CHECK') {
        const parsed = scalar(n.expression, cols, q);
        if (!parsed || !name)
            return null;
        return { ...base, kind: 'CK', name, ...parsed,
            ddl: t => 'ALTER TABLE ' + t + ' WITH CHECK ADD ' + nameOf(base, q) + 'CHECK (' + parsed.sql + ');',
            check: t => "IF EXISTS (SELECT 1 FROM " + t + " WHERE NOT (" + parsed.sql + ")) THROW 51016, 'CHECK violation in " + t + "', 1;" };
    }
    if (n.kind === 'FK') {
        if (!n.reference || !n.columns || !n.remote)
            return null;
        const parent = scope.get(n.reference[1]), local = n.columns, remote = n.remote;
        if (!parent || !name || n.reference[0] !== 'dbo' || n.delete !== 'NO ACTION' || n.update !== 'NO ACTION' ||
            !local.length || local.length > 8 || new Set(local).size !== local.length || new Set(remote).size !== remote.length ||
            local.some((k, i) => !isInt(cols, k) || cols.get(k).type.name !== parent.columns.get(remote[i])?.type.name))
            return null;
        const join = local.map((k, i) => 'c.' + q(k) + '=p.' + q(remote[i])).join(' AND ');
        const valid = local.map(k => 'c.' + q(k) + ' IS NOT NULL').join(' AND ');
        return { ...base, kind: 'FK', name, local, remote, parent: parent.table,
            ddl: t => 'ALTER TABLE ' + t + ' WITH CHECK ADD ' + nameOf(base, q) + 'FOREIGN KEY (' + local.map(q).join(', ') + ') REFERENCES ' + parent.table + ' (' + remote.map(q).join(', ') + ');',
            check: t => "IF EXISTS (SELECT 1 FROM " + t + " c WHERE " + valid + " AND NOT EXISTS (SELECT 1 FROM " + parent.table + " p WHERE " + join + ")) THROW 51017, 'Orphan data in " + t + "', 1;" };
    }
    if (n.kind === 'DEFAULT' && !name) {
        if (!n.expression || !n.column)
            return null;
        const column = n.column, value = n.expression[0]?.[1];
        if (n.expression.length !== 1 || n.expression[0][0] !== 'number' || !integer.test(value) || !isInt(cols, n.column))
            return null;
        return { ...base, kind: 'D', name: null, column, value,
            ddl: t => 'ALTER TABLE ' + t + ' ADD DEFAULT (' + value + ') FOR ' + q(column) + ';' };
    }
    const simple = secondary(x, cols, safe, q);
    if (!simple)
        return null;
    return { ...base, ...simple };
}
function groupObjects(snapshot, group, scope, util, columns) {
    const out = [];
    for (const x of snapshot.objects) {
        if (!['constraint', 'index'].includes(x.kind) || x.path[1] !== group.name)
            continue;
        const extra = object(x, columns, scope, util);
        if (!extra || out.length >= 8)
            return null;
        out.push(extra);
    }
    return out;
}
// Plan only transitions whose intermediate states can be verified in full.
// Incoming FKs are admitted by exact parent, owner and name, and the child's
// predicate verifies mapping, referenced key and enforcement status.
export function attach(groups, pair, o, util) {
    const scope = new Map(groups.map(g => [g.name, g]));
    for (const g of groups) {
        const before = groupObjects(pair.current, g, scope, util, g.old || new Map());
        const after = groupObjects(pair.target, g, scope, util, g.columns);
        g.incoming = [];
        if (!before || !after)
            return false;
        g.before = before;
        g.after = after;
        if (g.ops.some(op => op.kind === 'ADD' && !op.n.nullable)) {
            const [d] = g.after;
            if (!o.backfill || groups.length !== 1 || g.ops.length !== 1 || g.before.length || g.after.length !== 1 ||
                d.kind !== 'D' || !d.name || d.column !== g.ops[0].k)
                return false;
            g.backfill = { ...d, name: d.name };
        }
        else if (g.ops.length && g.after.some(x => !g.before.some(y => x.id === y.id)))
            return false;
        if (!g.old && g.after.length)
            return false;
    }
    for (const g of groups) {
        for (const fk of g.after.filter(x => x.kind === 'FK')) {
            const parent = groups.find(p => p.table === fk.parent);
            if (!parent)
                return false;
            const key = parent.after.filter(isIndex).filter(k => k.unique && !k.filter && canonical(k.keys.map(x => x[0])) === canonical(fk.remote));
            if (key.length !== 1 || !parent.before.some(k => k.id === key[0].id && k.shape === key[0].shape) ||
                parent.ops.length || g.ops.length)
                return false;
            fk.key = key[0].name;
            parent.incoming.push({ name: fk.name, source: g.table });
        }
        const removal = [], addition = [];
        for (const old of g.before) {
            const target = g.after.find(x => x.id === old.id);
            const touches = g.ops.some(op => old.refs.some(p => p[2] === 'column' && p[3] === op.k));
            if (old.kind === 'FK') {
                if (!target || old.shape !== target.shape || touches)
                    return false;
                continue;
            }
            if (!target) {
                if (old.kind === 'IX' ? !o.dropIndex : !o.dropConstraint)
                    return false;
            }
            else if (old.shape === target.shape && !touches)
                continue;
            else if (!o.dependencies)
                return false;
            if (!old.name || !['IX', 'D', 'CK'].includes(old.kind))
                return false;
            removal.push(old);
        }
        for (const next of g.after) {
            if (!g.before.some(x => x.id === next.id) || removal.some(x => x.id === next.id))
                addition.push(next);
        }
        if (addition.some(x => x.kind === 'FK') && addition.some(x => x.kind !== 'FK'))
            return false;
        g.removal = removal;
        g.addition = addition;
    }
    for (const g of groups) {
        for (const x of g.before.filter(x => x.kind === 'FK')) {
            const next = g.after.find(y => y.id === x.id);
            if (next?.kind !== 'FK')
                return false;
            x.key = next.key;
        }
        if (g.incoming.length && (g.removal.length || g.addition.some(x => x.kind !== 'FK')))
            return false;
    }
    return true;
}
export function relationPredicates(g, extras, eq, literal) {
    const indexes = extras.filter(isIndex);
    const checks = [
        '(SELECT COUNT(*) FROM sys.indexes WHERE object_id=t.object_id AND index_id<>0)=' + indexes.length,
        '(SELECT COUNT(*) FROM sys.objects WHERE parent_object_id=t.object_id)=' + extras.filter(x => x.kind !== 'IX').length,
        '(SELECT COUNT(*) FROM sys.stats WHERE object_id=t.object_id AND auto_created=0)=' + indexes.length
    ];
    for (const x of extras) {
        if (x.kind === 'CK') {
            checks.push(`EXISTS (SELECT 1 FROM sys.check_constraints ck WHERE ck.parent_object_id=t.object_id
        AND ${eq('ck.name', x.name)} AND ck.is_system_named=0 AND ck.is_disabled=0 AND ck.is_not_trusted=0
        AND ck.is_not_for_replication=0 AND ${eq('ck.definition', x.expected)})`);
        }
        else if (x.kind === 'FK') {
            const mapping = x.local.map((name, i) => `EXISTS (SELECT 1 FROM sys.foreign_key_columns m
        JOIN sys.columns lc ON lc.object_id=m.parent_object_id AND lc.column_id=m.parent_column_id
        JOIN sys.columns rc ON rc.object_id=m.referenced_object_id AND rc.column_id=m.referenced_column_id
        WHERE m.constraint_object_id=fk.object_id AND m.constraint_column_id=${i + 1}
          AND ${eq('lc.name', name)} AND ${eq('rc.name', x.remote[i])})`);
            checks.push(`EXISTS (SELECT 1 FROM sys.foreign_keys fk JOIN sys.indexes ki
        ON ki.object_id=fk.referenced_object_id AND ki.index_id=fk.key_index_id
        WHERE fk.parent_object_id=t.object_id AND fk.referenced_object_id=OBJECT_ID(${literal(x.parent)},N'U')
        AND ${eq('fk.name', x.name)} AND ${eq('ki.name', x.key)} AND fk.is_system_named=0
        AND fk.is_not_trusted=0 AND fk.is_disabled=0 AND fk.is_not_for_replication=0
        AND fk.delete_referential_action=0 AND fk.update_referential_action=0
        AND (SELECT COUNT(*) FROM sys.foreign_key_columns WHERE constraint_object_id=fk.object_id)=${x.local.length}
        AND ${mapping.join('\n        AND ')})`);
        }
        else
            checks.push(predicates(x, eq, literal));
    }
    const incoming = g.incoming.map(x => '(' + eq('fi.name', x.name) + ' AND fi.parent_object_id=OBJECT_ID(' + literal(x.source) + ",N'U'))");
    checks.push('NOT EXISTS (SELECT 1 FROM sys.foreign_keys fi WHERE fi.referenced_object_id=t.object_id' +
        (incoming.length ? ' AND NOT (' + incoming.join(' OR ') + ')' : '') + ')');
    // Exempt only modeled checks and filters on this same table, never external dependencies.
    const own = extras.filter(x => x.kind === 'CK').map(x => literal(x.name));
    checks.push('NOT EXISTS (SELECT 1 FROM sys.sql_expression_dependencies dep WHERE dep.referenced_id=t.object_id' +
        (indexes.some(x => x.filter) ? ' AND NOT (dep.referencing_class=7 AND dep.referencing_id=t.object_id)' : '') +
        (own.length ? ' AND NOT EXISTS (SELECT 1 FROM sys.check_constraints cc WHERE cc.object_id=dep.referencing_id AND cc.parent_object_id=t.object_id AND cc.name IN (' + own.join(',') + '))' : '') + ')');
    return checks.join('\n    AND ');
}
