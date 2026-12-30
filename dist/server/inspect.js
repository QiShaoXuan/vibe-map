// 命令行无头复算工具：输出仓库与指定模块的 AAI 分数、地块坐标、高架与立面形态参数。
import { basename, resolve } from 'node:path';
import { createRepository } from "../analysis/repository.js";
import { model } from "../scoring/model.js";
import { routes, viaduct } from "../city/viaduct.js";
import { framing } from "../render/camera.js";
import { layout } from "../city/layout.js";
import { fileOrder, morphology, styleFor } from "../city/architecture.js";
const args = process.argv.slice(2);
const manifestEntries = args[0] === '--manifest-entries';
if (manifestEntries)
    args.shift();
const [root = '.', ...paths] = args;
const repo = createRepository(resolve(root));
const history = repo.history();
const snapshot = repo.snapshot();
snapshot.name = basename(resolve(root));
const data = model(snapshot, history, true, { manifestEntries });
const { lots, districts, roads, plazas } = layout(data.buildings, null, basename(resolve(root)));
const modules = new Map(data.buildings.map(b => [b.id, b]));
const { bridges, conduits } = routes(data.buildings, data.links);
function connections(id) {
    return bridges.filter(r => r.from === id || r.to === id).map(({ from, to, index, weight }) => {
        const { start, control, end, steps, halfWidth } = viaduct(lots.get(from), lots.get(to), index, weight);
        return { from, to, index, weight, start, control, end, steps, halfWidth };
    });
}
const report = {
    project: basename(resolve(root)),
    lastHistoryCommit: history.at(-1)?.rev,
    frames: history.length,
    files: snapshot.files.length,
    modules: modules.size,
    manifestEntries,
    fileReferences: data.edgeCount,
    edges: data.links.length,
    cycles: data.cycles,
    score: data.score,
    city: {
        districts: districts.length, roads: roads.length, plazas: plazas.length,
        bridges: bridges.length, conduits: conduits.length,
    },
    detail: paths.map(id => {
        const b = modules.get(id);
        if (!b) {
            process.exitCode = 1;
            return { id, error: '未找到模块，请提供相对于扫描根目录的完整目录路径' };
        }
        return {
            id, files: b.files.length, loc: b.loc, cycleSize: b.cycle.length,
            score: b.score, metrics: b.metrics, fanIn: b.fanIn, fanOut: b.fanOut,
            lot: lots.get(id), style: styleFor(b.language),
            district: b.district, bridges: connections(id),
            focus704x856: framing(704, 856, lots.get(id), .56, 292 / 326),
            facade: morphology(b), labels: fileOrder(b.files).slice(0, 6).map(({ file }) => basename(file.path)),
        };
    }),
};
console.log(JSON.stringify(report, null, 2));
