// 相机运动学：360° 环绕、等轴吸附、惯性滑行、抛物线飞行与右侧详情卡取景留白。
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const snapRange = Math.PI / 72;
const snapDelta = (angle) => Math.PI / 4 + Math.round((angle - Math.PI / 4) / (Math.PI / 2)) * Math.PI / 2 - angle;
export function wrapAngle(angle) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}
export function orbitStep(angle, dx, dy, elapsed, velocity, free = false) {
    const gain = free ? 1 : .45 + .55 * Math.min(1, Math.abs(snapDelta(angle)) / snapRange);
    const yaw = -dx * .0075 * gain, pitch = dy * .0065;
    const dt = clamp(elapsed, .001, .05), blend = 1 - Math.exp(-dt / .06);
    const smooth = (v, delta, limit) => v + (clamp(delta / dt, -limit, limit) - v) * blend;
    velocity.x = smooth(velocity.x, yaw, 5.5);
    velocity.y = smooth(velocity.y, pitch, 3.5);
    return [yaw, pitch];
}
export function releaseOrbit(angle, velocity, elapsed, free = false) {
    const stale = elapsed > .045;
    const x = stale ? 0 : velocity.x, y = stale ? 0 : velocity.y;
    const delta = snapDelta(angle);
    const snap = !free && Math.abs(delta) <= snapRange && Math.abs(x) < 1.2;
    return { x: snap ? 0 : x, y, remaining: snap ? delta : 0 };
}
export function coastOrbit(motion, elapsed) {
    const dt = clamp(elapsed, .001, .05);
    const snap = Math.abs(motion.remaining) < .0001 ? motion.remaining : motion.remaining * (1 - Math.exp(-20 * dt));
    const step = [snap + motion.x * dt, motion.y * dt];
    motion.remaining -= snap;
    motion.x *= Math.exp(-8.5 * dt);
    motion.y *= Math.exp(-9.5 * dt);
    if (Math.abs(motion.x) < .0001)
        motion.x = 0;
    if (Math.abs(motion.y) < .0001)
        motion.y = 0;
    return step;
}
export function zoomPercent(scale, base) {
    return Math.round(100 * Math.max(.05, scale / Math.max(.05, base)));
}
export function zoomPitch(scale, base) {
    const k = Math.log(Math.max(.06, scale) / Math.max(.05, base));
    const t = Math.min(1, k > 0 ? k / 1.65 : k / -.85);
    const neutral = Math.atan(Math.SQRT1_2);
    return neutral + ((k > 0 ? .44 : .82) - neutral) * t * t * (3 - 2 * t);
}
export function overview(W, H, { left, right, top, bottom }) {
    const sx = Math.max(120, .85 * W) / Math.max(1, right - left);
    const sy = Math.max(120, .8 * H) / Math.max(1, bottom - top);
    const scale = clamp(Math.min(sx, sy), .06, 90);
    return { x: W * .5 - (left + right) * scale * .5, y: H * .532 - (top + bottom) * scale * .5, scale };
}
export function framing(W, H, { w, d, h }, pitch, k = 1) {
    const diagonal = Math.hypot(w, d);
    const scale = clamp(Math.min(.68 * H / (h * Math.cos(pitch) + diagonal * Math.sin(pitch)), .5 * W / diagonal), .1, 90);
    const inner = Math.max(1, W / k - 24);
    const reserved = Math.min(inner, inner >= 618 && H >= 410 ? 280 : 150);
    const panel = Math.min(326, inner >= reserved + 274 ? inner - reserved - 12 : inner);
    const free = inner - panel;
    const x = free < 120 ? W * .5 : Math.min(W * .5, k * (12 + .48 * free));
    if (W <= 620)
        return { x: W / 2, y: H * .295, scale: Math.min(scale, H * .33 / (h * Math.cos(pitch))) };
    return { x, y: H / 2, scale };
}
export function flight(start, end, W, H) {
    const [ax, ay, s0] = start, [bx, by, s1] = end;
    const ratio = s0 / s1;
    const dist = Math.hypot((bx - W / 2) * ratio - ax + W / 2, (by - H / 2) * ratio - ay + H / 2) / Math.max(1, W);
    const far = dist > .55;
    const a = Math.log(Math.max(.06, s0)), b = Math.log(Math.max(.06, s1));
    const mid = far ? 2 * Math.log(Math.max(.06, .72 * Math.min(s0, s1))) - .5 * (a + b) : .5 * (a + b);
    const ease = (t) => 1 - (1 - t) ** 5;
    return {
        duration: 1000 * clamp(.42 + .28 * Math.min(2.5, dist) + .08 * Math.abs(b - a), .42, .88),
        sample(t) {
            if (t >= 1)
                return end;
            if (t <= 0)
                return start;
            const f = far ? .5 * (ease(t) + t * t * (3 - 2 * t)) : ease(t);
            const z = far ? (t <= .5 ? t : .5 + .5 * ease(t * 2 - 1)) : f;
            const scale = Math.exp((1 - z) ** 2 * a + 2 * z * (1 - z) * mid + z * z * b);
            const center = (x, y, c) => c + scale * ((x - c) / s0 * (1 - f) + (y - c) / s1 * f);
            return [center(ax, bx, W / 2), center(ay, by, H / 2), scale];
        },
    };
}
