// 前端主入口：组装画布视图、评分/详情卡、时间轴、导演控制器、快捷键、本地持久化与独立双文件 A1 导出。
import { createTimeline } from "./timeline.js";
import { createDirector } from "./director.js";
import { inspect } from "./inspector.js";
import { readFile } from "./reader.js";
import { openGuide } from "./guide.js";
import { buildPlateFiles, exportPlate } from "../render/plate.js";
import { city } from "../render/view.js";
import { model } from "../scoring/model.js";
import { styleColor } from "../city/architecture.js";
const $ = (id) => document.getElementById(id);
const icons = {
    search: 'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    minus: 'M15 15l6 6M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6',
    plus: 'M15 15l6 6M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6M10 7v6',
    fit: 'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l9-9m-5 5V5l3-3v3h3l-3 3z',
    route: 'M7 6h10a3 3 0 1 1 0 6H7a3 3 0 1 0 0 6h10M7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M21 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 7l-2 7-6 3 2-7Z',
    layers: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
    export: 'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',
    moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 16v-4M12 8h.01',
    play: 'M6 4l13 8-13 8Z', pause: 'M6 5h3v14H6ZM15 5h3v14h-3Z', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
};
function icon(el, name) {
    el.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7" fill="' +
        (['pause'].includes(name) ? 'currentColor' : 'none') + '"><path d="' + icons[name] + '"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el => icon(el, el.dataset.icon));
let repo = '', history = [], snapshot;
let data, selected = null, rev = 'live';
let timer, tour = false, holdingZ = false;
let demoTimers = [];
const bookmarks = new Map();
const PREFS_KEY = 'vibemap.prefs.v1';
const bookmarkKey = () => (repo ? 'vibemap.bookmarks.v1:' + repo : '');
function loadPrefs() {
    try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
        if (!saved || typeof saved !== 'object')
            return;
        for (const id of ['links', 'theme', 'renderer'])
            if (saved[id] != null && $(id))
                $(id).value = saved[id];
        for (const id of ['types', 'manifestEntries', 'names', 'ambient'])
            if (typeof saved[id] === 'boolean' && $(id))
                $(id).checked = saved[id];
    }
    catch { /* 忽略不可用的本地存储 */ }
}
function savePrefs() {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify({
            links: $('links').value, theme: $('theme').value, renderer: $('renderer').value,
            types: $('types').checked, manifestEntries: $('manifestEntries').checked, names: $('names').checked, ambient: $('ambient').checked,
        }));
    }
    catch { /* 忽略隐私模式限制 */ }
}
function loadBookmarks() {
    bookmarks.clear();
    try {
        const saved = JSON.parse(localStorage.getItem(bookmarkKey()) || 'null');
        if (saved && typeof saved === 'object')
            for (const [k, v] of Object.entries(saved))
                bookmarks.set(k, v);
    }
    catch { /* 忽略损坏书签 */ }
}
function saveBookmarks() {
    try {
        if (bookmarkKey())
            localStorage.setItem(bookmarkKey(), JSON.stringify(Object.fromEntries(bookmarks)));
    }
    catch { }
}
const timeline = $('timeline');
const search = $('search');
const results = $('results');
const canvas = document.querySelector('canvas');
function note(message, duration = 2500) {
    clearTimeout(timer);
    $('notice').textContent = message;
    $('notice').hidden = !message;
    if (duration)
        timer = setTimeout(() => { $('notice').hidden = true; }, duration);
}
const map = city(canvas, {
    name: () => repo,
    backend: (name) => { $('backend').textContent = name; },
    select: manualSelect,
    file: openFile,
    zoom: (k) => { $('zoom').textContent = k + '%'; },
    tip: (f, x, y) => {
        const tip = $('tip');
        tip.hidden = !f || holdingZ || $('loupe').checked;
        if (tip.hidden)
            return;
        tip.textContent = f.path + '\n' + f.language + ' · ' + f.loc + ' 行 · 复杂度 ' + f.complexity;
        tip.style.left = Math.min(x + 15, innerWidth - tip.offsetWidth - 10) + 'px';
        tip.style.top = Math.min(y + 16, innerHeight - tip.offsetHeight - 10) + 'px';
    },
});
function openFile(path, diff = false, line = 0) {
    pause();
    if (tour || $('track').classList.contains('active'))
        manual();
    readFile(path, diff, line, rev);
}
function cards() {
    if (!data)
        return;
    $('score').hidden = !data.buildings.length;
    inspect({ data, selected, select: manualSelect, openFile, repo });
    $('cut').disabled = !selected;
    $('height').textContent = selected ? $('cut').value + '%' : '请先选楼';
}
function manualSelect(id, fly = false) {
    manual();
    select(id, fly);
}
function select(id, fly = false) {
    if (!data)
        return;
    selected = id;
    $('cut').value = 100;
    map.configure({ cut: 1 });
    map.choose(id);
    if (fly && id)
        map.focus(id);
    cards();
}
function rebuild() {
    if (!snapshot)
        return;
    const i = history.findIndex(h => h.rev === rev);
    data = model({ ...snapshot, name: repo }, i < 0 ? history : history.slice(0, i + 1), $('types').checked, { manifestEntries: $('manifestEntries').checked });
    if (!data.buildings.some(b => b.id === selected))
        selected = null;
    map.set(data, selected);
    cards();
    $('stats').textContent = data.buildings.length + ' 个模块 · ' + snapshot.files.length + ' 个文件 · ' +
        data.edgeCount + ' 条文件依赖 · ' + history.reduce((n, h) => n + (h.count || 1), 0) +
        ' 次提交 · ' + history.length + ' 帧 · 跳过 ' + (snapshot.skipped ?? 0) + ' 项';
    if (!data.buildings.length)
        note('当前版本没有可分析的源文件', 0);
    if (document.activeElement === search)
        matches();
}
async function get(path) {
    const r = await fetch('/api/' + path, { headers: { 'X-VibeMap': 'local' } });
    const body = await r.json();
    if (!r.ok)
        throw Error(body.error || '无法读取仓库');
    return body;
}
const { pause, goLive, stepHistory, isLive, receive, disconnect, refresh } = createTimeline({
    $, get, icon, note, map, manual: () => manual(), activity: msg => activity(msg),
    onChange(id) {
        director.track(id);
    },
    onTimelineState(state) {
        map.timelineState?.(state);
    },
    applyFrame(frame, target, h) {
        if (h) {
            const changedRepo = h.name !== repo;
            history = h.history;
            repo = h.name;
            document.title = repo + ' · VibeMap';
            $('repo').textContent = h.label || repo;
            $('repo').title = h.label || repo;
            if (changedRepo)
                loadBookmarks();
        }
        rev = target;
        snapshot = frame;
        rebuild();
    },
});
function setSwitch(id, on) {
    $(id).classList.toggle('active', on);
    $(id).setAttribute('aria-checked', String(on));
}
const director = createDirector({
    map, live: () => isLive() && !document.querySelector('dialog[open]'),
    focus(id) {
        if (!data?.buildings.some(b => b.id === id))
            return false;
        select(id, true);
    },
    state({ follow, tour: active }) {
        tour = active;
        setSwitch('tour', active);
        setSwitch('track', follow === 'on');
        $('track').classList.toggle('paused', follow === 'paused');
        $('track').title = follow === 'paused' ? '跟随已暂停，按 F 恢复' : follow === 'on' ? '停止跟随 AI (F)' : '跟随 AI (F)';
        $('follow').checked = follow === 'on';
        $('follow').indeterminate = follow === 'paused';
    },
});
function manual() { director.manual(); }
function activity(msg) {
    const kind = msg.kind || msg.action;
    const name = { read: '读取', search: '搜索', write: '写入', command: '命令', agent: '代理', edit: '编辑' }[kind] || '活动';
    const id = map.event({ ...msg, kind, action: name });
    director.track(id);
    note(name + ' · ' + msg.path, 1800);
}
function follow() {
    if (!isLive()) {
        // 若当前在历史帧或正在播放进度条，点击「跟随 AI」时立刻停止进度条、切回实时工作区并开启跟随。
        goLive();
        director.enableFollow();
        note('已切回实时并开启跟随 AI');
        return;
    }
    director.toggleFollow();
}
function loupe(on) {
    holdingZ = on;
    $('tip').hidden = true;
    map.configure({ loupe: on || $('loupe').checked, zMode: on });
}
$('tour').onclick = () => { menu(); pause(); director.toggleTour(); };
canvas.addEventListener('pointerdown', manual);
canvas.addEventListener('wheel', manual, { passive: true });
$('home').onclick = () => { menu(); manualSelect(null); map.home(); };
$('zoom').onclick = () => $('home').click();
$('zoom').oncontextmenu = e => { e.preventDefault(); menu('tools'); };
$('plus').onclick = () => { manual(); map.zoom(1.25); };
$('minus').onclick = () => { manual(); map.zoom(.8); };
$('rotate').onclick = () => { manual(); map.rotate(Math.PI / 4); };
$('about').onclick = () => {
    menu();
    openGuide({ data, theme: currentTheme(), repo, statsText: $('stats')?.textContent || '' });
};
function stopDemoVfx() {
    for (const t of demoTimers)
        clearTimeout(t);
    demoTimers = [];
}
$('demoVfx').onclick = () => {
    menu();
    stopDemoVfx();
    if (!data?.buildings?.length)
        return note('请先加载代码地图');
    const picks = data.buildings.slice().sort((a, b) => b.loc - a.loc).slice(0, 5);
    const pathOf = (b) => b?.files?.[0]?.path || b?.id;
    const script = [
        { delay: 0, kind: 'search', agent: 'agent-a', path: pathOf(picks[0]) },
        { delay: 550, kind: 'read', agent: 'agent-a', path: pathOf(picks[1] || picks[0]) },
        { delay: 1150, kind: 'edit', agent: 'agent-a', path: pathOf(picks[2] || picks[0]) },
        { delay: 1650, kind: 'read', agent: 'agent-b', path: pathOf(picks[3] || picks[0]) },
        { delay: 2200, kind: 'command', agent: 'agent-b', path: pathOf(picks[4] || picks[1] || picks[0]) },
        { delay: 2800, kind: 'edit', agent: 'agent-a', path: pathOf(picks[2] || picks[0]) },
        { delay: 3350, kind: 'agent', agent: 'agent-b', path: pathOf(picks[0]) },
    ];
    for (const step of script) {
        demoTimers.push(setTimeout(() => {
            if (!isLive())
                return;
            activity({ action: step.kind, kind: step.kind, agent: step.agent, path: step.path });
        }, step.delay));
    }
};
$('links').onchange = (e) => { map.configure({ links: e.target.value }); savePrefs(); };
$('names').onchange = (e) => { map.configure({ names: e.target.checked }); savePrefs(); };
$('ambient').onchange = (e) => { map.configure({ ambient: e.target.checked }); savePrefs(); };
$('loupe').onchange = () => loupe(holdingZ);
function currentTheme() {
    const mode = $('theme').value;
    return mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
}
function applyTheme(persist = true) {
    const dark = currentTheme() === 'dark';
    document.body.classList.toggle('dark', dark);
    map.configure({ theme: dark ? 'dark' : 'light' });
    const btn = $('themeToggle');
    if (btn) {
        icon(btn, dark ? 'sun' : 'moon');
        btn.setAttribute('aria-pressed', String(dark));
        btn.title = dark ? '切换为浅色 · Archival Rag (D)' : '切换为深色 · Deep Cyanotype (D)';
    }
    if (persist)
        savePrefs();
}
function toggleTheme() {
    $('theme').value = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(true);
    note(currentTheme() === 'dark' ? '已切换至深色蓝图 · Deep Cyanotype' : '已切换至浅色纸纹 · Archival Rag', 1600);
}
$('theme').onchange = () => applyTheme(true);
$('themeToggle').onclick = () => { menu(); toggleTheme(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ($('theme').value === 'auto')
    applyTheme(false); });
$('renderer').onchange = (e) => { map.configure({ renderer: e.target.value }); savePrefs(); };
$('track').onclick = follow;
$('follow').onchange = follow;
$('types').onchange = () => { savePrefs(); rebuild(); };
$('manifestEntries').onchange = () => { savePrefs(); rebuild(); };
loadPrefs();
map.configure({ links: $('links').value, names: $('names').checked, ambient: $('ambient').checked, renderer: $('renderer').value });
applyTheme(false);
$('cut').oninput = (e) => {
    $('height').textContent = e.target.value + '%';
    map.configure({ cut: e.target.value / 100 });
};
function menu(id) {
    document.querySelectorAll('[data-menu]').forEach(el => {
        const section = $(el.dataset.menu);
        section.hidden = section.id !== id || !section.hidden;
        el.classList.toggle('active', !section.hidden);
    });
}
document.querySelectorAll('[data-menu]:not(#zoom)').forEach(el => { el.onclick = () => menu(el.dataset.menu); });
document.addEventListener('pointerdown', e => {
    const target = e.target;
    if (!target.closest('.menu,[data-menu]'))
        menu();
    if (!target.closest('#searchbox'))
        results.hidden = true;
});
function matches() {
    const q = search.value.toLowerCase().trim();
    results.replaceChildren();
    results.hidden = !data;
    if (!data || !snapshot)
        return;
    function add(text, fn) {
        const button = document.createElement('button');
        button.textContent = text;
        button.onclick = () => { manual(); results.hidden = true; search.blur(); menu(); fn(); };
        results.append(button);
    }
    for (const b of data.buildings.filter(b => b.id.toLowerCase().includes(q)).slice(0, 30))
        add((b.id === '.' ? repo : b.id) + '  ·  ' + b.files.length + 'F', () => select(b.id, true));
    if (q)
        for (const f of snapshot.files.filter(f => f.path.toLowerCase().includes(q)).slice(0, 60)) {
            add(f.path, () => { select(data.byPath.get(f.path) || null, true); openFile(f.path); });
        }
    if (!results.childNodes.length)
        results.textContent = '没有匹配的模块或文件';
}
search.onfocus = search.oninput = matches;
search.onkeydown = e => {
    if (e.key === 'Enter')
        results.querySelector('button')?.click();
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        results.querySelector('button')?.focus();
    }
};
results.onkeydown = e => {
    const target = e.target;
    if (e.key === 'ArrowDown')
        target.nextElementSibling?.focus();
    if (e.key === 'ArrowUp')
        (target.previousElementSibling || search).focus();
};
const panKeys = { w: [0, 36], a: [36, 0], s: [0, -36], d: [-36, 0] };
document.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]'))
        return;
    const key = e.key.toLowerCase();
    const target = e.target;
    if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        if ($('tools').hidden)
            menu('tools');
        search.focus();
        search.select();
        matches();
        return;
    }
    if (key === 'escape') {
        if (!results.hidden || document.querySelector('.menu:not([hidden])')) {
            results.hidden = true;
            menu();
            search.blur();
        }
        else if (holdingZ)
            loupe(false);
        else if (tour)
            manual();
        else
            manualSelect(null);
        return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || (target !== timeline && target.closest('input,select,textarea,[contenteditable],#results')))
        return;
    if (key === 'arrowleft' || key === 'arrowright') {
        e.preventDefault();
        stepHistory(key === 'arrowleft' ? -1 : 1);
        return;
    }
    if (key === ' ') {
        if (target.closest('button') && target.matches(':focus-visible'))
            return;
        e.preventDefault();
        if (!e.repeat)
            map.configure({ space: true });
        return;
    }
    if (key === 'enter' && holdingZ) {
        e.preventDefault();
        manual();
        loupe(false);
        map.zoomHere();
        return;
    }
    if (key in panKeys) {
        e.preventDefault();
        manual();
        map.pan(...panKeys[key]);
        return;
    }
    if (key === '+' || key === '=')
        return $('plus').click();
    if (key === '-')
        return $('minus').click();
    if (e.repeat)
        return;
    const slot = /^Digit[1-4]$/.test(e.code) ? e.code.at(-1) : key;
    if (/^[1-4]$/.test(slot) && data?.buildings.length) {
        e.preventDefault();
        if (e.shiftKey) {
            bookmarks.set(slot, map.pose());
            saveBookmarks();
            note('已保存视角 ' + slot);
        }
        else if (bookmarks.has(slot)) {
            manual();
            map.goTo(bookmarks.get(slot));
            note('视角 ' + slot);
        }
        else
            note('视角 ' + slot + ' 为空，按 Shift + ' + slot + ' 保存');
        return;
    }
    if (key === 'f')
        follow();
    if (key === 't')
        $('tour').click();
    if (key === 'r' && e.shiftKey)
        $('rotate').click();
    else if (key === '0' || key === 'r')
        $('home').click();
    if (key === 'z')
        loupe(true);
    if (key === 'l')
        $('loupe').click();
    if (key === 'd')
        toggleTheme();
    if (key === 'e')
        $('export').click();
    if (e.key === '?') {
        e.preventDefault();
        $('about').click();
    }
});
document.addEventListener('keyup', e => {
    if (e.key === ' ')
        map.configure({ space: false });
    if (e.key.toLowerCase() === 'z' && holdingZ)
        loupe(false);
});
window.addEventListener('blur', () => {
    map.configure({ space: false });
    if (holdingZ)
        loupe(false);
});
function download(blob, ext, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename || repo + '-' + rev.slice(0, 7) + '.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function plateOptions() {
    const theme = currentTheme();
    const counts = new Map();
    for (const b of data?.buildings || [])
        counts.set(b.language, (counts.get(b.language) || 0) + 1);
    const legend = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([language, count]) => ({ language, count, color: styleColor(language, theme) }));
    return {
        repo, rev, theme, score: data?.score, legend,
        stats: { buildings: data?.buildings.length || 0, files: snapshot?.files?.length || 0, cycles: data?.cycles || 0 },
    };
}
function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}
$('export').oncontextmenu = e => { e.preventDefault(); menu('save'); };
// 默认优先通过本地服务直接将独立 A1 SVG 与 PDF 落盘到磁盘（对应原版 export_a1_plates），
// 若服务端不可用则自动降级为浏览器下载 A1 ZIP。
$('export').onclick = async () => {
    menu();
    if (!data?.buildings.length)
        return note('请先加载代码地图');
    const button = $('export');
    button.disabled = true;
    const prefix = (repo + '-' + rev.slice(0, 7)).replace(/[^\w.-]+/g, '_');
    note('正在生成独立 A1 图纸（SVG + PDF）…', 0);
    try {
        const opts = plateOptions();
        const { svgText, pdfBytes } = await buildPlateFiles(map.vector(), opts);
        const resp = await fetch('/api/export-plates', {
            method: 'POST',
            headers: { 'X-VibeMap': 'local', 'Content-Type': 'application/json' },
            body: JSON.stringify({ prefix, svg: svgText, pdfBase64: bytesToBase64(pdfBytes) }),
        });
        if (resp.ok) {
            const saved = await resp.json();
            note('已导出双文件至 ' + saved.dir + '（SVG + PDF）', 4200);
        }
        else {
            const blob = await exportPlate(map.vector(), opts);
            download(blob, 'zip', prefix + '-A1.zip');
            note('已生成 A1 图纸包 · SVG + PDF');
        }
    }
    catch (error) {
        note('导出失败 · ' + error.message);
    }
    finally {
        button.disabled = false;
    }
};
const vector = () => new Blob([map.vector()], { type: 'image/svg+xml;charset=utf-8' });
$('svg').onclick = () => { menu(); download(vector(), 'svg'); };
$('png').onclick = () => { menu(); canvas.toBlob(b => { if (b)
    download(b, 'png'); }); };
if ($('zip'))
    $('zip').onclick = async () => {
        menu();
        if (!data?.buildings.length)
            return note('请先加载代码地图');
        const blob = await exportPlate(map.vector(), plateOptions());
        download(blob, 'zip', repo + '-' + rev.slice(0, 7) + '-A1.zip');
        note('已下载 A1 图纸包 · ZIP');
    };
$('pdf').onclick = async () => {
    menu();
    const img = new Image();
    img.src = URL.createObjectURL(vector());
    try {
        await img.decode();
        $('print').replaceChildren(img);
        window.print();
    }
    catch {
        note('打印预览加载失败，请先导出 SVG');
    }
    finally {
        URL.revokeObjectURL(img.src);
    }
};
const events = new EventSource('/api/events');
events.onerror = disconnect;
events.onmessage = e => receive(JSON.parse(e.data));
refresh();
