import { basicBlockers } from './model.js';
import { order } from './graph.js';
export function createEngine(adapters) {
    const registry = new Map(adapters.map(a => [a.id, a]));
    if (!adapters.length || registry.size !== adapters.length)
        throw Error('Invalid dialect registry');
    function compare(current, target, options = {}, signal) {
        const a = registry.get(options.dialect ?? adapters[0].id);
        if (!a)
            throw Error('Unknown dialect');
        const config = { ...a.defaults, ...options };
        const read = (text, side) => {
            signal?.throwIfAborted();
            return a.normalize(a.parse(text, side, config), config);
        };
        const pair = { current: read(current, 'current'), target: read(target, 'target') };
        const diagnostics = [...pair.current.diagnostics, ...pair.target.diagnostics, ...a.validate(pair, config)];
        const included = a.scope(pair, config);
        const index = (snapshot) => new Map(snapshot.objects.filter(included).map(o => [a.key(o.identity ?? o.path, config), o]));
        const left = index(pair.current), right = index(pair.target);
        const diff = [...new Set([...left.keys(), ...right.keys()])].sort().map(id => {
            signal?.throwIfAborted();
            const before = left.get(id) ?? null, after = right.get(id) ?? null;
            const change = before && after ? a.compare(before, after, config)
                : { status: after ? 'added' : 'removed', changes: [] };
            return { id, before, after, ...change };
        });
        const steps = order(a.plan(diff, pair, config));
        const uncertain = new Set(steps.filter(s => s.blockers.includes('INCOMPLETE_EXPORT')).map(s => s.id));
        for (const d of diff)
            if (uncertain.has(d.id))
                d.status = 'unknown';
        const selected = options.selected ? new Set(options.selected) : null;
        for (const s of steps) {
            if (selected && !selected.has(s.id))
                s.blockers.push('UNSELECTED');
            const cap = a.capabilities[s.feature];
            if (!cap?.migratable)
                s.blockers.push('MANUAL_ONLY');
            else if (!cap.liveVerified)
                s.blockers.push('NOT_LIVE_VERIFIED');
        }
        const incomplete = diagnostics.some(d => d.severity === 'error') || diff.some(d => d.status === 'unknown');
        if (incomplete)
            for (const s of steps)
                s.blockers.push('INCOMPLETE_COMPARISON');
        const blocked = incomplete || steps.some(s => s.blockers.length > 0);
        signal?.throwIfAborted();
        const sql = incomplete ? {} : a.render(steps, pair, config);
        return { dialect: a.id, config, diff, steps, diagnostics, incomplete, blocked,
            contexts: { current: pair.current.context, target: pair.target.context },
            preflight: sql.preflight || '', verify: sql.verify || '',
            basic: incomplete || steps.some(s => basicBlockers(s).length) ? '' : sql.basic || '',
            migration: blocked ? '' : sql.migration || '' };
    }
    return { compare };
}
