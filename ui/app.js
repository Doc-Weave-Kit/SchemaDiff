import { basicBlockers } from '../core/model.js';
import { remedies } from './reasons.js';
import { examples, demoOptions } from './examples.js';
function $(id) {
    const node = document.getElementById(id);
    if (!node)
        throw Error('Missing element ' + id);
    return node;
}
const el = (tag, text = '', cls = '') => { const x = document.createElement(tag); x.textContent = text; x.className = cls; return x; };
const button = (label, fn, cls = '') => { const b = el('button', label, cls); b.type = 'button'; b.onclick = fn; return b; };
const root = document.documentElement;
function preference(key, value) {
    try {
        if (value)
            localStorage.setItem('dwk-' + key, value);
        return localStorage.getItem('dwk-' + key);
    }
    catch {
        return null;
    }
}
let zh = preference('lang') === 'zh-CN', worker, result;
let tab = 'diff', filter = '', output = '', timer;
const tr = (en, cn) => zh ? cn : en;
let mode = 'basic', example = '', demo = false;
const form = $('options');
function ask(message, action, returnFocus) {
    return new Promise(resolve => {
        const prior = returnFocus ?? document.activeElement;
        const overlay = el('div', '', 'overlay'), card = el('section', '', 'panel');
        const title = el('h2', action ? tr('Confirm action', '确认操作') : 'SchemaDiff');
        const description = el('p', message), row = el('div', '', 'row');
        title.id = 'prompt-title';
        description.id = 'prompt-description';
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        card.setAttribute('aria-labelledby', title.id);
        card.setAttribute('aria-describedby', description.id);
        const background = document.querySelectorAll('body > header, body > main');
        const finish = (ok) => {
            overlay.remove();
            background.forEach(x => x.inert = false);
            if (prior instanceof HTMLElement && prior.isConnected)
                prior.focus({ preventScroll: true });
            resolve(ok);
        };
        const accept = button(action || tr('OK', '确定'), () => finish(true), 'primary');
        const cancel = action ? button(tr('Cancel', '取消'), () => finish(false)) : accept;
        if (action)
            row.append(cancel);
        row.append(accept);
        card.append(title, description, row);
        overlay.append(card);
        overlay.onkeydown = e => {
            e.stopPropagation();
            if (e.key === 'Escape') {
                e.preventDefault();
                finish(false);
            }
            if (e.key === 'Tab') {
                e.preventDefault();
                (document.activeElement === cancel ? accept : cancel).focus();
            }
        };
        overlay.onclick = e => { if (e.target === overlay)
            finish(false); };
        background.forEach(x => x.inert = true);
        document.body.append(overlay);
        cancel.focus();
    });
}
function showSettings() {
    $('advanced').hidden = false;
    $('settings').setAttribute('aria-expanded', 'true');
    document.querySelector('#advanced details').open = true;
    $('settings').focus();
    $('settings').scrollIntoView({ block: 'start' });
}
function resetApprovals() {
    for (const k of [...Object.keys(riskFlags), 'convert', 'confirmDatabase', 'maintenance', 'completeColumns', 'completeConstraints', 'completeIndexes', 'mapDatabases'])
        field(k).checked = false;
}
function edited() { example = ''; demo = false; invalidate(); }
function field(name) {
    const control = form.elements.namedItem(name);
    if (!(control instanceof HTMLInputElement))
        throw Error('Missing input ' + name);
    return control;
}
const riskFlags = {
    backfill: ['Fill existing rows with the reviewed integer default', '用已复核的整数默认值填充现有行'],
    columnstore: ['Allow aligned columnstore creation', '允许在原分区布局上创建列存储索引'],
    allowRename: ['Allow one explicit rename', '允许一次明确映射的重命名'],
    referencesReviewed: ['I checked external references', '已核查外部引用'],
    dropTable: ['Allow dropping an empty table', '允许删除空表'], dropColumn: ['Allow dropping all-NULL columns', '允许删除全为 NULL 的列'],
    dropIndex: ['Allow reviewed index drops', '允许删除已审查的索引'], dropConstraint: ['Allow reviewed constraint drops', '允许删除已审查的约束'],
    dependencies: ['Allow dependency replacement', '允许重建已审查的依赖'],
    rebuild: ['Review table rebuilds', '审查重建表']
};
const labels = { ...riskFlags,
    matchConstraints: ['Match constraints by definition', '按定义匹配约束'],
    matchIndexes: ['Match indexes by definition', '按定义匹配索引'],
    convert: ['Allow reviewed length, decimal and integer conversions', '允许已审查的长度、小数与整数转换'],
    completeColumns: ['All columns exported', '已导出所有列'], completeConstraints: ['All constraints exported', '已导出所有约束'],
    completeIndexes: ['All indexes exported', '已导出所有索引'], strictOrder: ['Compare column order', '比较列顺序'],
    mapDatabases: ['Map export databases to one scope', '确认不同库名映射到同一范围'], rerun: ['Allow reruns', '允许重复运行'],
    confirmDatabase: ['I verified the deployment database', '已确认部署数据库'], maintenance: ['Isolated maintenance window confirmed', '已确认独占维护窗口']
};
for (const [name, [en, cn]] of Object.entries(labels)) {
    const label = el('label'), box = el('input'), span = el('span', en);
    box.type = 'checkbox';
    box.name = name;
    box.defaultChecked = name === 'rerun';
    span.dataset.zh = cn;
    label.append(box, span);
    $(name in riskFlags ? 'riskFlags' : 'flags').append(label);
}
const areas = [];
for (const [id, en, cn, badge] of [['current', 'Current schema', '当前结构', 'PROD'], ['target', 'Target schema', '目标结构', 'DEV']]) {
    const panel = el('section', '', 'panel'), head = el('div', '', 'row headings'), title = el('h2', en, 'grow');
    const tools = el('div', '', 'tools'), editor = el('div', '', 'editor'), gutter = el('div', '', 'gutter');
    const area = el('textarea'), file = el('input');
    area.id = id;
    area.wrap = 'off';
    area.spellcheck = false;
    area.autocomplete = 'off';
    area.placeholder = 'CREATE TABLE dbo.Customer (\n    Id int NOT NULL,\n    Name varchar(' + (id === 'current' ? 100 : 200) + ') NULL\n);';
    title.dataset.zh = cn;
    title.id = id + '-label';
    area.setAttribute('aria-labelledby', title.id);
    file.type = 'file';
    file.accept = '.sql,.txt';
    file.hidden = true;
    const load = button('Import', () => file.click()), clear = button('Clear', () => set(area, ''));
    load.dataset.zh = '导入';
    clear.dataset.zh = '清空';
    file.onchange = async () => {
        const f = file.files?.[0];
        file.value = '';
        if (!f)
            return;
        if (f.size > 8000000)
            return void ask(tr('File too large', '文件过大'));
        try {
            const data = new Uint8Array(await f.arrayBuffer());
            const enc = data[0] === 255 && data[1] === 254 ? 'utf-16le' : data[0] === 254 && data[1] === 255 ? 'utf-16be' : 'utf-8';
            const text = new TextDecoder(enc, { fatal: true }).decode(data);
            if (!area.value || await ask(tr('Replace this editor?', '替换此编辑器内容？'), tr('Replace', '替换')))
                set(area, text);
        }
        catch {
            void ask(tr('Use UTF-8 or UTF-16 with BOM', '请使用 UTF-8 或带 BOM 的 UTF-16'));
        }
    };
    const lines = () => {
        const first = Math.floor(area.scrollTop / 23), count = area.value.split('\n', first + 100).length;
        gutter.textContent = Array.from({ length: Math.min(100, count - first) }, (_, i) => first + i + 1).join('\n');
        gutter.scrollTop = area.scrollTop % 23;
    };
    area.oninput = () => {
        resetApprovals();
        field('renames').value = '';
        edited();
        lines();
    };
    area.onscroll = lines;
    lines();
    gutter.setAttribute('aria-hidden', 'true');
    tools.append(load, clear, file);
    head.append(title, el('span', badge, 'badge'), tools);
    editor.append(gutter, area);
    panel.append(head, editor);
    $('editors').append(panel);
    areas.push(area);
}
function set(a, text) { a.value = text; a.scrollTop = 0; a.dispatchEvent(new Event('input')); }
function cancel() { worker?.terminate(); worker = null; clearTimeout(timer); }
function invalidate() { cancel(); result = null; filter = ''; render(); }
form.oninput = e => {
    if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement))
        return;
    if (e.target.name === 'renames') {
        field('confirmDatabase').checked = false;
        field('maintenance').checked = false;
        field('allowRename').checked = false;
        field('referencesReviewed').checked = false;
    }
    if (result && e.target.type === 'checkbox' && !['confirmDatabase', 'maintenance'].includes(e.target.name)) {
        field('confirmDatabase').checked = false;
        field('maintenance').checked = false;
    }
    if (['database', 'schema', 'schemas', 'version', 'collation', 'scope', 'names', 'matchConstraints', 'matchIndexes', 'strictOrder', 'rerun'].includes(e.target.name))
        resetApprovals();
    edited();
};
$('settings').onclick = () => {
    $('advanced').hidden = !$('advanced').hidden;
    $('settings').setAttribute('aria-expanded', String(!$('advanced').hidden));
};
$('examples').onchange = async () => {
    const select = $('examples'), name = select.value, pair = examples[name];
    select.value = '';
    // Never restore focus to a native picker after a modal closes on mobile Safari.
    select.blur();
    if (!pair || areas.some(a => a.value) && !await ask(tr('Replace both editors and reset settings?', '替换两个编辑器并重置设置？'), tr('Load example', '加载示例'), $('run')))
        return;
    form.reset();
    areas.forEach((a, i) => set(a, pair[i]));
    example = name;
    mode = 'basic';
    tab = 'diff';
    form.requestSubmit();
};
$('reset').onclick = async () => {
    if (areas.some(a => a.value) && !await ask(tr('Clear both editors and settings?', '清空两个编辑器和设置？'), tr('Clear all', '全部清空')))
        return;
    mode = 'basic';
    tab = 'diff';
    form.reset();
    areas.forEach(a => set(a, ''));
};
function pristine() {
    return !!demoOptions[example] && areas.every((a, i) => a.value === examples[example][i]);
}
async function setup() {
    const extra = demoOptions[example];
    const permission = extra.renames ? tr('Map Name → FullName and approve renaming and reference review.', '将 Name 映射到 FullName，并模拟重命名及外部引用核查授权。') :
        extra.dependencies ? tr('Allow replacement of the default and index.', '授权重建默认约束和索引。') :
            extra.columnstore ? tr('Allow aligned columnstore creation.', '授权创建对齐的列存储索引。') : '';
    const accepted = await ask(tr('Synthetic example only · SchemaDiff_Demo\nSimulate a verified database, Latin1_General_100_BIN2, complete exports and an isolated maintenance window. No real deployment is confirmed. Edits clear this setup.', '仅限模拟示例 · SchemaDiff_Demo\n模拟确认部署库、Latin1_General_100_BIN2、完整导出和独占维护窗口。不会确认真实部署条件，编辑后立即失效。') + '\n' + permission, tr('Confirm simulation', '确认模拟'));
    if (!accepted || !pristine())
        return;
    demo = true;
    form.requestSubmit();
}
form.onsubmit = e => {
    e.preventDefault();
    invalidate();
    const data = new FormData(form);
    const version = Number(data.get('version')), names = data.get('names'), scope = data.get('scope');
    if ((version !== 2019 && version !== 2022) || (names !== 'exact' && names !== 'ascii-ci') ||
        (scope !== 'partial' && scope !== 'full'))
        return;
    const options = {
        version, scope, database: field('database').value, collation: field('collation').value,
        schema: field('schema').value, schemas: field('schemas').value.split(',').map(s => s.trim()).filter(Boolean),
        names, renames: field('renames').value, full: scope === 'full'
    };
    for (const k of Object.keys(labels))
        options[k] = field(k).checked;
    if (demo && pristine())
        Object.assign(options, demoOptions[example], {
            database: 'SchemaDiff_Demo', collation: 'Latin1_General_100_BIN2', confirmDatabase: true, maintenance: true,
            completeColumns: true, completeConstraints: true, completeIndexes: true
        });
    else
        demo = false;
    const fail = (msg) => { invalidate(); $('status').textContent = msg; };
    const job = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker = job;
    worker.onerror = () => worker === job && fail(tr('Worker error', '工作线程异常'));
    worker.onmessage = ({ data }) => {
        if (worker !== job)
            return;
        if ('error' in data)
            return fail(data.error);
        cancel();
        result = data.result;
        render();
    };
    timer = setTimeout(() => fail(tr('Comparison timed out', '比较超时')), 20000);
    worker.postMessage({ current: areas[0].value, target: areas[1].value, options });
    $('status').textContent = tr('Comparing…', '比较中…');
};
document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        form.requestSubmit();
    }
    if (e.key === 'Escape' && worker)
        invalidate();
});
const tabs = { diff: ['Differences', '差异'], migration: ['Migration SQL', '迁移 SQL'], preflight: ['Preflight', '预检查'], verify: ['Verify', '验证'], plan: ['Plan', '计划'], report: ['JSON', 'JSON'] };
const states = { added: ['Added', '新增'], modified: ['Modified', '修改'], removed: ['Removed', '移除'], unchanged: ['Unchanged', '未变化'], unknown: ['Unknown', '未知'], blocked: ['Blocked', '已阻止'] };
function jump(span) {
    if (!span)
        return;
    const area = $(span.side);
    area.focus();
    area.setSelectionRange(span.offset, span.end);
    area.scrollTop = Math.max(0, (span.line - 3) * 23);
}
function render() {
    $('out').scrollTop = 0;
    for (const id of ['summary', 'out', 'notices', 'tabs'])
        $(id).replaceChildren();
    for (const key of Object.keys(tabs))
        $('tabs').append(button(tr(...tabs[key]), () => { tab = key; render(); }, tab === key ? 'active' : ''));
    output = '';
    $('copy').textContent = tr('Copy', '复制');
    $('copy').disabled = $('download').disabled = true;
    const out = $('out'), status = $('status');
    status.className = '';
    if (!result) {
        status.textContent = '';
        out.append(el('p', tr('Paste DDL on both sides or load a synthetic example. Compare with Ctrl / ⌘ + Enter.', '粘贴 DDL 或加载模拟示例。按 Ctrl / ⌘ + Enter 比较。')));
        return;
    }
    const r = result;
    const guarded = tab === 'verify' || tab === 'preflight' || mode === 'migration';
    const blockers = (step) => guarded ? step.blockers : basicBlockers(step);
    const unchanged = !r.incomplete && !r.steps.length;
    const manual = r.steps.some(s => s.blockers.some(c => ['MANUAL_ONLY', 'RECIPE_UNAVAILABLE', 'UNSUPPORTED_CONVERSION', 'GUARDED_SHAPE'].includes(c)));
    const available = guarded ? !!r.migration : !!r.basic;
    const state = unchanged ? tr('No migration needed in scope', '当前范围无需迁移') :
        available ? (guarded ? tr('Guarded SQL available', '受保护 SQL 已就绪') : tr('Basic SQL available for review', '基础 SQL 可供审查')) :
            r.incomplete ? tr('Incomplete comparison', '比较不完整') :
                manual ? tr('Unsupported change · manual review', '不支持自动变更 · 请手动处理') :
                    guarded ? tr('Guarded SQL blocked', '受保护 SQL 已阻止') : tr('Review approval required', '需要审查授权');
    status.textContent = (demo ? tr('Simulation · SchemaDiff_Demo · ', '模拟 · SchemaDiff_Demo · ') : '') +
        (!r.incomplete && !unchanged ? tr('Compared · ', '比较完成 · ') : '') + state;
    if (available || unchanged)
        status.className = 'ok';
    for (const d of r.diagnostics) {
        const s = d.span;
        $('notices').append(button((s ? s.side + ' ' + s.line + ':' + s.column + ' · ' : '') + d.code + ' · ' + d.message + ' ' + d.remedy, () => jump(s)));
    }
    const steps = new Map(r.steps.map(s => [s.id, s]));
    const counts = { added: 0, modified: 0, removed: 0, unchanged: 0, unknown: 0, blocked: 0 };
    const blocked = (d) => steps.has(d.id) && !!blockers(steps.get(d.id)).length;
    for (const d of r.diff) {
        counts[d.status]++;
        if (blocked(d))
            counts.blocked++;
    }
    for (const key of Object.keys(states))
        $('summary').append(button(tr(...states[key]) + ' ' + counts[key], () => {
            filter = filter === key ? '' : key;
            tab = 'diff';
            render();
        }, filter === key ? 'active' : key));
    if (tab === 'diff' || tab === 'plan') {
        const groups = new Map();
        const rows = tab === 'diff' ? r.diff.filter(d => !filter || (filter === 'blocked' ? blocked(d) : d.status === filter)) : r.steps;
        for (const d of rows.slice(0, 500)) {
            const x = (d.after || d.before), p = x.path, group = p.slice(0, 2).join('.'), s = steps.get(d.id);
            if (!groups.has(group)) {
                const section = el('details');
                section.open = groups.size < 4;
                section.append(el('summary', group));
                groups.set(group, section);
                out.append(section);
            }
            const item = el('div', '', 'item');
            if ('status' in d)
                item.append(el('span', tr(...states[d.status]), d.status));
            item.append(el('b', x.kind + ' ' + (p[2] === 'anonymous' ? x.native.kind : p[3] || '')));
            for (const change of 'changes' in d ? d.changes : [])
                item.append(el('div', change.property + '   ' + JSON.stringify(change.old) + ' → ' + JSON.stringify(change.new)));
            if (s) {
                item.append(el('p', [s.feature, s.risk, ...blockers(s)].join(' · '), blockers(s).length ? 'warning' : ''));
                if (s.rename)
                    item.append(el('p', s.rename.source.join('.') + ' → ' + s.rename.destination.join('.') + ' · ' + tr('Known references', '已知引用') + ' ' + s.rename.refs.length));
                if (!s.rename && s.possibleRename)
                    item.append(el('p', tr('Possible rename from ', '可能的原名称 ') + s.possibleRename.join('.')));
                if (tab === 'plan') {
                    item.append(el('p', s.precondition + ' → ' + s.postcondition + ' ' + s.depends.join(', ')));
                    if (s.impact)
                        item.append(el('p', tr(...s.impact)));
                    if (s.groupActions?.length)
                        item.append(el('p', s.groupActions.join(' → ')));
                    if (x.refs.length)
                        item.append(el('p', tr('References', '依赖') + ' ' + x.refs.map(ref => ref.join('.')).join(', ')));
                }
            }
            groups.get(group).append(item);
        }
        if (rows.length > 500)
            out.append(el('p', tr('First 500 rows shown. Export JSON for all rows.', '显示前 500 项，完整数据见 JSON。')));
        if (!rows.length)
            out.append(el('p', tr('No matching operations', '没有匹配的操作')));
        return;
    }
    if (tab === 'migration') {
        const bar = el('div', '', 'mode');
        for (const key of ['basic', 'migration']) {
            const label = key === 'basic' ? tr('Basic SQL', '基础 SQL') : tr('Guarded SQL · Advanced', '受保护 SQL · 高级');
            const toggle = button(label, () => { mode = key; render(); $(key + '-mode').focus({ preventScroll: true }); }, mode === key ? 'active' : '');
            toggle.id = key + '-mode';
            toggle.setAttribute('aria-pressed', String(mode === key));
            bar.append(toggle);
        }
        out.append(bar);
        if (!guarded && !unchanged)
            out.append(el('p', tr('Review only. Hidden dependencies, live data and runtime feasibility are unverified. No transaction or rerun protection.', '仅供审查。未验证隐藏依赖、线上数据和运行可行性，不含事务及重复执行保护。'), 'warning'));
    }
    output = tab === 'report' ? JSON.stringify(r, null, 2) : tab === 'migration' ? r[mode] : r[tab];
    if (tab !== 'report' && unchanged) {
        out.append(el('p', state));
        return;
    }
    if (tab !== 'report') {
        const notes = new Set();
        if (!output && r.steps.length && guarded) {
            const step = r.steps[0];
            out.append(el('p', tr('Affected operation', '受影响操作') + ' · ' + (step.after || step.before).path.filter((_, i) => i !== 2).join('.') + ' · ' + step.feature +
                (r.steps.length > 1 ? ' (+' + (r.steps.length - 1) + ')' : '')));
        }
        for (const step of r.steps) {
            const codes = blockers(step);
            const x = (step.after || step.before);
            const path = x.path.filter((_, i) => i !== 2).join('.');
            const messages = codes.filter(c => !step.guardedOnly?.includes(c));
            if (step.impact && (step.risk === 'destructive' || step.groupActions?.some(x => /^(REMOVE |ADD .* WITH VALUES )/.test(x)) || x.native.columnstore || step.rename || step.feature === 'nullability'))
                notes.add(path + ' · ' + tr(...step.impact));
            if (messages.length) {
                const line = el('div', '', 'guidance');
                line.append(el('b', path + ' · ' + step.feature));
                for (const code of messages)
                    line.append(el('p', code + ' · ' + tr(...(remedies[code] ?? remedies.RECIPE_UNAVAILABLE))));
                out.append(line);
            }
        }
        for (const note of notes)
            out.append(el('p', note, 'warning'));
        if (!output) {
            if (guarded) {
                const gates = new Set(r.steps.flatMap(s => s.guardedOnly || []));
                if (gates.size) {
                    const box = el('div', '', 'guidance');
                    box.append(el('b', tr('Deployment requirements', '部署条件')));
                    for (const code of gates)
                        box.append(el('p', code + ' · ' + tr(...remedies[code])));
                    out.append(box);
                }
            }
            const actions = el('div', '', 'row');
            if (guarded && pristine() && !demo)
                actions.append(button(tr('Set up synthetic example', '配置模拟示例'), setup, 'primary'));
            actions.append(button(tr('Open comparison & safety', '打开比较与安全设置'), showSettings));
            out.append(actions);
        }
    }
    if (output) {
        out.append(el('pre', output, tab === 'migration' && !guarded ? 'review' : ''));
        $('copy').disabled = $('download').disabled = false;
    }
}
$('copy').onclick = async () => {
    try {
        await navigator.clipboard.writeText(output);
        $('copy').textContent = tr('Copied', '已复制');
    }
    catch {
        void ask(tr('Clipboard unavailable. Use Download.', '无法访问剪贴板，请下载。'));
    }
    setTimeout(() => $('copy').textContent = tr('Copy', '复制'), 1200);
};
$('download').onclick = () => {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([output], { type: 'text/plain;charset=utf-8' }));
    a.download = 'SchemaDiff-' + (demo ? 'DEMO-' : '') + (tab === 'migration' ? (mode === 'basic' ? 'basic-review' : 'guarded') : tab) + (tab === 'report' ? '.json' : '.sql');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function language() {
    root.lang = zh ? 'zh-CN' : 'en';
    $('lang').textContent = tr('中文', 'English');
    $('theme').setAttribute('aria-label', tr('Toggle theme', '切换主题'));
    for (const e of document.querySelectorAll('[data-zh]')) {
        e.dataset.en ??= e.textContent ?? '';
        e.textContent = tr(e.dataset.en, e.dataset.zh);
    }
    render();
}
$('lang').onclick = () => { zh = !zh; language(); preference('lang', root.lang); };
root.dataset.theme = preference('theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
$('theme').onclick = () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; preference('theme', root.dataset.theme); };
language();
