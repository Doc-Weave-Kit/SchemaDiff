import { canonical } from '../../core/model.js';
// Only create on an unchanged, already aligned heap. Never change a partition
// function, scheme, table placement or move rows between filegroups.
export function physicalRecipe(steps, pair, o, { safe, quote: q, heaps }) {
    if (!o.columnstore || steps.length !== 1 || steps[0].feature !== 'add-index')
        return null;
    const index = steps[0].after, n = index.native, name = index.path[3];
    if (!n.columnstore || n.unique || n.filter || n.include || n.disabled || !safe(name))
        return null;
    const target = pair.target.objects;
    const table = target.find(x => x.kind === 'table');
    if (!table || table.path[0] !== 'dbo' || table.path[1] !== index.path[1] ||
        Object.keys(table.native).some(k => k !== 'storage') || target.some(x => x !== table && canonical(x.path) !== canonical(index.path) &&
        !['column', 'partitionFunction', 'partitionScheme'].includes(x.kind)))
        return null;
    const members = (s) => s.objects.filter(x => x.kind === 'column' || x.kind === 'table').map(x => x.kind === 'table' ? { ...x, native: {} } : x);
    const cols = heaps({ objects: members(pair.target) }, o)?.get(table.path[1]);
    if (!cols || !pair.current.objects.some(x => x.kind === 'table' && canonical(x.path) === canonical(table.path)))
        return null;
    const storage = table.native.storage || { space: 'PRIMARY', partition: [] };
    if (n.storage && canonical(n.storage) !== canonical(storage))
        return null;
    const part = storage.partition[0], parts = target.filter(x => x.kind.startsWith('partition'));
    let scheme, fn, boundaries = [];
    if (part) {
        if (!n.clustered || !safe(part) || !safe(storage.space) || parts.length !== 2)
            return null;
        scheme = parts.find(x => x.kind === 'partitionScheme' && x.path[1] === storage.space)?.native;
        fn = parts.find(x => x.kind === 'partitionFunction' && x.path[1] === scheme?.fn)?.native;
        if (!scheme || !safe(scheme.fn) || !fn || fn.parameter?.name !== 'int' || !scheme.all || scheme.nextUsed !== undefined ||
            scheme.destinations?.length !== 1 || scheme.destinations[0] !== 'PRIMARY' || fn.boundaries.length > 366)
            return null;
        for (const b of fn.boundaries) {
            if (b.length !== 1 || b[0][0] !== 'number' || !/^\d{1,9}$/.test(b[0][1]))
                return null;
            boundaries.push(Number(b[0][1]));
        }
    }
    else if (storage.space !== 'PRIMARY' || parts.length)
        return null;
    const keys = n.clustered ? [...cols.keys()] : n.keys, order = n.order || [];
    if (!keys?.length || [keys, order].some(a => new Set(a).size !== a.length || a.some(x => !safe(x) || !cols.has(x))))
        return null;
    const modes = Array(boundaries.length + 1).fill(3), seen = new Set();
    const options = [];
    for (const [option, mode] of Object.entries(n.options || {})) {
        if (!option.startsWith('DATA_COMPRESSION') || !['COLUMNSTORE', 'COLUMNSTORE_ARCHIVE'].includes(mode))
            return null;
        const suffix = option.slice('DATA_COMPRESSION'.length);
        const ranges = suffix ? JSON.parse(suffix) : [[1, modes.length]];
        for (const [a, b] of ranges) {
            if (a < 1 || b > modes.length || b < a)
                return null;
            for (let i = a; i <= b; i++) {
                if (seen.has(i))
                    return null;
                seen.add(i);
                modes[i - 1] = mode === 'COLUMNSTORE' ? 3 : 4;
            }
        }
        options.push('DATA_COMPRESSION = ' + mode + (suffix ? ' ON PARTITIONS (' + ranges.map(([a, b]) => a === b ? a : a + ' TO ' + b).join(', ') + ')' : ''));
    }
    const tableName = table.path.map(q).join('.');
    const ddl = 'CREATE ' + (n.clustered ? '' : 'NON') + 'CLUSTERED COLUMNSTORE INDEX ' + q(name) + ' ON ' + tableName +
        (n.clustered ? '' : ' (' + keys.map(q).join(', ') + ')') + (order.length ? ' ORDER (' + order.map(q).join(', ') + ')' : '') +
        (options.length ? ' WITH (' + options.join(', ') + ')' : '') + ' ON ' + q(storage.space) + (part ? '(' + q(part) + ')' : '') + ';';
    const physical = { name, keys, order, clustered: !!n.clustered, part, scheme, fn, boundaries, modes, storage, ddl };
    return [{ name: table.path[1], table: tableName, old: new Map(cols), columns: cols, physical, ops: [], before: [], after: [],
            addition: [], removal: [], incoming: [] }];
}
export function placement(p, eq, literal) {
    if (!p?.part)
        return "EXISTS (SELECT 1 FROM sys.data_spaces ds JOIN sys.filegroups f ON f.data_space_id=ds.data_space_id WHERE ds.data_space_id=i.data_space_id AND f.name=N'PRIMARY')";
    const bounds = p.boundaries.map((value, j) => `EXISTS (SELECT 1 FROM sys.partition_range_values rv
    WHERE rv.function_id=pf.function_id AND rv.boundary_id=${j + 1} AND rv.parameter_id=1
    AND SQL_VARIANT_PROPERTY(rv.value,'BaseType')=N'int' AND TRY_CONVERT(int,rv.value)=${value})`);
    return `EXISTS (SELECT 1 FROM sys.partition_schemes ps JOIN sys.partition_functions pf ON pf.function_id=ps.function_id
    JOIN sys.partition_parameters pp ON pp.function_id=pf.function_id AND pp.parameter_id=1
    WHERE ps.data_space_id=i.data_space_id AND ${eq('ps.name', p.storage.space)}
    AND ${eq('pf.name', p.scheme.fn)} AND pf.boundary_value_on_right=${+p.fn.right}
    AND pf.fanout=${p.modes.length} AND pp.system_type_id=56 AND pp.user_type_id=56
    AND (SELECT COUNT(*) FROM sys.destination_data_spaces dd WHERE dd.partition_scheme_id=ps.data_space_id)>=pf.fanout
    AND NOT EXISTS (SELECT 1 FROM sys.destination_data_spaces dd LEFT JOIN sys.filegroups f ON f.data_space_id=dd.data_space_id
      WHERE dd.partition_scheme_id=ps.data_space_id AND (f.name IS NULL OR f.name<>N'PRIMARY'))
    AND ${bounds.join('\n    AND ')})
    AND EXISTS (SELECT 1 FROM sys.index_columns ic WHERE ic.object_id=t.object_id AND ic.index_id=i.index_id
      AND ic.partition_ordinal=1 AND COL_NAME(ic.object_id,ic.column_id)=${literal(p.part)})`;
}
export function physicalState(p, target, o, eq) {
    const count = target && !p.clustered ? 2 : 1;
    const common = `(SELECT COUNT(*) FROM sys.indexes WHERE object_id=t.object_id)=${count}
    AND NOT EXISTS (SELECT 1 FROM sys.objects WHERE parent_object_id=t.object_id)
    AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE referenced_object_id=t.object_id)
    AND NOT EXISTS (SELECT 1 FROM sys.sql_expression_dependencies WHERE referenced_id=t.object_id)
    AND NOT EXISTS (SELECT 1 FROM sys.stats WHERE object_id=t.object_id AND user_created=1)
    AND (SELECT COUNT(*) FROM sys.partitions WHERE object_id=t.object_id)=${count * p.modes.length}`;
    if (!target)
        return common + ' AND NOT EXISTS (SELECT 1 FROM sys.partitions WHERE object_id=t.object_id AND data_compression<>0)';
    const columns = p.keys.map(k => `EXISTS (SELECT 1 FROM sys.index_columns ic JOIN sys.columns c
    ON c.object_id=ic.object_id AND c.column_id=ic.column_id WHERE ic.object_id=j.object_id AND ic.index_id=j.index_id
    AND ${eq('c.name', k)}${o.version === 2022 ? ' AND ic.column_store_order_ordinal=' + (p.order.indexOf(k) + 1) : ''})`);
    const modes = [3, 4].map(mode => [mode, p.modes.flatMap((m, k) => m === mode ? [k + 1] : [])]).filter(([, ids]) => ids.length);
    return common + ` AND EXISTS (SELECT 1 FROM sys.indexes j WHERE j.object_id=t.object_id AND ${eq('j.name', p.name)}
    AND j.type=${p.clustered ? 5 : 6} AND j.data_space_id=i.data_space_id AND j.is_unique=0
    AND j.is_disabled=0 AND j.is_hypothetical=0 AND j.has_filter=0 AND j.filter_definition IS NULL
    AND ISNULL(j.compression_delay,0)=0
    AND (SELECT COUNT(*) FROM sys.index_columns WHERE object_id=j.object_id AND index_id=j.index_id)=${p.keys.length}
    AND ${columns.join('\n    AND ')}
    AND NOT EXISTS (SELECT 1 FROM sys.partitions sp WHERE sp.object_id=j.object_id AND sp.index_id=j.index_id
      AND NOT (${modes.map(([mode, ids]) => '(sp.data_compression=' + mode + ' AND sp.partition_number IN (' + ids.join(',') + '))').join(' OR ')})))
    AND NOT EXISTS (SELECT 1 FROM sys.partitions WHERE object_id=t.object_id AND index_id=0 AND data_compression<>0)`;
}
