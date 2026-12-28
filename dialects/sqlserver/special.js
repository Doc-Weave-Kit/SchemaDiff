// Special definitions stay available for inspection but cannot be partially
// interpreted as ordinary rowstore input. Preserve their token streams.
import { expression } from './grammar.js';
export function special(part) {
    const [a, b, c] = part.map(t => t.kw);
    if (a === 'ALTER' && b === 'PARTITION')
        return 'PARTITION_MOVEMENT';
    if (a === 'CREATE' && ['TRIGGER', 'FUNCTION', 'PROCEDURE', 'PROC', 'VIEW'].includes(b ?? ''))
        return 'EXTERNAL_DEPENDENCY';
    if (a === 'CREATE' && ['XML', 'SPATIAL', 'FULLTEXT', 'PRIMARY'].includes(b ?? ''))
        return 'SPECIAL_INDEX';
    if (a === 'CREATE' && b === 'EXTERNAL' && c === 'TABLE')
        return 'EXTERNAL_TABLE';
    if (!['CREATE', 'ALTER'].includes(a ?? '') || b !== 'TABLE')
        return null;
    const flags = new Set(part.map(t => t.kw));
    if (flags.has('SYSTEM_VERSIONING') || flags.has('PERIOD'))
        return 'TEMPORAL';
    if (flags.has('LEDGER'))
        return 'LEDGER';
    if (flags.has('MEMORY_OPTIMIZED') || flags.has('DURABILITY'))
        return 'MEMORY_OPTIMIZED';
    if (flags.has('NODE') || flags.has('EDGE'))
        return 'GRAPH';
    if (flags.has('FILETABLE'))
        return 'FILETABLE';
    if (flags.has('SWITCH'))
        return 'PARTITION_MOVEMENT';
    if (flags.has('COLUMN_SET'))
        return 'COLUMN_SET';
    return null;
}
export function preserveSpecial(part, kind, span) {
    return { kind, span, tokens: expression(part) };
}
// Collect review edges even for definitions which are not safe to compare.
export function specialReferences(part, feature, o) {
    const references = [];
    const qualified = (i) => {
        if (!['word', 'identifier'].includes(part[i]?.kind))
            return null;
        if (part[i + 1]?.kw === '.' && ['word', 'identifier'].includes(part[i + 2]?.kind))
            return [part[i].value, part[i + 2].value];
        return [o.schema, part[i].value];
    };
    const tableAt = part.findIndex(t => t.kw === 'TABLE');
    const owner = feature === 'SPECIAL_INDEX' ? qualified(part.findIndex(t => t.kw === 'ON') + 1) :
        feature === 'EXTERNAL_DEPENDENCY' ? qualified(2) : tableAt >= 0 ? qualified(tableAt + 1) : null;
    for (const [i, t] of part.entries()) {
        const kind = t.kw === 'HISTORY_TABLE' ? 'history' :
            t.kw === 'ON' && part[1]?.kw === 'TRIGGER' ? 'trigger' :
                ['FROM', 'JOIN', 'REFERENCES'].includes(t.kw ?? '') ? 'external' : null;
        if (!kind)
            continue;
        const path = qualified(i + (kind === 'history' ? 2 : 1));
        if (path)
            references.push({ kind, path });
    }
    return { owner, references };
}
