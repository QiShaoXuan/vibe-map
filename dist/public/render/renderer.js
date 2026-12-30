// 可选 WebGL 2 渲染表面与三角形深度插值拾取。
export function rgba(css) {
    if (css[0] === '#') {
        return [1, 3, 5, 7].map(i => parseInt(css.slice(i, i + 2) || 'ff', 16) / 255);
    }
    const [r, g, b, a = 1] = css.slice(css.indexOf('(') + 1, -1).split(',').map(Number);
    return [r / 255, g / 255, b / 255, Math.min(1, a)];
}
export function depthAt(ps, x, y) {
    const [ax, ay, az] = ps[0];
    let nearest = -Infinity;
    for (let i = 2; i < ps.length; i++) {
        const [bx, by, bz] = ps[i - 1], [cx, cy, cz] = ps[i];
        const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(det) < 1e-9)
            continue;
        const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det;
        const v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det;
        if (u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8) {
            nearest = Math.max(nearest, az + u * (bz - az) + v * (cz - az));
        }
    }
    return nearest;
}
export function surface(redraw) {
    if (typeof document === 'undefined')
        return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true });
    if (!gl)
        return null;
    let lost = false;
    canvas.addEventListener('webglcontextlost', () => { lost = true; redraw(); });
    const program = gl.createProgram();
    function compile(kind, src) {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, '#version 300 es\n' + src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
            throw Error(gl.getShaderInfoLog(shader) || 'shader error');
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    compile(gl.VERTEX_SHADER, 'layout(location=0) in vec3 p; layout(location=1) in vec4 color; uniform vec2 clip; out vec4 ink;' +
        'void main(){gl_Position=vec4(p.xy*clip+vec2(-1.,1.),-p.z,1.);ink=color;}');
    compile(gl.FRAGMENT_SHADER, 'precision highp float; in vec4 ink; out vec4 frag;' +
        'void main(){frag=ink;}');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program) || 'link error');
    gl.useProgram(program);
    const clip = gl.getUniformLocation(program, 'clip');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const i of [0, 1]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3 + i, gl.FLOAT, false, 28, 12 * i);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const colors = new Map();
    let buf = new Float32Array(7 * 8192), n = 0, opacity = 1, depth = 1;
    const color = (css) => {
        if (!colors.has(css))
            colors.set(css, rgba(css));
        return colors.get(css);
    };
    function vertex(p, c, dx = 0, dy = 0, bias = 0, coverage = 1) {
        if (n + 7 > buf.length) {
            const larger = new Float32Array(2 * buf.length);
            larger.set(buf);
            buf = larger;
        }
        buf[n++] = p[0] + dx;
        buf[n++] = p[1] + dy;
        buf[n++] = (p[2] + bias) * depth;
        buf[n++] = c[0];
        buf[n++] = c[1];
        buf[n++] = c[2];
        buf[n++] = c[3] * opacity * coverage;
    }
    function flush() {
        if (!n)
            return;
        gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STREAM_DRAW, 0, n);
        gl.drawArrays(gl.TRIANGLES, 0, n / 7);
        n = 0;
    }
    function stroke(ps, css, width, closed = false) {
        if (!css || !width)
            return;
        const c = color(css), coverage = Math.min(1, width / .65);
        for (let i = closed ? 0 : 1; i < ps.length; i++) {
            const b = ps[i], p = i ? ps[i - 1] : ps.at(-1);
            const dx = b[0] - p[0], dy = b[1] - p[1], length = Math.hypot(dx, dy);
            if (length < .001)
                continue;
            const k = Math.max(.65, width) * .5 / length, x = -dy * k, y = dx * k;
            vertex(p, c, x, y, .035, coverage);
            vertex(p, c, -x, -y, .035, coverage);
            vertex(b, c, x, y, .035, coverage);
            vertex(b, c, x, y, .035, coverage);
            vertex(p, c, -x, -y, .035, coverage);
            vertex(b, c, -x, -y, .035, coverage);
        }
        if (n > 7 * 90000)
            flush();
    }
    return {
        start(w, h, dpr, max, fade) {
            if (lost || gl.isContextLost())
                return false;
            if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
                canvas.width = w * dpr;
                canvas.height = h * dpr;
            }
            if (!gl.drawingBufferWidth || !gl.drawingBufferHeight)
                return false;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform2f(clip, 2 / w, -2 / h);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            opacity = fade;
            depth = .94 / Math.max(1, max);
            n = 0;
            return true;
        },
        opacity(value) { opacity = value; },
        hiddenLines(lines, project, amount) {
            flush();
            gl.depthMask(false);
            gl.depthFunc(gl.GREATER);
            const normal = opacity;
            opacity *= amount;
            try {
                for (const l of lines)
                    stroke(l.p.map(project), l.stroke, l.width);
                flush();
            }
            finally {
                opacity = normal;
                gl.depthFunc(gl.LEQUAL);
                gl.depthMask(true);
            }
        },
        focus() {
            flush();
            gl.clear(gl.DEPTH_BUFFER_BIT);
            opacity = 1;
        },
        face(ps, fill, line, width) {
            if (fill) {
                const c = color(fill);
                for (let i = 2; i < ps.length; i++) {
                    vertex(ps[0], c);
                    vertex(ps[i - 1], c);
                    vertex(ps[i], c);
                }
            }
            stroke(ps, line, width, true);
        },
        stroke,
        finish(ctx, w, h) {
            flush();
            ctx.drawImage(canvas, 0, 0, w, h);
            if (colors.size > 4096)
                colors.clear();
        },
    };
}
