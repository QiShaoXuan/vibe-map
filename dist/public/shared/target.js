export function activityTarget(data, rawPath) {
    if (!data || !rawPath)
        return;
    const path = rawPath.replace(/^\.\//, '').replace(/\/+$/, '') || '.';
    const exact = data.byPath.get(path);
    if (exact)
        return exact;
    let best, rank = 0;
    for (const b of data.buildings) {
        if (b.id === path)
            return b.id;
        const score = b.path === path ? 3 : b.files.some(f => f.path.startsWith(path + '/')) ? 2 :
            path === '.' ? 1 : 0;
        if (score > rank || (score === rank && score && (b.priority ?? 0) > (best.priority ?? 0))) {
            best = b;
            rank = score;
        }
    }
    return best?.id;
}
