// 虚拟滚动源码与统一 Diff 阅读弹窗。
let current = null;
let stylesReady;
const rowHeight = 22;
function element(tag, cls, value) {
    const el = document.createElement(tag);
    el.className = cls;
    if (value != null)
        el.textContent = String(value);
    return el;
}
function diffLineNumbers(rows) {
    let a, b;
    return rows.map(row => {
        const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row);
        if (hunk) {
            a = Number(hunk[1]);
            b = Number(hunk[2]);
            return ['', '', 'hunk'];
        }
        if (a != null && b != null) {
            if (row.startsWith('+'))
                return ['', b++, 'added'];
            if (row.startsWith('-'))
                return [a++, '', 'removed'];
            if (row.startsWith(' '))
                return [a++, b++, ''];
        }
        return ['', '', 'meta'];
    });
}
export async function readFile(path, diff = false, line = 0, rev = 'live') {
    current?.close();
    if (!document.querySelector('link[data-vm-reader]')) {
        const link = element('link', '');
        link.rel = 'stylesheet';
        link.href = new URL('./reader.css', import.meta.url).href;
        link.dataset.vmReader = '';
        stylesReady = new Promise(resolve => { link.onload = link.onerror = resolve; });
        document.head.append(link);
    }
    const dialog = current = element('dialog', 'vm-reader');
    dialog.setAttribute('aria-label', '查看文件 ' + path);
    dialog.innerHTML = [
        '<div class="vr-head">',
        '<svg width="20" height="22" viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">',
        '<path d="M4 1.5h7l6 6v13H3v-19zM11 2v6h6M6 12h8M6 16h5"/>',
        '</svg>',
        '<bdi class="vr-name"></bdi><span class="vr-rev"></span>',
        '<button class="vr-copy" disabled>复制</button>',
        '<button class="vr-close" title="关闭 (Esc)" aria-label="关闭">×</button>',
        '</div>',
        '<div class="vr-bar">',
        '<div class="vr-mode"><button disabled>文件</button><button disabled>变更</button></div>',
        '<div class="vr-find">',
        '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">',
        '<circle cx="6.5" cy="6.5" r="5"/><path d="M10 10l4 4"/>',
        '</svg>',
        '<input type="search" aria-label="文件内搜索" placeholder="文件内搜索" spellcheck="false" disabled>',
        '<output></output>',
        '<button title="上一处 (Shift+Enter)" aria-label="上一处" disabled>↑</button>',
        '<button title="下一处 (Enter)" aria-label="下一处" disabled>↓</button>',
        '</div>',
        '</div>',
        '<div class="vr-scroll" tabindex="0" aria-label="文件内容"><div class="vr-page"></div></div>',
        '<div class="vr-bottom"><span role="status">正在读取…</span>',
        '<label>跳至 <input inputmode="numeric" aria-label="行号" placeholder="行号" disabled> 行</label>',
        '</div>',
    ].join('');
    const $ = (s) => dialog.querySelector(s);
    const [fileTab, diffTab] = dialog.querySelectorAll('.vr-mode button');
    const [prev, next] = dialog.querySelectorAll('.vr-find button');
    const view = $('.vr-scroll'), page = $('.vr-page'), copy = $('.vr-copy');
    const search = $('input[type=search]'), counter = $('output');
    const jump = $('.vr-bottom input'), status = $('[role=status]');
    $('.vr-name').textContent = $('.vr-name').title = path;
    $('.vr-rev').textContent = rev === 'live' ? '工作区' : String(rev).slice(0, 8);
    const controller = new AbortController();
    let source = '', rows = [], numbers = null;
    let target = -1, matches = [], active = -1;
    let first = -1, copyTimer, timer, frame = 0;
    const resize = new ResizeObserver(() => paint(true));
    dialog.onclose = () => {
        if (current === dialog)
            current = null;
        controller.abort();
        resize.disconnect();
        clearTimeout(copyTimer);
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        dialog.remove();
    };
    dialog.onclick = e => { if (e.target === dialog)
        dialog.close(); };
    $('.vr-close').onclick = () => dialog.close();
    document.body.append(dialog);
    dialog.showModal();
    function paint(force = false) {
        if (!rows.length)
            return;
        const start = Math.max(0, Math.floor(view.scrollTop / rowHeight) - 10);
        if (!force && Math.abs(start - first) < 5)
            return;
        first = start;
        const end = Math.min(rows.length, start + Math.ceil(view.clientHeight / rowHeight) + 22);
        const fragment = document.createDocumentFragment();
        let m = 0;
        while (m < matches.length && matches[m].row < start)
            m++;
        for (let i = start; i < end; i++) {
            const [old, num, kind] = numbers?.[i] ?? ['', i + 1, ''];
            const row = element('div', 'vr-row ' + kind + (i === target ? ' vr-target' : ''));
            row.style.top = i * rowHeight + 'px';
            const gutter = element('span', 'vr-gutter');
            if (numbers)
                gutter.append(element('span', '', old));
            gutter.append(element('span', '', num));
            const code = element('span', 'vr-code');
            let offset = 0;
            while (matches[m]?.row === i) {
                const { from, to } = matches[m];
                code.append(rows[i].slice(offset, from), element('mark', m === active ? 'vr-active' : '', rows[i].slice(from, to)));
                offset = to;
                m++;
            }
            code.append(rows[i].slice(offset));
            row.append(gutter, code);
            fragment.append(row);
        }
        page.replaceChildren(fragment);
    }
    function reveal(i) {
        target = i;
        view.scrollTop = (i + .5) * rowHeight - view.clientHeight / 2;
        paint(true);
        const selected = $('.vr-active');
        if (selected) {
            const x = selected.getBoundingClientRect().left - view.getBoundingClientRect().left;
            const margin = $('.vr-gutter').offsetWidth + 10;
            if (x < margin || x + selected.offsetWidth > view.clientWidth) {
                view.scrollLeft += x - Math.max(margin, (view.clientWidth - selected.offsetWidth) / 2);
            }
        }
        else
            view.scrollLeft = 0;
    }
    function goTo(n) {
        if (!rows.length || !Number.isSafeInteger(n) || n < 1)
            return;
        const i = numbers ? numbers.findIndex(([, num]) => num === n) : n - 1;
        if (i < 0 || i >= rows.length) {
            status.textContent = numbers ? '变更中没有该行' : '行号超出文件范围';
            return;
        }
        active = -1;
        count();
        status.textContent = '第 ' + n + ' 行';
        reveal(i);
    }
    function count() {
        prev.disabled = next.disabled = !matches.length;
        counter.textContent = !search.value ? '' : !matches.length ? '无匹配' :
            (active + 1) + ' / ' + matches.length + (matches.length === 10000 ? '+' : '');
    }
    function step(delta) {
        if (!matches.length)
            return;
        active = active < 0 ? (delta > 0 ? 0 : matches.length - 1)
            : (active + delta + matches.length) % matches.length;
        count();
        reveal(matches[active].row);
    }
    function find() {
        clearTimeout(timer);
        timer = null;
        matches = [];
        active = -1;
        if (search.value) {
            const pattern = new RegExp(search.value.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'), 'giu');
            scan: for (let i = 0; i < rows.length; i++) {
                for (const hit of rows[i].matchAll(pattern)) {
                    matches.push({ row: i, from: hit.index, to: hit.index + hit[0].length });
                    if (matches.length === 10000)
                        break scan;
                }
            }
        }
        count();
        if (matches.length)
            step(1);
        else
            paint(true);
    }
    function show(data, changes) {
        clearTimeout(copyTimer);
        copy.textContent = '复制';
        diff = changes;
        fileTab.setAttribute('aria-pressed', String(!diff));
        diffTab.setAttribute('aria-pressed', String(diff));
        source = diff ? data.diff : data.text;
        rows = source ? source.replace(/\r?\n$/, '').split(/\r?\n/) : [];
        numbers = diff ? diffLineNumbers(rows) : null;
        view.scrollTop = view.scrollLeft = 0;
        first = target = -1;
        page.style.height = rows.length ? rows.length * rowHeight + 'px' : '100%';
        page.style.setProperty('--digits', String(Math.max(3, String(rows.length).length, diff ? 5 : 0)));
        page.replaceChildren();
        search.disabled = copy.disabled = jump.disabled = !rows.length;
        jump.value = '';
        status.textContent = rows.length.toLocaleString() + ' 行';
        if (diff && numbers) {
            const added = numbers.filter(row => row[2] === 'added').length;
            const removed = numbers.filter(row => row[2] === 'removed').length;
            status.textContent = '新增 ' + added + ' 行　删除 ' + removed + ' 行';
        }
        if (!rows.length)
            page.append(element('div', 'vr-empty', diff ? '此版本无可显示的变更' : '空文件'));
        find();
        if (!search.value && line > 0)
            goTo(Number(line));
    }
    view.onscroll = () => {
        if (!frame)
            frame = requestAnimationFrame(() => { frame = 0; paint(); });
    };
    search.oninput = () => {
        clearTimeout(timer);
        timer = setTimeout(find, 80);
    };
    prev.onclick = () => (timer ? find() : step(-1));
    next.onclick = () => (timer ? find() : step(1));
    dialog.onkeydown = event => {
        event.stopPropagation();
        if (event.isComposing)
            return;
        const cmd = event.metaKey || event.ctrlKey;
        const key = event.key.toLowerCase();
        if (cmd && (key === 'f' || key === 'g')) {
            event.preventDefault();
            const input = key === 'f' ? search : jump;
            input.focus();
            input.select();
        }
        else if (key === 'f3' || (key === 'enter' && event.target === search)) {
            event.preventDefault();
            if (timer)
                find();
            else
                step(event.shiftKey ? -1 : 1);
        }
        else if (key === 'enter' && event.target === jump) {
            event.preventDefault();
            goTo(Number(jump.value));
        }
    };
    copy.onclick = async () => {
        const value = source;
        try {
            await navigator.clipboard.writeText(value);
            if (source === value)
                copy.textContent = '已复制';
        }
        catch {
            copy.textContent = '复制失败';
        }
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copy.textContent = '复制'; }, 1600);
    };
    try {
        const query = new URLSearchParams({ rev, path });
        const response = await fetch('/api/file?' + query, {
            headers: { 'X-VibeMap': 'local' }, signal: controller.signal,
        });
        const data = await response.json();
        await stylesReady;
        if (!dialog.open)
            return;
        if (!response.ok || data.error || typeof data.text !== 'string' || typeof data.diff !== 'string')
            throw new Error(data.error || '无法读取该文件');
        fileTab.disabled = diffTab.disabled = false;
        fileTab.onclick = () => { if (diff)
            show(data, false); };
        diffTab.onclick = () => { if (!diff)
            show(data, true); };
        resize.observe(view);
        show(data, diff);
    }
    catch (error) {
        if (!dialog.open)
            return;
        status.textContent = '读取失败';
        page.replaceChildren(element('div', 'vr-empty', error.message));
    }
}
