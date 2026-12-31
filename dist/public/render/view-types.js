// 视口渲染共享表面契约与基础几何辅助。
export const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
export const escapeSvg = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const corner = (b, padding = 0, z = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.x + i * (b.w / 2 + padding), b.y + j * (b.d / 2 + padding), z]);
export const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function contains(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [u, v] = poly[i], [m, n] = poly[j];
        if ((v > y) !== (n > y) && x < (m - u) * (y - v) / (n - v) + u)
            inside = !inside;
    }
    return inside;
}
export function isoRing(rt, bx, by, z, rx, ry = rx, steps = 24) {
    return Array.from({ length: steps }, (_, i) => {
        const a = i * Math.PI * 2 / steps;
        return rt.project([bx + rx * Math.cos(a), by + ry * Math.sin(a), z]);
    });
}
export function street(rt, b, pad, color, line, width = .7, dash = []) {
    rt.path(corner(b, pad).map(rt.project), color, line, width, dash, true);
}
export function diamond(rt, x, y, r, color) {
    rt.path([[x - r, y], [x, y - r], [x + r, y], [x, y + r]], color);
}
export function tone(rt, b) {
    const p = rt.pal();
    return ['A', 'S'].includes(b.score.grade) ? p.selectGood : p.selectWarn;
}
