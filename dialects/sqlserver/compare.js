import { canonical, stable, isUnknown } from '../../core/model.js';
import { dependencies } from './dependencies.js';
import { attributes, normalizeOptions, resolveTypes, checkStorage, identity } from './semantics.js';
import { key, fold } from './parser.js';
function diagnostic(code, message, obj, severity = 'error') {
    return { code, message, severity, span: obj?.span, path: obj?.path, remedy: 'Confirm scope and supply complete, explicit definitions.' };
}
export function normalize(snapshot, o) {
    const objects = snapshot.objects.map(obj => ({ ...obj, native: { ...obj.native }, refs: [...obj.refs] }));
    const diagnostics = [...snapshot.diagnostics];
    const byId = new Map(objects.map(x => [key(x.path, o), x]));
    const issue = (code, msg, obj) => {
        if (!diagnostics.some(d => d.code === code && d.span?.offset === obj.span?.offset) && diagnostics.length < 250)
            diagnostics.push(diagnostic(code, msg, obj));
    };
    const identities = new Set(), indexNames = new Set();
    const uniqueKeys = new Map(), clustered = new Set(), pk = new Set(), defaults = new Set(), names = new Set(), columns = new Set();
    for (const obj of objects) {
        const p = obj.path.slice(0, 2), id = key(p, o), n = obj.native;
        normalizeOptions(n);
        resolveTypes(obj, byId, o, issue);
        checkStorage(obj, byId, o, issue);
        if (obj.kind === 'table' && byId.has(key([p[0]], o)))
            obj.refs.push([p[0]]);
        if (obj.kind === 'column') {
            if (n.index != null)
                obj.ordinal = n.index;
            if (!o.strictOrder)
                delete n.index;
            columns.add(id);
            if (o.collation && n.type && ['char', 'varchar', 'nchar', 'nvarchar', 'text', 'ntext'].includes(n.type.base?.name ?? n.type.name))
                n.collation ??= o.collation;
            if (n.identity && isUnknown(n.nullable))
                n.nullable = false;
        }
        if (obj.kind === 'constraint' && n.name) {
            const k = key([p[0], n.name], o);
            if (names.has(k))
                issue('DUPLICATE', 'Duplicate constraint name in schema', obj);
            names.add(k);
        }
        if (obj.kind === 'index' || ['PK', 'UQ'].includes(n.kind ?? '')) {
            if (obj.kind === 'index' || n.name) {
                const index = key([...p, n.name ?? obj.path.at(-1)], o);
                if (indexNames.has(index))
                    issue('DUPLICATE', 'Index and constraint name conflict', obj);
                indexNames.add(index);
            }
            const cols = [...(n.keys || []).map(k => Array.isArray(k) ? k[0] : k), ...n.include || []].map(x => fold(x, o));
            if (new Set(cols).size !== cols.length)
                issue('DUPLICATE', 'Duplicate key or INCLUDE column', obj);
        }
        if (n.kind === 'PK' || n.kind === 'UQ' || (n.unique && !n.filter && !n.disabled)) {
            uniqueKeys.set(key([...p, 'key', ...n.keys.map(([name]) => name)], o), obj.path);
        }
        if (n.clustered) {
            if (clustered.has(id))
                issue('CLUSTERED', 'Multiple or ambiguous clustered definitions', obj);
            clustered.add(id);
        }
        if (n.kind === 'DEFAULT') {
            const k = key([...p, n.column], o);
            if (defaults.has(k))
                issue('DUPLICATE', 'Conflicting defaults', obj);
            defaults.add(k);
        }
        if (n.kind === 'PK') {
            if (pk.has(id))
                issue('DUPLICATE', 'Multiple primary keys', obj);
            pk.add(id);
            for (const [name] of n.keys) {
                const column = byId.get(key([...p, 'column', name], o));
                if (column?.native.nullable === true)
                    issue('NULL_PK', 'Nullable primary key', obj);
                if (column)
                    column.native.nullable = false;
            }
        }
        if (n.storage?.partition?.length) {
            obj.refs.push(['@scheme', n.storage.space]);
            if (obj.kind !== 'table')
                for (const name of n.storage.partition)
                    obj.refs.push([...p, 'column', name]);
        }
        for (const e of [n.expression, n.computed, n.filter]) {
            for (const [kind, name] of e || []) {
                const path = [...p, 'column', name];
                if (kind === 'id' && byId.has(key(path, o)))
                    obj.refs.push(path);
            }
        }
        obj.refs = [...new Map(obj.refs.map(path => [key(path, o), path])).values()];
    }
    for (const obj of objects) {
        obj.identity = identity(obj, o);
        const match = JSON.stringify(obj.identity);
        if (identities.has(match))
            issue('AMBIGUOUS', 'Ambiguous definition under name policy', obj);
        identities.add(match);
        if (obj.native.kind === 'FK') {
            const n = obj.native;
            const path = uniqueKeys.get(key([...n.reference, 'key', ...n.remote], o));
            if (path) {
                if (!obj.refs.some(r => key(r, o) === key(path, o)))
                    obj.refs.push(path);
            }
            else
                issue('REFERENCE_KEY', 'Missing or ambiguous referenced unique key', obj);
        }
        if (obj.kind === 'table' && !columns.has(key(obj.path, o)))
            issue('COLUMNS', 'Missing table columns', obj);
        if (obj.kind === 'column' && isUnknown(obj.native.nullable))
            issue('NULLABILITY', 'Implicit nullability cannot be established', obj);
        // Two implicit defaults can be compared symbolically for plain DDL. Literal
        // expression semantics still need a concrete database collation.
        if (!o.collation && [obj.native.expression, obj.native.filter, obj.native.computed].some(e => e?.some(([kind]) => kind === 'string')))
            issue('COLLATION', 'Specify the expected database collation for string expressions', obj);
        if (o.names === 'ascii-ci' && obj.path.some(x => /[^\x00-\x7f]/.test(x)))
            issue('IDENTIFIER', 'Non-ASCII names require exact matching', obj);
        for (const path of obj.refs)
            if (!byId.has(key(path, o)))
                issue('REFERENCE', 'Missing reference ' + path.join('.'), obj);
    }
    objects.sort((a, b) => stable(key(a.path, o), key(b.path, o)));
    const context = { ...snapshot.context, edges: dependencies({ ...snapshot, objects }, o).edges };
    return { ...snapshot, diagnostics, context, objects };
}
export function scope(pair, o) {
    const tables = new Set(pair.target.objects.filter(x => x.kind === 'table').map(x => key(x.path, o)));
    const schemas = new Set((o.schemas || []).map(s => fold(s, o)));
    const targetIds = new Set(pair.target.objects.map(x => key(x.path, o)));
    return (obj) => {
        if (['partitionScheme', 'partitionFunction', 'alias', 'schema'].includes(obj.kind))
            return targetIds.has(key(obj.path, o)) || (o.full && obj.kind === 'schema' && schemas.has(fold(obj.path[0], o)));
        return o.full ? schemas.has(fold(obj.path[0], o)) : tables.has(key(obj.path.slice(0, 2), o));
    };
}
export function validate({ current, target }, o) {
    const out = [];
    const dbs = [current.context.database, target.context.database].filter(Boolean);
    if (new Set([...dbs, o.database].filter(Boolean)).size > 1 && !o.mapDatabases)
        out.push(diagnostic('DATABASE', 'Explicitly confirm that exports map to the same logical database'));
    if (![2019, 2022].includes(o.version))
        out.push(diagnostic('VERSION', 'Unsupported SQL Server version'));
    if (!['exact', 'ascii-ci'].includes(o.names) || !o.schema?.trim())
        out.push(diagnostic('POLICY', 'Specify default schema and identifier policy'));
    if (o.full && (!o.schemas?.length || !o.completeColumns || !o.completeConstraints || !o.completeIndexes))
        out.push(diagnostic('SCOPE', 'Full comparison requires schemas and all completeness declarations'));
    if (o.full && target.objects.some(x => x.kind === 'table' && !o.schemas?.some(s => fold(s, o) === fold(x.path[0], o))))
        out.push(diagnostic('SCOPE', 'Target includes an unselected schema'));
    if (!target.objects.length && !o.full)
        out.push(diagnostic('EMPTY', 'No target objects'));
    return out;
}
export function compare(a, b, o) {
    const changes = [];
    function record(x) {
        return !!x && typeof x === 'object' && !Array.isArray(x);
    }
    function visit(x, y, path) {
        if (canonical(x) === canonical(y))
            return;
        if (record(x) && record(y)) {
            for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort())
                visit(x[k], y[k], path ? path + '.' + k : k);
        }
        else
            changes.push({ property: path, old: x ?? null, new: y ?? null });
    }
    visit(attributes(a.native, o), attributes(b.native, o), '');
    if (a.kind === 'index' && o.matchIndexes && fold(a.path[3], o) !== fold(b.path[3], o))
        changes.push({ property: 'name', old: a.path[3], new: b.path[3] });
    const numericDefault = (x) => x.native.kind === 'DEFAULT' && x.native.expression?.length === 1 &&
        x.native.expression[0][0] === 'number' && /^\d+$/.test(x.native.expression[0][1]);
    const uncertain = !!(a.native.opaque || b.native.opaque) || changes.some(d => ['computed', 'expression', 'filter'].includes(d.property) && !(numericDefault(a) && numericDefault(b))) ||
        [a, b].some(x => isUnknown(x.native.nullable) || isUnknown(x.native.collation));
    return { status: uncertain ? 'unknown' : changes.length ? 'modified' : 'unchanged', changes };
}
