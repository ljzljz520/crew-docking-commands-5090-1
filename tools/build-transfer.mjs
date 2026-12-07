// 把 inputs/transfer/*.json 生成浏览器可直接 <script> 加载的 src/shared/transfer-copies.js，
// 并由 handoff-midway 副本生成 artifacts/golden/roster.handoff-midway.json 金样名册。
// 运行：node tools/build-transfer.mjs
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import '../src/shared/transfer-core.js';

const BKT = globalThis.BKT;
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const dir = join(ROOT, 'inputs', 'transfer');
const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
const copies = [];
for (const f of files) {
  const json = JSON.parse(await readFile(join(dir, f), 'utf8'));
  const v = BKT.validateCopy(json);
  if (!v.ok) throw new Error(`${f} 非法：${v.errors.join('；')}`);
  copies.push(json);
}

const out = `/* 自动生成：由 tools/build-transfer.mjs 从 inputs/transfer/*.json 生成，请勿手改 */
(function () {
  'use strict';
  const BKT = globalThis.BKT || (globalThis.BKT = {});
  BKT.INPUT_COPIES = ${JSON.stringify(copies, null, 2)};
})();
`;
await writeFile(join(ROOT, 'src', 'shared', 'transfer-copies.js'), out);
console.log(`已生成 src/shared/transfer-copies.js，包含 ${copies.length} 份转船副本：${copies.map((c) => c.id).join(', ')}`);

// 金样：交接包的最终下船名册（快照断点续演与全程重放都必须复现它）
const handoff = copies.find((c) => c.id === 'transfer-copy.handoff-midway');
if (!handoff) throw new Error('缺少 transfer-copy.handoff-midway，无法生成金样');
const { state } = BKT.playCopy(handoff);
const roster = BKT.buildRoster(state);
const goldenDir = join(ROOT, 'artifacts', 'golden');
await mkdir(goldenDir, { recursive: true });
const goldenPath = join(goldenDir, 'roster.handoff-midway.json');
await writeFile(goldenPath, JSON.stringify(roster, null, 2) + '\n');
console.log(`已生成金样 ${goldenPath}：赶上 ${roster.summary.caught} / 错过 ${roster.summary.missed}，浮标 ${roster.buoys.length} 条，延迟材料 accepted=${roster.lateNotice.accepted}`);

// 浏览器回归页可直接 <script> 加载的金样副本（与 artifacts/golden 同源生成）
const goldenJs = `/* 自动生成：由 tools/build-transfer.mjs 生成，与 artifacts/golden/roster.handoff-midway.json 同源，请勿手改 */
(function () {
  'use strict';
  const BKT = globalThis.BKT || (globalThis.BKT = {});
  BKT.GOLDEN_ROSTER = ${JSON.stringify(roster, null, 2)};
})();
`;
await writeFile(join(ROOT, 'src', 'shared', 'transfer-golden.js'), goldenJs);
console.log('已生成 src/shared/transfer-golden.js（浏览器回归页金样）');
