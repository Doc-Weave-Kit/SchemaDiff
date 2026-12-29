import { riskNote } from './dependencies.js';
import { reviewMappings } from './review.js';
import { parse, key } from './parser.js';
import { normalize, scope, compare, validate } from './compare.js';
import { plan } from './plan.js';
import { basicBlockers } from '../../core/model.js';
import { recipe, scripts, basicRecipe, basicSQL, deploymentGates } from './catalog.js';
const readOnly = { recognized: true, comparable: true, migratable: false, liveVerified: false };
const heap = { ...readOnly, migratable: true, liveVerified: true };
export const SQLServerDialect = {
    id: 'sqlserver', displayName: 'SQL Server', versions: [2019, 2022],
    defaults: { schema: 'dbo', names: 'exact', version: 2022, database: '', collation: '', rerun: true, full: false,
        strictOrder: false, completeColumns: false, completeIndexes: false, completeConstraints: false },
    capabilities: {
        column: readOnly, table: readOnly, constraint: readOnly, index: readOnly, partition: readOnly,
        'add-schema': heap, 'drop-column': heap, 'drop-table': heap, 'review-rename': heap,
        'drop-index': heap, 'drop-constraint': heap, 'change-index': heap, 'change-constraint': heap,
        expand: heap, nullability: heap, convert: heap, 'add-column': heap, 'add-table': heap, 'add-index': heap, 'add-constraint': heap
    },
    parse, key, normalize, scope, compare,
    validate(pair, o) {
        return [...validate(pair, o), ...reviewMappings(pair, o).diagnostics];
    },
    plan(diff, pair, o) {
        const steps = plan(diff, pair, o);
        if (o.renames) {
            const { mappings } = reviewMappings(pair, o);
            for (const step of steps) {
                const mapping = mappings.find(m => m.from === step.id || m.to === step.id);
                if (mapping) {
                    step.rename = mapping;
                    step.feature = 'review-rename';
                    step.blockers.push('EXTERNAL_REFERENCE_REVIEW');
                }
                step.blockers.push('MANUAL_RENAME');
            }
        }
        for (const s of steps) {
            s.impact = riskNote(s);
            if (s.possibleRename)
                s.review = { code: 'POSSIBLE_RENAME', severity: 'warning', path: s.possibleRename, remedy: 'Supply a one-to-one mapping only after checking external references.' };
        }
        const guarded = recipe(steps, pair, o);
        const groups = guarded ?? basicRecipe(steps, pair, o);
        function gate(items) {
            if (guarded)
                return items;
            const checks = deploymentGates(o);
            if (groups && !checks.length)
                checks.push('GUARDED_SHAPE');
            for (const s of items) {
                s.guardedOnly = checks;
                s.blockers.push(...checks);
            }
            return items;
        }
        if (groups) {
            const review = groups[0].review;
            if (review?.kind.startsWith('rename-')) {
                const mapped = steps.find(s => s.rename);
                if (!mapped?.rename)
                    return steps;
                const mapping = mapped.rename;
                const before = pair.current.objects.find(x => key(x.path, o) === mapping.from);
                const after = pair.target.objects.find(x => key(x.path, o) === mapping.to);
                if (!before || !after)
                    return steps;
                return gate([{ ...mapped, before, after, feature: 'review-rename', risk: 'locking',
                        impact: ['Verify all external references before renaming.', '重命名前核实所有外部引用。'],
                        depends: [], blockers: [], precondition: 'OLD', postcondition: 'TARGET', groupActions: [review.kind] }]);
            }
            if (review?.kind === 'drop-table') {
                const drop = steps.find(s => s.feature === 'drop-table');
                if (drop)
                    return gate([{ ...drop, depends: [], blockers: drop.blockers.filter(x => x !== 'DEPENDENCIES'), groupActions: ['DROP EMPTY TABLE'] }]);
            }
            for (const s of steps) {
                const g = groups.find(x => x.name === (s.after || s.before).path[1]);
                if (g?.backfill) {
                    s.blockers = s.blockers.filter(x => x !== 'BACKFILL_REVIEW');
                    s.groupActions = ['ADD ' + g.backfill.column + ' WITH VALUES ' + g.backfill.value];
                    s.impact = ['Populate every existing row with the reviewed default. Budget locks, log space and rollback time.',
                        '使用已复核的默认值填充所有现有行。请预留锁等待时间、日志空间和回滚时间。'];
                }
                else if (g) {
                    if (g.removal.length && g.addition.length)
                        s.impact = [
                            'Review dependency removal and re-creation, schema locks and log capacity.',
                            '核查依赖的删除与重建、架构锁及日志容量。'
                        ];
                    s.groupActions = [...g.removal.map(x => 'REMOVE ' + x.name), ...g.ops.map(x => x.kind + ' ' + x.k), ...g.addition.map(x => 'ADD ' + (x.name || x.kind))];
                }
            }
        }
        if (!groups)
            for (const s of steps) {
                if (s.after?.native.columnstore && !o.columnstore)
                    s.blockers.push('COLUMNSTORE_DISABLED');
                if ((o.renames || o.dropTable || o.dropColumn) && !o.referencesReviewed)
                    s.blockers.push('EXTERNAL_REFERENCE_REVIEW');
                if (['change-index', 'change-constraint'].includes(s.feature) && !o.dependencies)
                    s.blockers.push('DEPENDENCIES');
                if (s.possibleRename && !o.renames)
                    s.blockers.push('POSSIBLE_RENAME');
                if (o.selected)
                    s.blockers.push('PARTIAL_PLAN');
                if (o.names !== 'exact' || o.strictOrder || o.matchIndexes || o.matchConstraints || o.schema !== 'dbo')
                    s.blockers.push('MATCH_POLICY');
                if (s.feature === 'convert' && (s.before?.native.collation !== s.after?.native.collation ||
                    s.before?.native.type?.name !== s.after?.native.type?.name &&
                        ![s.before, s.after].every(x => ['int', 'bigint'].includes(x?.native.type?.name ?? ''))))
                    s.blockers.push('UNSUPPORTED_CONVERSION');
                if (!s.blockers.length)
                    s.blockers.push('RECIPE_UNAVAILABLE');
            }
        return gate(steps);
    },
    render(steps, pair, o) {
        if (steps.some(s => basicBlockers(s).length))
            return {};
        const guarded = steps.some(s => s.blockers.length) ? null : recipe(steps, pair, o);
        const review = basicRecipe(steps, pair, o);
        return { ...(guarded ? scripts(guarded, o) : {}), basic: review ? basicSQL(review) : '' };
    }
};
