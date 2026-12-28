import { special, preserveSpecial, specialReferences } from './special.js';
import { lex, statements, fail } from './lexer.js';
import { Cursor, type, storage, options, expression, nullability } from './grammar.js';
import { canonical, UNKNOWN } from '../../core/model.js';
export const fold = (s, o) => o.names === 'ascii-ci' ? s.replace(/[a-z]/g, x => x.toUpperCase()) : s;
export const key = (path, o) => JSON.stringify(path.map((s, i) => i === 3 && ['anonymous', 'constraint-shape', 'index-shape'].includes(path[2]) ? s : fold(s, o)));
const col = (p, n) => [...p, 'column', n];
function replication(c) {
    if (c.kw !== 'NOT' || c.t[c.i + 1]?.kw !== 'FOR')
        return false;
    c.need('NOT');
    c.need('FOR');
    c.need('REPLICATION');
    return true;
}
function tail(c, n) {
    if (c.eat('WITH'))
        n.options = options(c);
    if (c.eat('ON'))
        n.storage = storage(c);
}
function constraint(c, p, add, inline, trust = true) {
    const name = c.eat('CONSTRAINT') ? c.name() : null;
    const n = { name }, refs = [];
    if (c.eat('PRIMARY') || c.eat('UNIQUE')) {
        const pk = c.t[c.i - 1].kw === 'PRIMARY';
        if (pk)
            c.need('KEY');
        n.kind = pk ? 'PK' : 'UQ';
        n.clustered = c.eat('CLUSTERED') ? true : c.eat('NONCLUSTERED') ? false : pk;
        n.keys = inline ? [[inline, 'ASC']] : c.names(true);
        refs.push(...n.keys.map(([k]) => col(p, k)));
        tail(c, n);
    }
    else if (c.eat('DEFAULT')) {
        n.kind = 'DEFAULT';
        const start = c.i;
        if (c.kw === '(')
            c.group();
        else {
            c.eat('-');
            c.take();
            if (c.kw === '(')
                c.group();
        }
        n.expression = expression(c.t.slice(start, c.i));
        if (!inline)
            c.need('FOR');
        n.column = inline || c.name();
        refs.push(col(p, n.column));
    }
    else if (c.eat('CHECK')) {
        n.kind = 'CHECK';
        n.trusted = trust;
        n.disabled = false;
        n.replication = replication(c);
        n.expression = expression(c.group());
        if (inline)
            refs.push(col(p, inline));
    }
    else {
        n.kind = 'FK';
        n.trusted = trust;
        n.disabled = false;
        if (!inline || c.kw === 'FOREIGN') {
            c.need('FOREIGN');
            c.need('KEY');
        }
        n.columns = inline ? [inline] : c.names();
        c.need('REFERENCES');
        n.reference = c.qualified();
        n.remote = c.names();
        if (n.remote.length !== n.columns.length)
            c.error('Foreign key cardinality mismatch');
        refs.push(...n.columns.map(x => col(p, x)), n.reference, ...n.remote.map(x => col(n.reference, x)));
        n.delete = n.update = 'NO ACTION';
        const actions = new Set();
        while (c.eat('ON')) {
            const verb = c.take().kw;
            if (verb !== 'DELETE' && verb !== 'UPDATE')
                c.error('Invalid FK action');
            if (actions.has(verb))
                c.error('Duplicate FK action');
            actions.add(verb);
            const action = c.take().kw;
            let value = action;
            if (action === 'NO') {
                c.need('ACTION');
                value = 'NO ACTION';
            }
            else if (action === 'SET')
                value = c.eat('NULL') ? 'SET NULL' : (c.need('DEFAULT'), 'SET DEFAULT');
            else if (action !== 'CASCADE')
                c.error('Unknown FK action');
            n[verb === 'DELETE' ? 'delete' : 'update'] = value;
        }
        n.replication = replication(c);
    }
    const id = name ?? canonical(n);
    add('constraint', [...p, name ? 'constraint' : 'anonymous', id], n, [p, ...refs]);
}
function column(c, p, add, index, alter = false) {
    const name = c.name(), path = col(p, name);
    if (c.eat('AS')) {
        const computed = c.expression(['PERSISTED']), persisted = c.eat('PERSISTED');
        add('column', path, { computed, persisted, index, nullable: nullability(c) }, [p]);
        return;
    }
    const n = { type: type(c), nullable: UNKNOWN, index };
    const seen = new Set();
    while (!c.done) {
        const k = c.kw;
        if (['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'CHECK', 'DEFAULT', 'REFERENCES', 'FOREIGN'].includes(k ?? '')) {
            if (alter)
                c.error('Constraint on ALTER COLUMN');
            constraint(c, p, add, name);
            continue;
        }
        if (seen.has(k))
            c.error('Duplicate column property');
        seen.add(k);
        if (c.eat('COLLATE'))
            n.collation = c.name();
        else if (k === 'NULL' || k === 'NOT') {
            if (n.nullable !== UNKNOWN)
                c.error('Duplicate nullability');
            n.nullable = nullability(c);
        }
        else if (c.eat('IDENTITY')) {
            const values = c.kw === '(' ? c.list().map(v => { const x = v.number(); v.end(); return x; }) : ['1', '1'];
            if (values.length !== 2)
                c.error('Invalid identity');
            n.identity = { seed: values[0], increment: values[1], replication: replication(c) };
        }
        else if (c.eat('COLUMN_SET')) {
            c.need('FOR');
            c.need('ALL_SPARSE_COLUMNS');
            if (n.type.name !== 'xml')
                c.error('Column set requires XML');
            n.columnSet = true;
        }
        else if (k === 'SPARSE' || k === 'ROWGUIDCOL' || k === 'FILESTREAM') {
            c.take();
            n[k] = true;
        }
        else if (c.eat('MASKED')) {
            c.need('WITH');
            n.mask = expression(c.group());
        }
        else if (c.eat('ENCRYPTED')) {
            c.need('WITH');
            n.encryption = expression(c.group());
        }
        else if (c.eat('GENERATED')) {
            c.need('ALWAYS');
            c.need('AS');
            if (!c.eat('ROW')) {
                if (c.options.version !== 2022 || !['TRANSACTION_ID', 'SEQUENCE_NUMBER'].includes(c.kw ?? ''))
                    c.error('Unknown generated column or version', 'VERSION');
                n.generatedKind = c.take().kw;
            }
            if (!['START', 'END'].includes(c.kw ?? ''))
                c.error('Expected period marker');
            n.generated = c.take().kw;
            n.hidden = c.eat('HIDDEN');
        }
        else
            c.error('Unsupported column property ' + c.here.raw.slice(0, 50), 'COLUMN_PROPERTY');
    }
    if (n.nullable === UNKNOWN && !alter && !n.identity && n.type.name !== 'alias' && c.options.nullDefault !== undefined)
        n.nullable = c.options.nullDefault;
    add('column', path, n, [p]);
}
function createIndex(c, add) {
    const unique = c.eat('UNIQUE'), clustered = c.eat('CLUSTERED');
    if (!clustered)
        c.eat('NONCLUSTERED');
    const columnstore = c.eat('COLUMNSTORE');
    if (columnstore && unique)
        c.error('Unique columnstore is not valid');
    if (['XML', 'SPATIAL', 'FULLTEXT', 'PRIMARY'].includes(c.kw ?? ''))
        c.error('Special index needs manual review', 'SPECIAL_INDEX');
    c.need('INDEX');
    const name = c.name();
    c.need('ON');
    const p = c.qualified(), n = { unique, clustered, columnstore, disabled: false };
    if (!columnstore || !clustered)
        n.keys = c.names(!columnstore);
    if (c.eat('ORDER')) {
        if (!columnstore || !clustered || c.options.version !== 2022)
            c.error('Ordered CCI requires 2022', 'VERSION');
        n.order = c.names();
    }
    if (c.eat('INCLUDE'))
        n.include = c.names().sort();
    if (c.eat('WHERE'))
        n.filter = c.expression(['WITH', 'ON']);
    tail(c, n);
    const columns = [...(n.keys || []).map(x => Array.isArray(x) ? x[0] : x), ...n.include || [], ...n.order || []];
    add('index', [...p, 'index', name], n, [p, ...columns.map(x => col(p, x))]);
}
function partition(c, add) {
    const kind = c.take().kw, name = c.name();
    if (kind === 'FUNCTION') {
        const params = c.list();
        if (params.length !== 1)
            c.error('Expected one partition parameter');
        const parameter = type(params[0]);
        params[0].end();
        c.need('AS');
        c.need('RANGE');
        const right = c.eat('RIGHT');
        if (!right)
            c.eat('LEFT');
        c.need('FOR');
        c.need('VALUES');
        const boundaries = c.list().map(v => v.expression());
        add('partitionFunction', ['@function', name], { parameter, right, boundaries });
    }
    else if (kind === 'SCHEME') {
        c.need('AS');
        c.need('PARTITION');
        const fn = c.name(), all = c.eat('ALL');
        c.need('TO');
        add('partitionScheme', ['@scheme', name], { fn, all, destinations: c.names() }, [['@function', fn]]);
    }
    else
        c.error('Unknown partition clause');
}
export function parse(text, side, o) {
    const map = new Map(), diagnostics = [], context = { database: null, settings: {}, unsupported: [] };
    const counts = new Map(), aliases = new Set();
    let nullDefault;
    let tokens = [];
    function report(error, part = []) {
        const e = error;
        const span = e.token?.span || part[0]?.span;
        diagnostics.push({ severity: 'error', code: e.code || 'PARSE', message: e.message, span,
            statement: part.slice(0, 2).map(t => t.raw.slice(0, 40)).join(' '), excerpt: text.slice(span?.offset || 0, (span?.offset || 0) + 100),
            remedy: 'Review this definition and provide an explicit supported export.' });
    }
    try {
        if (text.includes('$(') || text.includes('\0'))
            fail({ span: { side, offset: 0, line: 1, column: 1, end: 0 } }, 'SQLCMD variables or NUL are blocked', 'DIRECTIVE');
        tokens = statements(lex(text, side));
    }
    catch (e) {
        report(e);
    }
    for (const part of tokens) {
        if (part[0]?.kw === 'CREATE' && part[1]?.kw === 'TYPE') {
            try {
                aliases.add(key(new Cursor(part.slice(2), o).qualified(), o));
            }
            catch { /* full parse reports location */ }
        }
    }
    for (const part of tokens) {
        if (diagnostics.length >= 200) {
            report({ message: 'Diagnostic limit reached', code: 'LIMIT' }, part);
            break;
        }
        const c = new Cursor(part, { ...o, aliases: p => aliases.has(key(p, o)), nullDefault }), span = { ...part[0].span, end: part.at(-1).span.end };
        const raw = text.slice(span.offset, span.end);
        function lookup(path) {
            const obj = map.get(key(path, o));
            if (!obj)
                c.error('Unresolved object ' + path.join('.'), 'REFERENCE');
            return obj;
        }
        function add(kind, path, native, refs = []) {
            const id = key(path, o);
            if (map.has(id))
                c.error('Duplicate or ambiguous ' + kind, 'DUPLICATE');
            if (map.size >= 30000)
                c.error('Object limit', 'LIMIT');
            map.set(id, { kind, path, native, span, refs, raw: raw.slice(0, 300) });
        }
        function definition(v, p) {
            if (['CONSTRAINT', 'PRIMARY', 'FOREIGN', 'CHECK', 'UNIQUE'].includes(v.kw ?? ''))
                constraint(v, p, add);
            else {
                const id = key(p, o), i = counts.get(id) || 0;
                column(v, p, add, i);
                counts.set(id, i + 1);
            }
            v.end();
        }
        try {
            const feature = special(part);
            if (feature && feature !== 'COLUMN_SET' && !(feature === 'PARTITION_MOVEMENT' && part[2]?.kw === 'SCHEME' && part[4]?.kw === 'NEXT')) {
                const opaque = { ...preserveSpecial(part, feature, span), ...specialReferences(part, feature, o) };
                context.unsupported.push(opaque);
                if (opaque.owner && ['EXTERNAL_TABLE', 'TEMPORAL', 'LEDGER', 'GRAPH', 'FILETABLE', 'MEMORY_OPTIMIZED'].includes(feature) && part[0].kw === 'CREATE') {
                    add('table', opaque.owner, { opaque: feature, definition: opaque.tokens });
                }
                if (feature === 'SPECIAL_INDEX' && opaque.owner) {
                    const pos = part.findIndex(t => t.kw === 'INDEX');
                    const name = part[pos + 1]?.kw === 'ON' ? '@fulltext' : part[pos + 1]?.value;
                    if (pos > 0 && name)
                        add('index', [...opaque.owner, 'index', name], { opaque: feature, definition: opaque.tokens }, [opaque.owner]);
                }
                c.error('Manual review required for ' + feature, feature);
            }
            if (c.eat('USE')) {
                const db = c.name();
                if (context.database && db !== context.database)
                    c.error('Multiple databases', 'DATABASE');
                context.database = db;
            }
            else if (c.eat('SET')) {
                const setting = c.take().kw;
                if (['ANSI_NULL_DFLT_ON', 'ANSI_NULL_DFLT_OFF'].includes(setting ?? '')) {
                    const on = c.take().kw;
                    if (!['ON', 'OFF'].includes(on ?? ''))
                        c.error('Invalid null default setting');
                    if (on === 'ON')
                        nullDefault = setting === 'ANSI_NULL_DFLT_ON';
                    else if (nullDefault === (setting === 'ANSI_NULL_DFLT_ON'))
                        nullDefault = undefined;
                    context.settings[setting] = on;
                    c.end();
                    continue;
                }
                if (!['ANSI_NULLS', 'QUOTED_IDENTIFIER', 'ANSI_PADDING', 'ANSI_WARNINGS', 'ARITHABORT', 'CONCAT_NULL_YIELDS_NULL', 'NUMERIC_ROUNDABORT'].includes(setting ?? ''))
                    c.error('Unsupported SET context', 'SETTING');
                const value = c.take().kw;
                context.settings[setting] = value;
                if (value !== (setting === 'NUMERIC_ROUNDABORT' ? 'OFF' : 'ON'))
                    c.error('Ambiguous SET option ' + setting, 'SETTING');
            }
            else if (['SELECT', 'INSERT', 'DELETE', 'UPDATE', 'MERGE', 'PRINT'].includes(c.kw ?? '')) {
                const forbidden = ['EXEC', 'EXECUTE', 'TRUNCATE', 'DBCC', 'ENABLE', 'DISABLE', 'GRANT', 'REVOKE', 'DENY', 'RENAME', 'SWITCH', 'BACKUP', 'RESTORE', 'RECONFIGURE', 'SP_RENAME', 'SP_ADDEXTENDEDPROPERTY'];
                if (part.some((t, i) => forbidden.includes(t.kw ?? '') || (t.kw === 'INTO' && (i !== 1 || !['INSERT', 'MERGE'].includes(c.kw ?? '')))))
                    c.error('Potential structural operation inside DML', 'AMBIGUOUS_DML');
                diagnostics.push({ severity: 'info', code: 'IGNORED', message: c.kw + ' payload ignored', span, remedy: 'No data operations are copied.' });
                continue;
            }
            else if (c.eat('CREATE')) {
                if (c.eat('SCHEMA'))
                    add('schema', [c.name()], {});
                else if (c.eat('PARTITION'))
                    partition(c, add);
                else if (c.eat('TYPE')) {
                    const p = c.qualified();
                    c.need('FROM');
                    add('alias', ['@type', ...p], { base: type(c), nullable: nullability(c) });
                }
                else if (c.eat('TABLE')) {
                    const p = c.qualified(), n = {};
                    add('table', p, n);
                    for (const v of c.list())
                        definition(v, p);
                    if (c.eat('ON'))
                        n.storage = storage(c);
                    if (c.eat('TEXTIMAGE_ON'))
                        n.textImage = c.name();
                    if (c.eat('FILESTREAM_ON'))
                        n.filestream = c.name();
                    if (c.eat('WITH'))
                        n.options = options(c);
                }
                else
                    createIndex(c, add);
            }
            else if (c.eat('ALTER')) {
                if (c.eat('PARTITION')) {
                    c.need('SCHEME');
                    const scheme = lookup(['@scheme', c.name()]);
                    c.need('NEXT');
                    c.need('USED');
                    scheme.native.nextUsed = c.done ? null : c.name();
                }
                else if (c.eat('INDEX')) {
                    const name = c.name();
                    c.need('ON');
                    const obj = lookup([...c.qualified(), 'index', name]);
                    if (c.eat('DISABLE'))
                        obj.native.disabled = true;
                    else if (c.eat('SET') || c.eat('REBUILD')) {
                        const rebuild = part[c.i - 1].kw === 'REBUILD';
                        if (rebuild)
                            obj.native.disabled = false;
                        if (!rebuild || c.eat('WITH'))
                            obj.native.options = { ...obj.native.options, ...options(c) };
                    }
                    else
                        c.error('Unsupported ALTER INDEX transition');
                }
                else {
                    c.need('TABLE');
                    const p = c.qualified(), table = lookup(p);
                    let trust = true;
                    if (c.eat('WITH')) {
                        trust = !c.eat('NOCHECK');
                        if (trust)
                            c.need('CHECK');
                    }
                    if (c.eat('ADD')) {
                        const parts = new Cursor([{ ...part[0], kw: '(' }, ...part.slice(c.i), { ...part[0], kw: ')' }], c.options).list();
                        for (const v of parts) {
                            if (['DEFAULT', 'CONSTRAINT', 'CHECK', 'PRIMARY', 'UNIQUE', 'FOREIGN'].includes(v.kw ?? ''))
                                constraint(v, p, add, null, trust);
                            else
                                definition(v, p);
                            v.end();
                        }
                        c.i = part.length;
                    }
                    else if (c.eat('DROP')) {
                        const kind = c.eat('COLUMN') ? 'column' : (c.need('CONSTRAINT'), 'constraint');
                        do {
                            const obj = lookup([...p, kind, c.name()]);
                            map.delete(key(obj.path, o));
                        } while (c.eat(','));
                    }
                    else if (c.eat('ALTER')) {
                        c.need('COLUMN');
                        if (!c.here)
                            c.error('Missing ALTER COLUMN name');
                        const old = lookup(col(p, c.here.value));
                        if (old.native.identity || old.native.computed || old.native.SPARSE || old.native.mask || old.native.encryption || old.native.generated || old.native.ROWGUIDCOL || old.native.FILESTREAM)
                            c.error('Unsupported property transition');
                        map.delete(key(old.path, o));
                        column(c, p, add, old.native.index, true);
                    }
                    else if (c.eat('SET')) {
                        const x = new Cursor(c.group(), o);
                        x.need('LOCK_ESCALATION');
                        x.need('=');
                        if (!['TABLE', 'AUTO', 'DISABLE'].includes(x.kw ?? ''))
                            x.error('Invalid lock escalation');
                        table.native.escalation = x.take().kw;
                        x.end();
                    }
                    else {
                        const disabled = c.eat('NOCHECK');
                        if (!disabled)
                            c.need('CHECK');
                        c.need('CONSTRAINT');
                        const obj = lookup([...p, 'constraint', c.name()]);
                        if (!['CHECK', 'FK'].includes(obj.native.kind ?? ''))
                            c.error('Invalid constraint action');
                        obj.native.disabled = disabled;
                        if (disabled)
                            obj.native.trusted = false;
                        else if (part.some(t => t.kw === 'WITH'))
                            obj.native.trusted = trust;
                    }
                }
            }
            else if (c.eat('DROP')) {
                c.need('INDEX');
                const name = c.name();
                c.need('ON');
                const obj = lookup([...c.qualified(), 'index', name]);
                map.delete(key(obj.path, o));
            }
            else
                c.error('Unsupported or conditional structural statement', 'STRUCTURAL');
            c.end();
        }
        catch (e) {
            if (!context.unsupported.some(u => u.span.offset === span.offset))
                context.unsupported.push({ kind: e.code || 'PARSE', span, tokens: part.map(t => [t.kind, t.raw]) });
            report(e, part);
        }
    }
    return { objects: [...map.values()], context, diagnostics };
}
