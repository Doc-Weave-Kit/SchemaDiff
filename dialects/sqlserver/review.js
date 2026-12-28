import { key } from './parser.js';
import { canonical } from '../../core/model.js';
// A mapping alone never authorizes SQL. The reviewed recipe verifies the entire
// transition and requires separate rename and external reference confirmations.
export function reviewMappings(pair, o) {
    const diagnostics = [], mappings = [];
    if (!o.renames)
        return { diagnostics, mappings };
    const current = new Map(pair.current.objects.map(x => [key(x.path, o), x]));
    const target = new Map(pair.target.objects.map(x => [key(x.path, o), x]));
    const used = new Set();
    function issue(message) {
        diagnostics.push({ severity: 'error', code: 'RENAME', message, remedy: 'Provide unique source and destination paths in the same schema or table.' });
    }
    const parsePath = (s) => {
        const parts = s.trim().split('.');
        if (![2, 3].includes(parts.length) || !parts.every(p => /^[A-Za-z_][A-Za-z0-9_]*$/.test(p)))
            return null;
        return parts.length === 2 ? parts : [parts[0], parts[1], 'column', parts[2]];
    };
    for (const row of o.renames.split(',').slice(0, 65)) {
        if (mappings.length + diagnostics.length >= 64) {
            issue('Too many mappings');
            break;
        }
        const paths = row.split('->').map(parsePath);
        if (paths.length !== 2 || paths.includes(null)) {
            issue('Expected schema.table[.column] -> schema.table[.column]');
            continue;
        }
        const [from, to] = paths.map(p => key(p, o));
        const a = current.get(from), b = target.get(to);
        if (!a || !b || a.kind !== b.kind || !['table', 'column'].includes(a.kind) || current.has(to) || target.has(from) ||
            used.has(from) || used.has(to) || key(a.path.slice(0, -1), o) !== key(b.path.slice(0, -1), o)) {
            issue('Unresolved, conflicting or cyclic rename ' + row);
            continue;
        }
        used.add(from);
        used.add(to);
        const refs = pair.current.objects.filter(x => x.refs.some(p => key(p, o) === from)).map(x => x.path);
        mappings.push({ from, to, source: a.path, destination: b.path, refs, definitionChanged: canonical(a.native) !== canonical(b.native) });
    }
    return { diagnostics, mappings };
}
