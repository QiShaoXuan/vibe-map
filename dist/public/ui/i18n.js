// 中英双语国际化模块：支持按系统语言自动选择默认值、本地持久化与运行时无缝切换。
import { family, styleFor } from "../city/architecture.js";
const EN_STYLES = {
    glass: 'Glass Curtain',
    bauhaus: 'Bauhaus Cantilever',
    cyber: 'Cyber Stack',
    deco: 'Art Deco Setback',
    pagoda: 'Dougong Pagoda',
    sukiya: 'Sukiya Pavilion',
    helix: 'Helix Lattice',
    dome: 'Geodesic Dome',
    future: 'Futurist Wedge',
    gothic: 'Gothic Spire',
    rotunda: 'Colonnade Rotunda',
    meru: 'Meru Tiered Tower',
};
const MESSAGES = {
    zh: {
        pageTitle: 'VibeMap · 本地代码地图',
        canvasAria: '代码城市 · 左键拖动环绕旋转，按住空格拖动平移，单击建筑聚焦',
        loading: '正在加载',
        parsing: '正在解析本地代码…',
        searchPlaceholder: '搜索模块或文件',
        home: '重置视角',
        rotate: '旋转 45° (⇧R)',
        layers: '图层和剖切',
        demoVfx: '演示实时动效',
        demoVfxTitle: '在当前仓库核心模块演示多 Agent 实时动效',
        help: '使用帮助',
        moreExport: '更多导出格式',
        navAria: '视图工具',
        zoomOut: '缩小',
        zoomIn: '放大',
        fitCity: '适配全城 (R / 0) · 右键打开工具 (⌘K)',
        fitCityAria: '适配全城',
        followOn: '停止跟随 AI (F)',
        followOff: '跟随 AI (F)',
        followPaused: '跟随已暂停，按 F 恢复',
        tour: '架构巡航 (T)',
        exportTitle: '导出 A1 图纸 SVG + PDF (E) · 右键更多格式',
        themeToDark: '切换为深色 · Deep Cyanotype (D)',
        themeToLight: '切换为浅色 · Archival Rag (D)',
        themeAria: '切换深色 / 浅色主题',
        langTitle: '切换界面语言 (中文 / English)',
        langAria: '切换语言',
        aboutTitle: '图鉴与评分说明 (?)',
        settingsTitle: '地图图层',
        linksLabel: '连线',
        linksSelected: '概览与选中模块',
        linksAll: '全部依赖',
        linksTime: 'Git 共同修改',
        linksNone: '隐藏连线',
        typesLabel: '计入类型导入',
        manifestLabel: '计入非索引包入口',
        manifestTitle: '额外计入 package.json 指向非 index 文件的包根入口',
        namesLabel: '模块名称',
        ambientLabel: '动态配景（行人/车辆/飞行器）',
        loupeLabel: '局部放大镜 (L)',
        themeLabel: '主题',
        themeLight: '浅色 · Archival Rag',
        themeDark: '深色 · Deep Cyanotype',
        themeAuto: '跟随系统',
        langLabel: '语言',
        langAuto: '跟随系统',
        langZh: '中文',
        langEn: 'English',
        rendererLabel: '渲染',
        followLabel: '跟随 Agent 活动',
        cutLabel: '剖切',
        selectBuildingFirst: '请先选楼',
        settingsNote: '默认突出主要连线。全部依赖中红色为循环、青色为普通依赖，虚线为类型导入。紫色为共同修改。',
        saveSvg: '下载矢量图',
        savePng: '下载当前视图',
        saveZip: '下载 A1 图纸包',
        savePdf: '打印或存为 PDF',
        quickGuideTitle: '浏览代码城市',
        quickGuide1: '同目录按源码语言拆楼，文档和配置随主语言归组，每层对应一个文件。建筑风格取决于主要语言，高度由地块尺寸和模块权重决定。',
        quickGuide2: '左键左右拖动可 360° 环绕，上下拖动调整俯角。按住空格、Shift 或右键拖动平移，也可用 WASD。滚轮缩放，R 或 0 回到全城。单击楼体聚焦，选中后按住 ⌥ 点击楼层可读源码。',
        quickGuide3: 'Shift + 1–4 保存当前视角，按数字键飞回。按住 Z 临时放大，保持按住并按 Enter 飞向指针。L 切换常驻放大镜。',
        quickGuide4: '按 T 巡航，按 F 跟随 AI。手动操作会暂停跟随，按 F 恢复。按 E 下载 A1 图纸包，含 SVG 和 PDF。',
        quickGuide5: '点击卡片底部的 ⋯ 查看诊断、依赖和共变。点击卡片上的等级或按 Esc 取消选中。',
        quickGuide6: '按 ← → 或拖动时间轴查看 Git 历史，最右是末次提交，再按 → 或点击「实时」返回工作区。绿色楼层为新增，琥珀色为修改。分数为本地估算，详见 SCORING.md。',
        playHistory: '播放 Git 历史',
        pauseHistory: '暂停',
        prevCommit: '上一版',
        nextCommit: '下一版',
        timelineAria: 'Git 提交历史',
        liveBtn: '实时',
        liveTitle: '回到工作区并刷新',
        disconnectedTitle: '服务已断开',
        notWatchingTitle: '未监听，点击刷新',
        liveWorkspace: '实时工作区',
        analyzingRev: '正在分析版本…',
        mergeCommit: '合并提交',
        commitsCount: '{n} 次提交',
        commitStats: '新增 {a}  修改 {m}  删除 {d}  重命名 {r}',
        changeAction: '变更',
        noSearchMatch: '没有匹配的模块或文件',
        noSourceFiles: '当前版本没有可分析的源文件',
        statsBar: '{b} 个模块 · {f} 个文件 · {e} 条文件依赖 · {c} 次提交 · {fr} 帧 · 跳过 {s} 项',
        actRead: '读取',
        actSearch: '搜索',
        actWrite: '写入',
        actCommand: '命令',
        actAgent: '代理',
        actEdit: '编辑',
        actDefault: '活动',
        switchedLiveFollow: '已切回实时并开启跟随 AI',
        switchedDark: '已切换至深色蓝图 · Deep Cyanotype',
        switchedLight: '已切换至浅色纸纹 · Archival Rag',
        switchedLang: '界面已切换为中文',
        loadMapFirst: '请先加载代码地图',
        exportingPlates: '正在生成独立 A1 图纸（SVG + PDF）…',
        exportedDual: '已导出双文件至 {dir}（SVG + PDF）',
        exportedZip: '已生成 A1 图纸包 · SVG + PDF',
        downloadedZip: '已下载 A1 图纸包 · ZIP',
        exportFailed: '导出失败 · {msg}',
        printFailed: '打印预览加载失败，请先导出 SVG',
        bookmarkSaved: '已保存视角 {slot}',
        bookmarkLoaded: '视角 {slot}',
        bookmarkEmpty: '视角 {slot} 为空，按 Shift + {slot} 保存',
        tipDetail: '{lang} · {loc} 行 · 复杂度 {cog}',
        readRepoFailed: '无法读取仓库',
        rootDir: '根目录',
        locateInMap: '在地图中定位 {id}',
        indLabel: '独立性',
        infLabel: '信息质量',
        cyclesBtn: '{n} 环路',
        cyclesTitle: '查看循环依赖并定位模块',
        repoScore: '仓库综合评分',
        repoScoreTitle: '{repo} · 展开或收起仓库评分',
        cycleGroup: '环路 {i} · {n} 个模块',
        noCycles: '未发现模块间的循环依赖',
        cochangedTimes: '同改 {n} 次',
        refsCount: '{n} 处',
        typeTag: ' · 类型',
        noIssues: '未发现明显的结构问题',
        tabFiles: '文件',
        tabFilesTitle: '模块内文件',
        tabImports: '依赖',
        tabImportsTitle: '本模块引用的其他模块',
        tabImportedBy: '被依赖',
        tabImportedByTitle: '引用本模块的其他模块',
        tabCochange: '共变',
        tabCochangeTitle: '历史提交中共同改动的模块',
        openBtn: '打开',
        openTitle: '打开 {p}',
        diffBtn: '对比',
        diffTitle: '查看差异 {p}',
        noTabRecords: '暂无{label}记录',
        moreTitle: '文件、依赖、被依赖和共变',
        closeModuleTitle: '关闭模块详情',
        moduleFacts: '{lang} · {loc} 行 · {files} 文件 · {cycles} 环路',
        copy: '复制',
        copied: '已复制',
        copyFailed: '复制失败',
        closeEsc: '关闭 (Esc)',
        closeAria: '关闭',
        readerFileTab: '文件',
        readerDiffTab: '变更',
        readerFindPlaceholder: '文件内搜索',
        readerPrevTitle: '上一处 (Shift+Enter)',
        readerPrevAria: '上一处',
        readerNextTitle: '下一处 (Enter)',
        readerNextAria: '下一处',
        readerContentAria: '文件内容',
        readerLoading: '正在读取…',
        readerJumpPrefix: '跳至 ',
        readerJumpSuffix: ' 行',
        readerLinePlaceholder: '行号',
        readerWorkspace: '工作区',
        readerNoMatch: '无匹配',
        readerLineNotInDiff: '变更中没有该行',
        readerLineOutOfRange: '行号超出文件范围',
        readerLineAt: '第 {n} 行',
        readerDiffStats: '新增 {a} 行　删除 {r} 行',
        readerLines: '{n} 行',
        readerNoDiff: '此版本无可显示的变更',
        readerEmptyFile: '空文件',
        readerReadFailed: '读取失败',
        readerCannotRead: '无法读取该文件',
        readerAria: '查看文件 {path}',
    },
    en: {
        pageTitle: 'VibeMap · Local Code City',
        canvasAria: 'Code city · Left-drag to orbit, hold Space to pan, click a building to focus',
        loading: 'Loading',
        parsing: 'Analyzing local repository…',
        searchPlaceholder: 'Search modules or files',
        home: 'Reset View',
        rotate: 'Rotate 45° (⇧R)',
        layers: 'Layers & Cutaway',
        demoVfx: 'Demo Live VFX',
        demoVfxTitle: 'Preview multi-agent live VFX on core modules',
        help: 'Quick Help',
        moreExport: 'More Export Formats',
        navAria: 'Viewport tools',
        zoomOut: 'Zoom out',
        zoomIn: 'Zoom in',
        fitCity: 'Fit city (R / 0) · Right-click for tools (⌘K)',
        fitCityAria: 'Fit city',
        followOn: 'Stop following AI (F)',
        followOff: 'Follow AI (F)',
        followPaused: 'Follow paused — press F to resume',
        tour: 'Architecture Tour (T)',
        exportTitle: 'Export A1 Plates SVG + PDF (E) · Right-click for more',
        themeToDark: 'Switch to Dark · Deep Cyanotype (D)',
        themeToLight: 'Switch to Light · Archival Rag (D)',
        themeAria: 'Toggle dark / light theme',
        langTitle: 'Switch Language (中文 / English)',
        langAria: 'Switch language',
        aboutTitle: 'Guide & Scoring Reference (?)',
        settingsTitle: 'Map Layers',
        linksLabel: 'Links',
        linksSelected: 'Overview & Selected',
        linksAll: 'All Dependencies',
        linksTime: 'Git Co-change',
        linksNone: 'Hidden',
        typesLabel: 'Include type imports',
        manifestLabel: 'Include non-index package entries',
        manifestTitle: 'Count package.json entries pointing to non-index files',
        namesLabel: 'Module labels',
        ambientLabel: 'Ambient city life (peds / vehicles / aircraft)',
        loupeLabel: 'Drafting loupe (L)',
        themeLabel: 'Theme',
        themeLight: 'Light · Archival Rag',
        themeDark: 'Dark · Deep Cyanotype',
        themeAuto: 'Follow System',
        langLabel: 'Language',
        langAuto: 'System Default',
        langZh: '中文',
        langEn: 'English',
        rendererLabel: 'Renderer',
        followLabel: 'Follow Agent Activity',
        cutLabel: 'Cutaway',
        selectBuildingFirst: 'Select a building',
        settingsNote: 'Highlights primary links by default. In All mode: red = cycle, cyan = dependency, dashed = type-only. Purple = Git co-change.',
        saveSvg: 'Download Vector',
        savePng: 'Download Snapshot',
        saveZip: 'Download A1 Plate Pack',
        savePdf: 'Print or Save PDF',
        quickGuideTitle: 'Navigating the Code City',
        quickGuide1: 'Multi-language directories split into separate towers; docs and configs group with the primary language. Each floor is a file; style follows language and height reflects module weight.',
        quickGuide2: 'Left-drag horizontally to orbit 360° and vertically to tilt. Hold Space, Shift, or right-drag to pan (or use WASD). Scroll to zoom, R or 0 to reset. Click a tower to focus; Option-click a floor to read source.',
        quickGuide3: 'Shift + 1–4 saves camera bookmarks; press 1–4 to fly back. Hold Z for quick loupe, then press Enter to fly to cursor. Press L to toggle persistent loupe.',
        quickGuide4: 'Press T to tour, F to follow AI. Manual movement pauses follow (press F to resume). Press E to export A1 plates (SVG + PDF).',
        quickGuide5: 'Click ⋯ on the bottom of a card to inspect diagnostics, dependencies, and co-changes. Click the grade badge or press Esc to deselect.',
        quickGuide6: 'Use ← → or drag the timeline for Git history; press → past the last commit or click Live to return. Green floors are added, amber are modified. Scores are local estimates (see SCORING.md).',
        playHistory: 'Play Git history',
        pauseHistory: 'Pause',
        prevCommit: 'Previous revision',
        nextCommit: 'Next revision',
        timelineAria: 'Git commit history',
        liveBtn: 'Live',
        liveTitle: 'Return to live workspace and refresh',
        disconnectedTitle: 'Server disconnected',
        notWatchingTitle: 'Watcher inactive — click to refresh',
        liveWorkspace: 'Live workspace',
        analyzingRev: 'Analyzing revision…',
        mergeCommit: 'Merge commit',
        commitsCount: '{n} commits',
        commitStats: '+{a} added  ~{m} modified  -{d} deleted  {r} renamed',
        changeAction: 'Changed',
        noSearchMatch: 'No matching modules or files',
        noSourceFiles: 'No analyzable source files in this revision',
        statsBar: '{b} modules · {f} files · {e} file edges · {c} commits · {fr} frames · {s} skipped',
        actRead: 'Read',
        actSearch: 'Search',
        actWrite: 'Write',
        actCommand: 'Command',
        actAgent: 'Agent',
        actEdit: 'Edit',
        actDefault: 'Activity',
        switchedLiveFollow: 'Switched to Live and enabled Follow AI',
        switchedDark: 'Switched to Dark Blueprint · Deep Cyanotype',
        switchedLight: 'Switched to Light Paper · Archival Rag',
        switchedLang: 'Switched UI language to English',
        loadMapFirst: 'Load a code map first',
        exportingPlates: 'Generating standalone A1 plates (SVG + PDF)…',
        exportedDual: 'Exported dual plates to {dir} (SVG + PDF)',
        exportedZip: 'Generated A1 plate pack · SVG + PDF',
        downloadedZip: 'Downloaded A1 plate pack · ZIP',
        exportFailed: 'Export failed · {msg}',
        printFailed: 'Print preview failed — try exporting SVG instead',
        bookmarkSaved: 'Saved view {slot}',
        bookmarkLoaded: 'View {slot}',
        bookmarkEmpty: 'View {slot} is empty — press Shift + {slot} to save',
        tipDetail: '{lang} · {loc} lines · complexity {cog}',
        readRepoFailed: 'Unable to read repository',
        rootDir: 'Root',
        locateInMap: 'Locate {id} on map',
        indLabel: 'Independence',
        infLabel: 'Information',
        cyclesBtn: '{n} cycles',
        cyclesTitle: 'Inspect circular dependencies and locate modules',
        repoScore: 'Repository Score',
        repoScoreTitle: '{repo} · Expand or collapse repository score',
        cycleGroup: 'Cycle {i} · {n} modules',
        noCycles: 'No circular dependencies found',
        cochangedTimes: 'Co-changed {n}×',
        refsCount: '{n} refs',
        typeTag: ' · type',
        noIssues: 'No major structural issues found',
        tabFiles: 'Files',
        tabFilesTitle: 'Files in this module',
        tabImports: 'Imports',
        tabImportsTitle: 'Modules imported by this module',
        tabImportedBy: 'Imported by',
        tabImportedByTitle: 'Modules importing this module',
        tabCochange: 'Co-change',
        tabCochangeTitle: 'Modules frequently changed together in Git',
        openBtn: 'Open',
        openTitle: 'Open {p}',
        diffBtn: 'Diff',
        diffTitle: 'View diff for {p}',
        noTabRecords: 'No {label} records',
        moreTitle: 'Files, imports, dependents, and co-changes',
        closeModuleTitle: 'Close module details',
        moduleFacts: '{lang} · {loc} lines · {files} files · {cycles} cycles',
        copy: 'Copy',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        closeEsc: 'Close (Esc)',
        closeAria: 'Close',
        readerFileTab: 'File',
        readerDiffTab: 'Diff',
        readerFindPlaceholder: 'Find in file',
        readerPrevTitle: 'Previous match (Shift+Enter)',
        readerPrevAria: 'Previous match',
        readerNextTitle: 'Next match (Enter)',
        readerNextAria: 'Next match',
        readerContentAria: 'File content',
        readerLoading: 'Loading…',
        readerJumpPrefix: 'Line ',
        readerJumpSuffix: '',
        readerLinePlaceholder: 'Line #',
        readerWorkspace: 'Workspace',
        readerNoMatch: 'No matches',
        readerLineNotInDiff: 'Line not in diff',
        readerLineOutOfRange: 'Line out of range',
        readerLineAt: 'Line {n}',
        readerDiffStats: '+{a} added  -{r} removed',
        readerLines: '{n} lines',
        readerNoDiff: 'No diff in this revision',
        readerEmptyFile: 'Empty file',
        readerReadFailed: 'Load failed',
        readerCannotRead: 'Unable to read this file',
        readerAria: 'View file {path}',
    },
};
const ISSUE_RULES = [
    [/^(跨区|区内)循环依赖 · (\d+) 个模块互相可达$/, (_, scope, n) => `${scope === '跨区' ? 'Cross-district' : 'Intra-district'} cycle · ${n} mutually reachable modules`],
    [/^依赖面过宽 · 直接引用 (\d+) 个模块$/, (_, n) => `Wide fan-out · directly imports ${n} modules`],
    [/^变更影响面大 · (\d+) 个模块直接引用此处$/, (_, n) => `High blast radius · ${n} modules depend on this`],
    [/^隐性耦合 · 与 (\d+) 个无直接依赖的模块频繁同改$/, (_, n) => `Hidden coupling · frequently co-changed with ${n} unlinked modules`],
    [/^可变状态依赖 · 占对外依赖权重的 (\d+)%$/, (_, pct) => `Mutable state coupling · ${pct}% of outgoing dependency weight`],
    [/^可变状态密集 · 共 (\d+) 处可变声明$/, (_, n) => `Dense mutable state · ${n} mutable declarations`],
    [/^复杂度长尾 · 文件复杂度 P95 为 (\d+)$/, (_, n) => `Complexity tail · file cognitive P95 is ${n}`],
    [/^超大文件 · 文件最大行数为 (\d+)$/, (_, n) => `Oversized file · max file has ${n} SLOC`],
    [/^高复杂度热点 · 近期有 (\d+) 次提交改动$/, (_, n) => `Churn hotspot · ${n} recent commits touched this module`],
    [/^内聚性偏低 · 文件分组或对外依赖分散$/, () => 'Low cohesion · fragmented files or dispersed outgoing imports'],
    [/^主序列偏离 · 抽象度与依赖方向失衡$/, () => 'Main-sequence drift · imbalance between abstraction and instability'],
];
export function detectSystemLocale(candidates) {
    if (candidates) {
        for (const tag of candidates)
            if (tag)
                return /^zh\b/i.test(tag) ? 'zh' : 'en';
        return 'en';
    }
    if (typeof window === 'undefined')
        return 'zh';
    const list = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of list)
        if (tag)
            return /^zh\b/i.test(tag) ? 'zh' : 'en';
    return 'en';
}
let activeLocale = detectSystemLocale();
export function getLocale() {
    return activeLocale;
}
export function resolveLocale(pref, systemCandidates) {
    if (pref === 'zh' || pref === 'en')
        return pref;
    return detectSystemLocale(systemCandidates);
}
export function setLocale(locale) {
    activeLocale = locale === 'en' ? 'en' : 'zh';
    if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = activeLocale === 'zh' ? 'zh-CN' : 'en';
    }
    return activeLocale;
}
export function t(key, vars) {
    let str = MESSAGES[activeLocale][key] ?? MESSAGES.zh[key] ?? key;
    if (vars)
        for (const [k, v] of Object.entries(vars))
            str = str.replaceAll('{' + k + '}', String(v));
    return str;
}
export function formatNumber(n) {
    return n.toLocaleString(activeLocale === 'zh' ? 'zh-CN' : 'en-US');
}
export function styleName(language) {
    return activeLocale === 'zh' ? styleFor(language) : EN_STYLES[family(language)];
}
export function translateIssue(issue) {
    if (activeLocale === 'zh')
        return issue;
    for (const [re, fmt] of ISSUE_RULES) {
        const m = re.exec(issue);
        if (m)
            return fmt(...m);
    }
    return issue;
}
function setNodeText(selector, text) {
    const el = document.querySelector(selector);
    if (el)
        el.textContent = text;
}
function setFirstTextChild(selector, text) {
    const el = document.querySelector(selector);
    if (!el)
        return;
    for (const child of el.childNodes) {
        if (child.nodeType === 3 && child.textContent?.trim()) {
            child.textContent = text;
            return;
        }
    }
}
function setAttr(selector, attr, value) {
    const el = document.querySelector(selector);
    if (el)
        el.setAttribute(attr, value);
}
export function applyStaticDomI18n() {
    if (typeof document === 'undefined')
        return;
    document.documentElement.lang = activeLocale === 'zh' ? 'zh-CN' : 'en';
    setAttr('canvas', 'aria-label', t('canvasAria'));
    setAttr('#search', 'placeholder', t('searchPlaceholder'));
    setAttr('#search', 'aria-label', t('searchPlaceholder'));
    setNodeText('#home', t('home'));
    setAttr('#home', 'title', t('home'));
    setNodeText('#rotate', t('rotate'));
    setNodeText('#layers', t('layers'));
    setNodeText('#demoVfx', t('demoVfx'));
    setAttr('#demoVfx', 'title', t('demoVfxTitle'));
    setNodeText('#help', t('help'));
    setNodeText('[data-menu="save"]', t('moreExport'));
    setAttr('nav', 'aria-label', t('navAria'));
    setAttr('#minus', 'title', t('zoomOut'));
    setAttr('#plus', 'title', t('zoomIn'));
    setAttr('#zoom', 'title', t('fitCity'));
    setAttr('#zoom', 'aria-label', t('fitCityAria'));
    setAttr('#tour', 'title', t('tour'));
    setAttr('#export', 'title', t('exportTitle'));
    setAttr('#themeToggle', 'aria-label', t('themeAria'));
    setAttr('#langToggle', 'title', t('langTitle'));
    setAttr('#langToggle', 'aria-label', t('langAria'));
    setNodeText('#langToggle', activeLocale === 'zh' ? 'EN' : '中');
    setAttr('#about', 'title', t('aboutTitle'));
    setAttr('#about', 'aria-label', t('aboutTitle'));
    setNodeText('#settings strong', t('settingsTitle'));
    setFirstTextChild('#settings label:has(#links)', t('linksLabel'));
    setNodeText('#links option[value="selected"]', t('linksSelected'));
    setNodeText('#links option[value="all"]', t('linksAll'));
    setNodeText('#links option[value="time"]', t('linksTime'));
    setNodeText('#links option[value="none"]', t('linksNone'));
    setFirstTextChild('#settings label:has(#types)', t('typesLabel'));
    setFirstTextChild('#settings label:has(#manifestEntries)', t('manifestLabel'));
    setAttr('#settings label:has(#manifestEntries)', 'title', t('manifestTitle'));
    setFirstTextChild('#settings label:has(#names)', t('namesLabel'));
    setFirstTextChild('#settings label:has(#ambient)', t('ambientLabel'));
    setFirstTextChild('#settings label:has(#loupe)', t('loupeLabel'));
    setFirstTextChild('#settings label:has(#theme)', t('themeLabel'));
    setNodeText('#theme option[value="light"]', t('themeLight'));
    setNodeText('#theme option[value="dark"]', t('themeDark'));
    setNodeText('#theme option[value="auto"]', t('themeAuto'));
    setFirstTextChild('#settings label:has(#lang)', t('langLabel'));
    setNodeText('#lang option[value="auto"]', t('langAuto'));
    setNodeText('#lang option[value="zh"]', t('langZh'));
    setNodeText('#lang option[value="en"]', t('langEn'));
    setFirstTextChild('#settings label:has(#renderer)', t('rendererLabel') + ' ');
    setFirstTextChild('#settings label:has(#follow)', t('followLabel'));
    setFirstTextChild('#settings label:has(#cut)', t('cutLabel') + ' ');
    setNodeText('#settings > small', t('settingsNote'));
    setFirstTextChild('#svg', t('saveSvg') + ' ');
    setFirstTextChild('#png', t('savePng') + ' ');
    setFirstTextChild('#zip', t('saveZip') + ' ');
    setFirstTextChild('#pdf', t('savePdf') + ' ');
    setNodeText('#guide strong', t('quickGuideTitle'));
    const guidePs = document.querySelectorAll('#guide p');
    for (let i = 0; i < 6; i++)
        if (guidePs[i])
            guidePs[i].textContent = t('quickGuide' + (i + 1));
    setAttr('#prev', 'title', t('prevCommit'));
    setAttr('#next', 'title', t('nextCommit'));
    setAttr('#timeline', 'aria-label', t('timelineAria'));
    const liveBtn = document.getElementById('live');
    if (liveBtn) {
        const dot = liveBtn.querySelector('span');
        liveBtn.replaceChildren(...(dot ? [dot] : []), document.createTextNode(t('liveBtn')));
    }
}
