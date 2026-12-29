import { key } from './parser.js';
// Structural references used for ordering are separate from review-only
// resources. A partition key points back to the table without creating an
// artificial cycle between table creation and column declaration.
export function dependencies(snapshot, o) {
    const edges = [], incoming = new Map(), outgoing = new Map();
    function edge(from, to, kind) {
        const item = { from, to, kind };
        edges.push(item);
        for (const [map, path] of [[incoming, to], [outgoing, from]]) {
            const id = key(path, o);
            if (!map.has(id))
                map.set(id, []);
            map.get(id).push(item);
        }
    }
    for (const x of snapshot.objects) {
        for (const to of x.refs)
            edge(x.path, to, x.native.kind || x.kind);
        if (x.partitionKey)
            edge(x.path, x.partitionKey, 'partition-key');
        for (const name of x.resources || [])
            edge(x.path, ['@filegroup', name], 'placement');
        for (const name of [x.native.textImage, x.native.filestream])
            if (name)
                edge(x.path, ['@filegroup', name], 'large-value-storage');
        if (['PK', 'UQ'].includes(x.native.kind ?? '') && x.native.name)
            edge([...x.path.slice(0, 2), 'index', x.native.name], x.path, 'constraint-owned');
    }
    for (const x of snapshot.context.unsupported) {
        if (x.owner)
            for (const ref of x.references || [])
                edge(x.owner, ref.path, ref.kind);
    }
    return { edges, incoming, outgoing };
}
export const messages = {
    'additive': ['Create only after confirming absence.', '确认对象不存在后才能新增。'],
    'destructive': ['Check affected values and all dependencies before approval.', '授权前检查受影响的数据和所有依赖。'],
    'locking': ['Budget schema locks, log space, disk, tempdb and rollback time. Offline execution only.', '预留架构锁等待、日志、磁盘、tempdb 和回滚时间。仅支持离线执行。'],
    'manual': ['No automatic recipe. Review the native definition.', '没有自动变更方案，请审查原始定义。'],
    'data-check': ['Validate all existing rows and constraint state.', '校验全部存量数据和约束状态。']
};
export function riskNote(step) {
    const n = (step.after || step.before).native;
    const old = step.before?.native.type, t = n.type;
    if (old && t && old.name === t.name && t.bytes && t.bytes > 0 && (old.bytes === -1 || old.bytes > t.bytes))
        return [
            'Narrowing: check DATALENGTH including trailing spaces. The maximum is ' + t.bytes + ' bytes. Do not truncate values.',
            '缩短字段前用 DATALENGTH 检查包含尾部空格的长度，上限为 ' + t.bytes + ' 字节。请勿截断数据。'
        ];
    if (step.feature === 'convert' && t?.name === 'decimal')
        return [
            'Check overflow and round-trip precision with TRY_CONVERT. Reject rounding.',
            '用 TRY_CONVERT 检查溢出和往返精度，拒绝舍入损失。'
        ];
    if (step.feature === 'convert' && t?.length === 'max')
        return [
            'Review MAX storage, index restrictions and potential row movement.', '请核查 MAX 存储、索引限制及潜在的数据移动。'
        ];
    if (n.columnstore || n.storage?.partition?.length)
        return [
            'Large partition or columnstore operation. Expect scans, schema locks and substantial log, disk and tempdb use. No online or relocation fallback.',
            '分区或列存储操作可能扫描大表并持有架构锁。预留日志、磁盘和 tempdb 空间。不会自动改用在线重建或移动数据。'
        ];
    if (n.kind === 'FK')
        return ['Check for orphan rows and verify ordered parent keys.', '检查孤立记录和父表键顺序。'];
    if (n.kind === 'CHECK')
        return ['Reject failing rows. NULL follows SQL three-valued logic.', '拒绝不满足条件的记录，NULL 按 SQL 三值逻辑处理。'];
    if (n.kind === 'PK' || n.kind === 'UQ' || n.unique)
        return ['Check duplicates before index creation.', '创建索引前检查重复键。'];
    return messages[step.risk];
}
