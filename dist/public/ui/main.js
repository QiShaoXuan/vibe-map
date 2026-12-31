// 前端主入口：组装画布视图、评分/详情卡、时间轴、导演控制器、快捷键、本地持久化与独立双文件 A1 导出。
import { createTimeline } from "./timeline.js";
import { createDirector } from "./director.js";
import { inspect } from "./inspector.js";
import { readFile } from "./reader.js";
import { openGuide } from "./guide.js";
import { applyStaticDomI18n, getLocale, resolveLocale, setLocale, t } from "./i18n.js";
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
const PREFS_KEY = 'vibemap.prefs.v1';
const panKeys = { w: [0, 36], a: [36, 0], s: [0, -36], d: [-36, 0] };
function icon(el, name) {
    el.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7" fill="' +
        (name === 'pause' ? 'currentColor' : 'none') + '"><path d="' + icons[name] + '"/></svg>';
}
function bytesToBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
}
function loadPrefs() {
    try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
        if (!saved || typeof saved !== 'object')
            return;
        for (const id of ['links', 'theme', 'lang', 'renderer'])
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
            links: $('links').value, theme: $('theme').value, lang: $('lang')?.value || 'auto', renderer: $('renderer').value,
            types: $('types').checked, manifestEntries: $('manifestEntries').checked, names: $('names').checked, ambient: $('ambient').checked,
        }));
    }
    catch { /* 忽略隐私模式限制 */ }
}
function setSwitch(id, on) {
    $(id).classList.toggle('active', on);
    $(id).setAttribute('aria-checked', String(on));
}
function menu(id) {
    document.querySelectorAll('[data-menu]').forEach(el => {
        const section = $(el.dataset.menu);
        section.hidden = section.id !== id || !section.hidden;
        el.classList.toggle('active', !section.hidden);
    });
}
async function fetchApi(path) {
    const r = await fetch('/api/' + path, { headers: { 'X-VibeMap': 'local' } });
    const body = await r.json();
    if (!r.ok)
        throw Error(body.error || t('readRepoFailed'));
    return body;
}
function currentTheme() {
    const mode = $('theme').value;
    return mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
}
function note(app, message, duration = 2500) {
    clearTimeout(app.timer);
    $('notice').textContent = message;
    $('notice').hidden = !message;
    if (duration)
        app.timer = setTimeout(() => { $('notice').hidden = true; }, duration);
}
function loadBookmarks(app) {
    app.bookmarks.clear();
    try {
        const saved = JSON.parse(localStorage.getItem(app.repo ? 'vibemap.bookmarks.v1:' + app.repo : '') || 'null');
        if (saved && typeof saved === 'object')
            for (const [k, v] of Object.entries(saved))
                app.bookmarks.set(k, v);
    }
    catch { /* 忽略损坏书签 */ }
}
function saveBookmarks(app) {
    try {
        if (app.repo)
            localStorage.setItem('vibemap.bookmarks.v1:' + app.repo, JSON.stringify(Object.fromEntries(app.bookmarks)));
    }
    catch { }
}
function openFile(app, path, diff = false, line = 0) {
    app.tl.pause();
    if (app.tour || $('track').classList.contains('active'))
        app.director.manual();
    readFile(path, diff, line, app.rev);
}
function renderCards(app) {
    if (!app.data)
        return;
    $('score').hidden = !app.data.buildings.length;
    inspect({ data: app.data, selected: app.selected, select: (id, fly) => manualSelect(app, id, fly), openFile: (p, d, l) => openFile(app, p, d, l), repo: app.repo });
    $('cut').disabled = !app.selected;
    $('height').textContent = app.selected ? $('cut').value + '%' : t('selectBuildingFirst');
}
function selectBuilding(app, id, fly = false) {
    if (!app.data)
        return;
    app.selected = id;
    $('cut').value = 100;
    app.map.configure({ cut: 1 });
    app.map.choose(id);
    if (fly && id)
        app.map.focus(id);
    renderCards(app);
}
function manualSelect(app, id, fly = false) {
    app.director.manual();
    selectBuilding(app, id, fly);
}
function renderSearchMatches(app) {
    const q = app.search.value.toLowerCase().trim();
    app.results.replaceChildren();
    app.results.hidden = !app.data;
    if (!app.data || !app.snapshot)
        return;
    const add = (text, fn) => {
        const button = document.createElement('button');
        button.textContent = text;
        button.onclick = () => { app.director.manual(); app.results.hidden = true; app.search.blur(); menu(); fn(); };
        app.results.append(button);
    };
    for (const b of app.data.buildings.filter(b => b.id.toLowerCase().includes(q)).slice(0, 30)) {
        add((b.id === '.' ? app.repo : b.id) + '  ·  ' + b.files.length + 'F', () => selectBuilding(app, b.id, true));
    }
    if (q)
        for (const f of app.snapshot.files.filter(f => f.path.toLowerCase().includes(q)).slice(0, 60)) {
            add(f.path, () => { selectBuilding(app, app.data.byPath.get(f.path) || null, true); openFile(app, f.path); });
        }
    if (!app.results.childNodes.length)
        app.results.textContent = t('noSearchMatch');
}
function updateStatsBar(app) {
    if (!app.data || !app.snapshot)
        return;
    $('stats').textContent = t('statsBar', {
        b: app.data.buildings.length, f: app.snapshot.files.length, e: app.data.edgeCount,
        c: app.history.reduce((n, h) => n + (h.count || 1), 0), fr: app.history.length, s: app.snapshot.skipped ?? 0,
    });
}
function rebuildModel(app) {
    if (!app.snapshot)
        return;
    const i = app.history.findIndex(h => h.rev === app.rev);
    app.data = model({ ...app.snapshot, name: app.repo }, i < 0 ? app.history : app.history.slice(0, i + 1), $('types').checked, { manifestEntries: $('manifestEntries').checked });
    if (!app.data.buildings.some(b => b.id === app.selected))
        app.selected = null;
    app.map.set(app.data, app.selected);
    renderCards(app);
    updateStatsBar(app);
    if (!app.data.buildings.length)
        note(app, t('noSourceFiles'), 0);
    if (document.activeElement === app.search)
        renderSearchMatches(app);
}
function handleActivity(app, msg) {
    const kind = msg.kind || msg.action;
    const keyMap = { read: 'actRead', search: 'actSearch', write: 'actWrite', command: 'actCommand', agent: 'actAgent', edit: 'actEdit' };
    const name = t(keyMap[kind] || 'actDefault');
    const id = app.map.event({ ...msg, kind, action: name });
    app.director.track(id);
    note(app, name + ' · ' + msg.path, 1800);
}
function toggleFollow(app) {
    if (!app.tl.isLive()) {
        app.tl.goLive();
        app.director.enableFollow();
        note(app, t('switchedLiveFollow'));
        return;
    }
    app.director.toggleFollow();
}
function setLoupe(app, on) {
    app.holdingZ = on;
    $('tip').hidden = true;
    app.map.configure({ loupe: on || $('loupe').checked, zMode: on });
}
function applyTheme(app, persist = true) {
    const dark = currentTheme() === 'dark';
    document.body.classList.toggle('dark', dark);
    app.map.configure({ theme: dark ? 'dark' : 'light' });
    const btn = $('themeToggle');
    if (btn) {
        icon(btn, dark ? 'sun' : 'moon');
        btn.setAttribute('aria-pressed', String(dark));
        btn.title = t(dark ? 'themeToLight' : 'themeToDark');
    }
    if (persist)
        savePrefs();
}
function toggleTheme(app) {
    $('theme').value = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(app, true);
    note(app, t(currentTheme() === 'dark' ? 'switchedDark' : 'switchedLight'), 1600);
}
function syncFollowTitle() {
    const track = $('track');
    if (!track)
        return;
    track.title = track.classList.contains('paused') ? t('followPaused') : track.classList.contains('active') ? t('followOn') : t('followOff');
}
function applyLanguage(app, persist = true) {
    setLocale(resolveLocale($('lang')?.value || 'auto'));
    applyStaticDomI18n();
    if (!app.repo) {
        document.title = t('pageTitle');
        $('repo').textContent = t('loading');
    }
    syncFollowTitle();
    applyTheme(app, false);
    app.tl?.refreshLabels?.();
    renderCards(app);
    updateStatsBar(app);
    if (persist)
        savePrefs();
}
function toggleLanguage(app) {
    $('lang').value = getLocale() === 'zh' ? 'en' : 'zh';
    applyLanguage(app, true);
    note(app, t('switchedLang'), 1600);
}
function runDemoVfx(app) {
    menu();
    for (const tmr of app.demoTimers)
        clearTimeout(tmr);
    app.demoTimers = [];
    if (!app.data?.buildings?.length)
        return note(app, t('loadMapFirst'));
    const picks = app.data.buildings.slice().sort((a, b) => b.loc - a.loc).slice(0, 5);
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
        app.demoTimers.push(setTimeout(() => {
            if (app.tl.isLive())
                handleActivity(app, { action: step.kind, kind: step.kind, agent: step.agent, path: step.path });
        }, step.delay));
    }
}
function buildPlateOptions(app) {
    const theme = currentTheme();
    const counts = new Map();
    for (const b of app.data?.buildings || [])
        counts.set(b.language, (counts.get(b.language) || 0) + 1);
    const legend = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([language, count]) => ({ language, count, color: styleColor(language, theme) }));
    return {
        repo: app.repo, rev: app.rev, theme, score: app.data?.score, legend,
        stats: { buildings: app.data?.buildings.length || 0, files: app.snapshot?.files?.length || 0, cycles: app.data?.cycles || 0 },
    };
}
function downloadBlob(app, blob, ext, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename || app.repo + '-' + app.rev.slice(0, 7) + '.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function handleExportPlates(app) {
    menu();
    if (!app.data?.buildings.length)
        return note(app, t('loadMapFirst'));
    const button = $('export');
    button.disabled = true;
    const prefix = (app.repo + '-' + app.rev.slice(0, 7)).replace(/[^\w.-]+/g, '_');
    note(app, t('exportingPlates'), 0);
    try {
        const opts = buildPlateOptions(app);
        const { svgText, pdfBytes } = await buildPlateFiles(app.map.vector(), opts);
        const resp = await fetch('/api/export-plates', {
            method: 'POST',
            headers: { 'X-VibeMap': 'local', 'Content-Type': 'application/json' },
            body: JSON.stringify({ prefix, svg: svgText, pdfBase64: bytesToBase64(pdfBytes) }),
        });
        if (resp.ok) {
            const saved = await resp.json();
            note(app, t('exportedDual', { dir: saved.dir }), 4200);
        }
        else {
            downloadBlob(app, await exportPlate(app.map.vector(), opts), 'zip', prefix + '-A1.zip');
            note(app, t('exportedZip'));
        }
    }
    catch (error) {
        note(app, t('exportFailed', { msg: error.message }));
    }
    finally {
        button.disabled = false;
    }
}
function handleBookmarkKey(app, e, slot) {
    e.preventDefault();
    if (e.shiftKey) {
        app.bookmarks.set(slot, app.map.pose());
        saveBookmarks(app);
        note(app, t('bookmarkSaved', { slot }));
    }
    else if (app.bookmarks.has(slot)) {
        app.director.manual();
        app.map.goTo(app.bookmarks.get(slot));
        note(app, t('bookmarkLoaded', { slot }));
    }
    else
        note(app, t('bookmarkEmpty', { slot }));
}
function handleEscapeKey(app) {
    if (!app.results.hidden || document.querySelector('.menu:not([hidden])')) {
        app.results.hidden = true;
        menu();
        app.search.blur();
    }
    else if (app.holdingZ)
        setLoupe(app, false);
    else if (app.tour)
        app.director.manual();
    else
        manualSelect(app, null);
}
function handleSingleShotKey(app, e, key) {
    const slot = /^Digit[1-4]$/.test(e.code) ? e.code.at(-1) : key;
    if (/^[1-4]$/.test(slot) && app.data?.buildings.length)
        return handleBookmarkKey(app, e, slot);
    if (key === 'r' && e.shiftKey)
        return $('rotate').click();
    if (e.key === '?') {
        e.preventDefault();
        return $('about').click();
    }
    const actions = {
        f: () => toggleFollow(app),
        t: () => $('tour').click(),
        '0': () => $('home').click(),
        r: () => $('home').click(),
        z: () => setLoupe(app, true),
        l: () => $('loupe').click(),
        d: () => toggleTheme(app),
        e: () => $('export').click(),
    };
    actions[key]?.();
}
function handleGlobalKeydown(app, e) {
    if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]'))
        return;
    const key = e.key.toLowerCase(), target = e.target;
    if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        if ($('tools').hidden)
            menu('tools');
        app.search.focus();
        app.search.select();
        renderSearchMatches(app);
        return;
    }
    if (key === 'escape')
        return handleEscapeKey(app);
    if (e.ctrlKey || e.metaKey || e.altKey || (target !== app.timeline && target.closest('input,select,textarea,[contenteditable],#results')))
        return;
    if (key === 'arrowleft' || key === 'arrowright') {
        e.preventDefault();
        app.tl.stepHistory(key === 'arrowleft' ? -1 : 1);
        return;
    }
    if (key === ' ') {
        if (target.closest('button') && target.matches(':focus-visible'))
            return;
        e.preventDefault();
        if (!e.repeat)
            app.map.configure({ space: true });
        return;
    }
    if (key === 'enter' && app.holdingZ) {
        e.preventDefault();
        app.director.manual();
        setLoupe(app, false);
        app.map.zoomHere();
        return;
    }
    if (key in panKeys) {
        e.preventDefault();
        app.director.manual();
        app.map.pan(...panKeys[key]);
        return;
    }
    if (key === '+' || key === '=')
        return $('plus').click();
    if (key === '-')
        return $('minus').click();
    if (!e.repeat)
        handleSingleShotKey(app, e, key);
}
function wireToolbarAndMenus(app) {
    $('tour').onclick = () => { menu(); app.tl.pause(); app.director.toggleTour(); };
    app.canvas.addEventListener('pointerdown', () => app.director.manual());
    app.canvas.addEventListener('wheel', () => app.director.manual(), { passive: true });
    $('home').onclick = () => { menu(); manualSelect(app, null); app.map.home(); };
    $('zoom').onclick = () => $('home').click();
    $('zoom').oncontextmenu = e => { e.preventDefault(); menu('tools'); };
    $('plus').onclick = () => { app.director.manual(); app.map.zoom(1.25); };
    $('minus').onclick = () => { app.director.manual(); app.map.zoom(.8); };
    $('rotate').onclick = () => { app.director.manual(); app.map.rotate(Math.PI / 4); };
    $('about').onclick = () => { menu(); openGuide({ data: app.data, theme: currentTheme(), repo: app.repo, statsText: $('stats')?.textContent || '' }); };
    $('demoVfx').onclick = () => runDemoVfx(app);
    $('links').onchange = (e) => { app.map.configure({ links: e.target.value }); savePrefs(); };
    $('names').onchange = (e) => { app.map.configure({ names: e.target.checked }); savePrefs(); };
    $('ambient').onchange = (e) => { app.map.configure({ ambient: e.target.checked }); savePrefs(); };
    $('loupe').onchange = () => setLoupe(app, app.holdingZ);
    $('theme').onchange = () => applyTheme(app, true);
    $('themeToggle').onclick = () => { menu(); toggleTheme(app); };
    if ($('lang'))
        $('lang').onchange = () => applyLanguage(app, true);
    if ($('langToggle'))
        $('langToggle').onclick = () => { menu(); toggleLanguage(app); };
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ($('theme').value === 'auto')
        applyTheme(app, false); });
    $('renderer').onchange = (e) => { app.map.configure({ renderer: e.target.value }); savePrefs(); };
    $('track').onclick = () => toggleFollow(app);
    $('follow').onchange = () => toggleFollow(app);
    $('types').onchange = () => { savePrefs(); rebuildModel(app); };
    $('manifestEntries').onchange = () => { savePrefs(); rebuildModel(app); };
    $('cut').oninput = (e) => { $('height').textContent = e.target.value + '%'; app.map.configure({ cut: e.target.value / 100 }); };
    document.querySelectorAll('[data-menu]:not(#zoom)').forEach(el => { el.onclick = () => menu(el.dataset.menu); });
    document.addEventListener('pointerdown', e => {
        const target = e.target;
        if (!target.closest('.menu,[data-menu]'))
            menu();
        if (!target.closest('#searchbox'))
            app.results.hidden = true;
    });
}
function wireSearchAndExports(app) {
    app.search.onfocus = app.search.oninput = () => renderSearchMatches(app);
    app.search.onkeydown = e => {
        if (e.key === 'Enter')
            app.results.querySelector('button')?.click();
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            app.results.querySelector('button')?.focus();
        }
    };
    app.results.onkeydown = e => {
        const target = e.target;
        if (e.key === 'ArrowDown')
            target.nextElementSibling?.focus();
        if (e.key === 'ArrowUp')
            (target.previousElementSibling || app.search).focus();
    };
    document.addEventListener('keydown', e => handleGlobalKeydown(app, e));
    document.addEventListener('keyup', e => {
        if (e.key === ' ')
            app.map.configure({ space: false });
        if (e.key.toLowerCase() === 'z' && app.holdingZ)
            setLoupe(app, false);
    });
    window.addEventListener('blur', () => { app.map.configure({ space: false }); if (app.holdingZ)
        setLoupe(app, false); });
    $('export').oncontextmenu = e => { e.preventDefault(); menu('save'); };
    $('export').onclick = () => handleExportPlates(app);
    const vector = () => new Blob([app.map.vector()], { type: 'image/svg+xml;charset=utf-8' });
    $('svg').onclick = () => { menu(); downloadBlob(app, vector(), 'svg'); };
    $('png').onclick = () => { menu(); app.canvas.toBlob(b => { if (b)
        downloadBlob(app, b, 'png'); }); };
    if ($('zip'))
        $('zip').onclick = async () => {
            menu();
            if (!app.data?.buildings.length)
                return note(app, t('loadMapFirst'));
            downloadBlob(app, await exportPlate(app.map.vector(), buildPlateOptions(app)), 'zip', app.repo + '-' + app.rev.slice(0, 7) + '-A1.zip');
            note(app, t('downloadedZip'));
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
            note(app, t('printFailed'));
        }
        finally {
            URL.revokeObjectURL(img.src);
        }
    };
}
function bootstrap() {
    document.querySelectorAll('[data-icon]').forEach(el => icon(el, el.dataset.icon));
    const app = {
        repo: '', history: [], selected: null, rev: 'live', timer: null, tour: false, holdingZ: false,
        demoTimers: [], bookmarks: new Map(),
        timeline: $('timeline'), search: $('search'),
        results: $('results'), canvas: document.querySelector('canvas'),
        map: null, director: null, tl: null,
    };
    app.map = city(app.canvas, {
        name: () => app.repo,
        backend: (name) => { $('backend').textContent = name; },
        select: (id, fly) => manualSelect(app, id, fly),
        file: (p, d, l) => openFile(app, p, d, l),
        zoom: (k) => { $('zoom').textContent = k + '%'; },
        tip: (f, x, y) => {
            const tip = $('tip');
            tip.hidden = !f || app.holdingZ || $('loupe').checked;
            if (tip.hidden)
                return;
            tip.textContent = f.path + '\n' + t('tipDetail', { lang: f.language, loc: f.loc, cog: f.complexity });
            tip.style.left = Math.min(x + 15, innerWidth - tip.offsetWidth - 10) + 'px';
            tip.style.top = Math.min(y + 16, innerHeight - tip.offsetHeight - 10) + 'px';
        },
    });
    app.tl = createTimeline({
        $, get: fetchApi, icon, note: (m, d) => note(app, m, d), map: app.map, manual: () => app.director.manual(),
        activity: msg => handleActivity(app, msg),
        onChange: id => app.director.track(id),
        onTimelineState: state => app.map.timelineState?.(state),
        applyFrame(frame, target, h) {
            if (h) {
                const changedRepo = h.name !== app.repo;
                app.history = h.history;
                app.repo = h.name;
                document.title = app.repo + ' · VibeMap';
                $('repo').textContent = h.label || app.repo;
                $('repo').title = h.label || app.repo;
                if (changedRepo)
                    loadBookmarks(app);
            }
            app.rev = target;
            app.snapshot = frame;
            rebuildModel(app);
        },
    });
    app.director = createDirector({
        map: app.map, live: () => app.tl.isLive() && !document.querySelector('dialog[open]'),
        focus(id) { if (!app.data?.buildings.some(b => b.id === id))
            return false; selectBuilding(app, id, true); },
        state({ follow, tour: active }) {
            app.tour = active;
            setSwitch('tour', active);
            setSwitch('track', follow === 'on');
            $('track').classList.toggle('paused', follow === 'paused');
            $('track').title = follow === 'paused' ? t('followPaused') : follow === 'on' ? t('followOn') : t('followOff');
            $('follow').checked = follow === 'on';
            $('follow').indeterminate = follow === 'paused';
        },
    });
    wireToolbarAndMenus(app);
    wireSearchAndExports(app);
    loadPrefs();
    app.map.configure({ links: $('links').value, names: $('names').checked, ambient: $('ambient').checked, renderer: $('renderer').value });
    applyLanguage(app, false);
    $('notice').textContent = t('parsing');
    const events = new EventSource('/api/events');
    events.onerror = app.tl.disconnect;
    events.onmessage = e => app.tl.receive(JSON.parse(e.data));
    app.tl.refresh();
}
bootstrap();
