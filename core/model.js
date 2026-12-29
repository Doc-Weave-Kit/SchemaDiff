export function basicBlockers(step) {
    return step.blockers.filter(code => !step.guardedOnly?.includes(code));
}
export const UNKNOWN = Object.freeze({ state: 'unknown' });
export function isUnknown(value) {
    return !!value && typeof value === 'object' && 'state' in value && value.state === 'unknown';
}
export const stable = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export function canonical(value) {
    return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
