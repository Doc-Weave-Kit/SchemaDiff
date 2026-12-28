// Iterative Kosaraju. Graph edges run from operation to prerequisites.
// Reverse component order places prerequisites first without recursive DFS.
export function order(steps) {
    const byId = new Map(steps.map(s => [s.id, s]));
    const reverse = new Map(steps.map(s => [s.id, []]));
    if (byId.size !== steps.length)
        throw Error('Duplicate operation');
    for (const s of steps)
        for (const d of s.depends) {
            if (!byId.has(d))
                throw Error('Missing prerequisite');
            reverse.get(d).push(s.id);
        }
    const seen = new Set(), finish = [], groups = [];
    for (const start of [...byId.keys()].sort().reverse()) {
        const stack = [[start, false]];
        while (stack.length) {
            const [id, done] = stack.pop();
            if (done) {
                finish.push(id);
                continue;
            }
            if (seen.has(id))
                continue;
            seen.add(id);
            stack.push([id, true]);
            for (const d of [...byId.get(id).depends].sort())
                stack.push([d, false]);
        }
    }
    while (finish.length) {
        const stack = [finish.pop()], group = [];
        while (stack.length) {
            const id = stack.pop();
            if (!seen.delete(id))
                continue;
            group.push(id);
            for (const d of reverse.get(id))
                stack.push(d);
        }
        if (group.length)
            groups.push(group.sort());
    }
    return groups.reverse().flatMap(g => g.map(id => {
        const s = byId.get(id);
        return g.length > 1 || s.depends.includes(id)
            ? { ...s, blockers: [...s.blockers, 'DEPENDENCY_CYCLE'] } : s;
    }));
}
