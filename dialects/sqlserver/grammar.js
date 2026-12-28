import { fail } from './lexer.js';
import { UNKNOWN, stable } from '../../core/model.js';
export class Cursor {
    t;
    options;
    i = 0;
    constructor(tokens, options = { schema: 'dbo' }) { this.t = tokens; this.options = options; }
    get here() { return this.t[this.i]; }
    get kw() { return this.here?.kw; }
    get done() { return this.i >= this.t.length; }
    error(msg, code) { fail(this.here || this.t.at(-1), msg, code); }
    take() { if (this.done)
        this.error('Unexpected statement end'); return this.t[this.i++]; }
    eat(k) { if (this.kw !== k)
        return false; this.i++; return true; }
    need(k) { if (!this.eat(k))
        this.error('Expected ' + k); }
    end() { if (!this.done)
        this.error('Unrecognized clause ' + this.here.raw.slice(0, 60)); }
    name() {
        const t = this.take();
        if (!['word', 'identifier'].includes(t.kind) || !t.value.trim() || t.value.length > 128 ||
            /[\x00-\x1f]| $/.test(t.value) || /^[@#]/.test(t.value))
            fail(t, 'Invalid or unsupported identifier');
        return t.value;
    }
    qualified() {
        const first = this.name();
        const path = this.eat('.') ? [first, this.name()] : [this.options.schema, first];
        if (this.kw === '.')
            this.error('Cross-database names are blocked', 'DATABASE');
        return path;
    }
    number() {
        const sign = this.eat('-') ? '-' : '';
        const t = this.take();
        if (t.kind !== 'number' || !/^\d+$/.test(t.raw))
            fail(t, 'Expected integer');
        return sign + t.raw;
    }
    group() {
        this.need('(');
        const start = this.i;
        let depth = 1;
        while (depth) {
            const t = this.take();
            if (t.kw === '(')
                depth++;
            if (t.kw === ')')
                depth--;
        }
        if (start === this.i - 1)
            this.error('Empty list');
        return this.t.slice(start, this.i - 1);
    }
    list() {
        const tokens = this.group(), items = [];
        let depth = 0, start = 0;
        for (let i = 0; i <= tokens.length; i++) {
            const k = tokens[i]?.kw;
            if (k === '(')
                depth++;
            if (k === ')')
                depth--;
            if (!depth && (k === ',' || i === tokens.length)) {
                if (start === i)
                    fail(tokens[i - 1] || tokens[i], 'Empty list item');
                items.push(new Cursor(tokens.slice(start, i), this.options));
                start = i + 1;
            }
        }
        return items;
    }
    names(keys = false) {
        return this.list().map((c) => {
            const name = c.name();
            const direction = keys && c.eat('DESC') ? 'DESC' : 'ASC';
            if (keys && direction === 'ASC')
                c.eat('ASC');
            c.end();
            return keys ? [name, direction] : name;
        });
    }
    expression(stops = []) {
        const start = this.i;
        while (!this.done && !stops.includes(this.kw ?? '')) {
            if (this.kw === '(')
                this.group();
            else
                this.take();
        }
        if (start === this.i)
            this.error('Missing expression');
        return expression(this.t.slice(start, this.i));
    }
}
// Token tuples prevent quoted names, string contents and operators from colliding.
export function expression(tokens) {
    while (tokens[0]?.kw === '(') {
        const c = new Cursor(tokens), inner = c.group();
        if (!c.done)
            break;
        tokens = inner;
    }
    if (!tokens.length)
        fail(tokens[0], 'Empty expression');
    return tokens.map(t => {
        if (t.kind === 'word' && ['NULL', 'IS', 'AND', 'OR', 'NOT', 'IN', 'LIKE', 'BETWEEN', 'GETDATE', 'NEWID'].includes(t.kw ?? ''))
            return ['keyword', t.kw];
        if (['identifier', 'word'].includes(t.kind))
            return ['id', t.value];
        return [t.kind, t.raw];
    });
}
const aliases = { integer: 'int', dec: 'decimal', numeric: 'decimal', timestamp: 'rowversion', 'double precision': 'float',
    'character': 'char', 'character varying': 'varchar', 'char varying': 'varchar', 'national character': 'nchar',
    'national char': 'nchar', 'national character varying': 'nvarchar', 'national char varying': 'nvarchar', 'binary varying': 'varbinary' };
const simple = 'bigint int bit tinyint smallint money smallmoney real date datetime smalldatetime rowversion uniqueidentifier xml text ntext image sql_variant hierarchyid geometry geography'.split(' ');
export function type(c) {
    const declared = c.name();
    let name = declared.toLowerCase();
    if (c.options?.aliases) {
        const path = c.kw === '.' ? [declared, c.t[c.i + 1]?.value] : [c.options.schema, declared];
        if (path.every(Boolean) && c.options.aliases(path)) {
            if (c.eat('.'))
                c.name();
            return { name: 'alias', declared: path };
        }
    }
    if (c.eat('.')) {
        if (name !== 'sys')
            c.error('Alias type requires external metadata', 'UNKNOWN_TYPE');
        name = c.name().toLowerCase();
    }
    if (name === 'national' || name === 'double')
        name += ' ' + c.name().toLowerCase();
    if (['binary', 'char', 'character', 'national char', 'national character'].includes(name) && c.eat('VARYING'))
        name += ' varying';
    name = Object.hasOwn(aliases, name) ? aliases[name] : name;
    const length = ['char', 'varchar', 'nchar', 'nvarchar', 'binary', 'varbinary'].includes(name);
    const temporal = ['time', 'datetime2', 'datetimeoffset'].includes(name);
    if (!length && !temporal && !simple.includes(name) && !['decimal', 'float'].includes(name))
        c.error('Unresolved type ' + name, 'UNKNOWN_TYPE');
    if (name === 'xml' && c.kw === '(') {
        const inner = new Cursor(c.group(), c.options), document = inner.eat('DOCUMENT');
        if (!document)
            inner.eat('CONTENT');
        const collection = inner.qualified();
        inner.end();
        return { name, document, collection };
    }
    const params = c.kw === '(' ? c.list().map(p => {
        const v = p.eat('MAX') ? 'max' : Number(p.number());
        p.end();
        return v;
    }) : [];
    const [a, b] = params;
    if (params.length > (name === 'decimal' ? 2 : length || temporal || name === 'float' ? 1 : 0))
        c.error('Unexpected type parameters');
    if (length) {
        const n = a ?? 1;
        if (n === 'max' ? !name.includes('var') : n < 1 || n > (name.startsWith('n') ? 4000 : 8000))
            c.error('Invalid length');
        return { name, length: n, bytes: n === 'max' ? -1 : n * (name.startsWith('n') ? 2 : 1) };
    }
    if (name === 'decimal') {
        if (a === 'max' || b === 'max')
            c.error('Invalid precision or scale');
        if (!(1 <= (a ?? 18) && (a ?? 18) <= 38 && (b ?? 0) >= 0 && (b ?? 0) <= (a ?? 18)))
            c.error('Invalid precision or scale');
        return { name, precision: a ?? 18, scale: b ?? 0 };
    }
    if (temporal) {
        if (a === 'max' || !((a ?? 7) >= 0 && (a ?? 7) <= 7))
            c.error('Invalid temporal precision');
        return { name, scale: a ?? 7 };
    }
    if (name === 'float') {
        if (a === 'max' || !((a ?? 53) >= 1 && (a ?? 53) <= 53))
            c.error('Invalid float precision');
        return { name: a <= 24 ? 'real' : 'float' };
    }
    return { name };
}
export function storage(c) {
    const space = c.name();
    const partition = c.kw === '(' ? c.names() : [];
    if (partition.length > 1)
        c.error('A partition scheme accepts one column');
    return { space, partition };
}
export function options(c) {
    const opts = new Map();
    for (const part of c.list()) {
        const key = part.name().toUpperCase();
        part.need('=');
        if (!['PAD_INDEX', 'STATISTICS_NORECOMPUTE', 'IGNORE_DUP_KEY', 'ALLOW_ROW_LOCKS', 'ALLOW_PAGE_LOCKS', 'OPTIMIZE_FOR_SEQUENTIAL_KEY', 'FILLFACTOR', 'DATA_COMPRESSION', 'COMPRESSION_DELAY', 'SORT_IN_TEMPDB', 'ONLINE', 'DROP_EXISTING', 'MAXDOP', 'STATISTICS_INCREMENTAL'].includes(key))
            part.error('Unknown index or storage option ' + key, 'OPTION');
        const value = part.take();
        if (!['ON', 'OFF', 'NONE', 'ROW', 'PAGE', 'COLUMNSTORE', 'COLUMNSTORE_ARCHIVE'].includes(value.kw ?? '') && value.kind !== 'number')
            fail(value, 'Invalid option value');
        if (key === 'DROP_EXISTING' && value.kw !== 'OFF')
            fail(value, 'Index replacement needs explicit transition');
        if (['FILLFACTOR', 'COMPRESSION_DELAY', 'MAXDOP'].includes(key)) {
            const max = key === 'FILLFACTOR' ? 100 : key === 'MAXDOP' ? 64 : 10080;
            if (value.kind !== 'number' || !/^\d+$/.test(value.raw) || Number(value.raw) > max)
                fail(value, 'Option out of range');
            if (key === 'COMPRESSION_DELAY')
                part.eat('MINUTES');
        }
        else if (key === 'DATA_COMPRESSION') {
            if (!['NONE', 'ROW', 'PAGE', 'COLUMNSTORE', 'COLUMNSTORE_ARCHIVE'].includes(value.kw ?? ''))
                fail(value, 'Invalid compression');
        }
        else if (!['ON', 'OFF'].includes(value.kw ?? ''))
            fail(value, 'Expected ON or OFF');
        let suffix = '';
        if (key === 'DATA_COMPRESSION' && !part.done) {
            part.need('ON');
            part.need('PARTITIONS');
            const ranges = part.list().map(r => {
                const start = Number(r.number()), end = r.eat('TO') ? Number(r.number()) : start;
                if (start < 1 || end < start || end > 15000)
                    r.error('Invalid partition range');
                r.end();
                return [start, end];
            });
            suffix = JSON.stringify(ranges.sort((a, b) => a[0] - b[0]));
        }
        part.end();
        if (suffix && key !== 'DATA_COMPRESSION')
            part.error('Unsupported option suffix');
        if (opts.has(key + suffix))
            part.error('Duplicate option');
        opts.set(key + suffix, value.kw ?? String(Number(value.raw)));
    }
    return Object.fromEntries([...opts].sort(([a], [b]) => stable(a, b)));
}
export function nullability(c) {
    if (c.eat('NOT')) {
        c.need('NULL');
        return false;
    }
    if (c.eat('NULL'))
        return true;
    return UNKNOWN;
}
