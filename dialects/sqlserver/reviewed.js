import { canonical } from '../../core/model.js';
import { reviewMappings } from './review.js';
// Each reviewed change must be the entire plan. No positional or similarity
// matching. Absence is meaningful only after confirming the export and database.
export function reviewed(steps, pair, o, { heaps, quote: q, safe, literal }) {
    const one = (name, a, b, review) => {
        if (!safe(name))
            return null;
        return [{ name, table: '[dbo].' + q(name), old: a, columns: b, before: [], after: [], incoming: [], ops: [], removal: [], addition: [], review }];
    };
    if (steps.length === 1 && steps[0].feature === 'add-schema') {
        const name = steps[0].after.path[0];
        if (pair.current.objects.length || pair.target.objects.length !== 1 || ['dbo', 'sys', 'guest', 'INFORMATION_SCHEMA'].includes(name))
            return null;
        return one(name, null, null, { kind: 'schema', ddl: 'CREATE SCHEMA ' + q(name) + ' AUTHORIZATION [dbo];' });
    }
    if (!o.referencesReviewed || pair.current.objects.some(x => !['table', 'column'].includes(x.kind)) ||
        pair.target.objects.some(x => !['table', 'column'].includes(x.kind)))
        return null;
    const before = heaps(pair.current, o), after = heaps(pair.target, o);
    if (!before || !after || before.size !== 1 || after.size > 1)
        return null;
    const [[name, old]] = before;
    if (!after.size) {
        if (pair.target.diagnostics.length || !o.full || !o.dropTable || !o.dropColumn || o.schemas?.length !== 1 || o.schemas[0] !== 'dbo' || o.renames)
            return null;
        return one(name, old, null, { kind: 'drop-table', ddl: 'DROP TABLE [dbo].' + q(name) + ';' });
    }
    const [[dest, columns]] = after;
    if (o.full)
        return null;
    const same = (m, n) => canonical(Object.fromEntries(m)) === canonical(Object.fromEntries(n));
    if (o.renames) {
        const { mappings, diagnostics } = reviewMappings(pair, o);
        if (!o.allowRename || diagnostics.length || mappings.length !== 1)
            return null;
        const [{ source, destination }] = mappings;
        const table = source.length === 2;
        if (!table && name !== dest)
            return null;
        const renamed = new Map(old);
        if (!table) {
            renamed.set(destination[3], old.get(source[3]));
            renamed.delete(source[3]);
        }
        if (!same(renamed, columns))
            return null;
        const path = '[dbo].' + q(name) + (table ? '' : '.' + q(source[3]));
        const ddl = 'EXEC sys.sp_rename @objname=' + literal(path) + ', @newname=' + literal(destination.at(-1)) +
            ', @objtype=' + literal(table ? 'OBJECT' : 'COLUMN') + ';';
        return one(name, old, columns, { kind: table ? 'rename-table' : 'rename-column', dest, ddl });
    }
    if (o.dropColumn && name === dest && steps.length === 1 && steps[0].feature === 'drop-column') {
        const k = steps[0].before.path[3], subset = new Map(old);
        subset.delete(k);
        if (!same(subset, columns))
            return null;
        return one(name, old, columns, { kind: 'drop-column', k, ddl: 'ALTER TABLE [dbo].' + q(name) + ' DROP COLUMN ' + q(k) + ';' });
    }
    return null;
}
export function reviewState(g, target, o, { state, literal, eq }) {
    if (g.review.kind === 'schema') {
        const test = eq('s.name', g.name);
        if (!target)
            return 'NOT EXISTS(SELECT 1 FROM sys.schemas s WHERE ' + test + ')';
        return "EXISTS(SELECT 1 FROM sys.schemas s WHERE " + test + " AND s.principal_id=USER_ID(N'dbo') AND NOT EXISTS(SELECT 1 FROM sys.objects so WHERE so.schema_id=s.schema_id) AND NOT EXISTS(SELECT 1 FROM sys.types st WHERE st.schema_id=s.schema_id AND st.is_user_defined=1))";
    }
    const current = g;
    if (g.review.kind === 'rename-table') {
        const dest = { ...current, name: g.review.dest };
        return '(' + state(target ? dest : current, target ? g.columns : g.old, o) + ' AND ' + state(target ? current : dest, null, o) + ')';
    }
    const match = state(current, target ? g.columns : g.old, o);
    if (g.review.kind === 'drop-table') {
        const rest = "NOT EXISTS(SELECT 1 FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND is_ms_shipped=0 AND name<>" + literal(g.name) + ")";
        return '(' + match + ' AND ' + rest + ')';
    }
    return match;
}
export function reviewData(g, q, dynamic) {
    if (g.review.kind !== 'drop-column' && g.review.kind !== 'drop-table')
        return '';
    const condition = g.review.kind === 'drop-column' ? ' WHERE ' + q(g.review.k) + ' IS NOT NULL' : '';
    return dynamic(`IF EXISTS (SELECT 1 FROM ${g.table} WITH (TABLOCKX,HOLDLOCK)${condition}) THROW 51021, 'Removal would destroy data', 1;`);
}
