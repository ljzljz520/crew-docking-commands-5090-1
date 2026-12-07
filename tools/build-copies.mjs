// 把 inputs/*.json 输入副本生成浏览器可直接 <script> 加载的 src/shared/input-copies.js
// 运行：node tools/build-copies.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const dir = join(ROOT, 'inputs');
const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
const copies = [];
for (const f of files) {
  const json = JSON.parse(await readFile(join(dir, f), 'utf8'));
  copies.push(json);
}
const out = `/* 自动生成：由 tools/build-copies.mjs 从 inputs/*.json 生成，请勿手改 */
(function () {
  'use strict';
  const BK = globalThis.BK || (globalThis.BK = {});
  BK.INPUT_COPIES = ${JSON.stringify(copies, null, 2)};
})();
`;
await writeFile(join(ROOT, 'src/shared/input-copies.js'), out);
console.log(`已生成 src/shared/input-copies.js，包含 ${copies.length} 份副本：${copies.map((c) => c.id).join(', ')}`);
