// 靠泊口令 · 输入副本回放 CLI
// 用法：
//   npm run replay                         # 默认回放标准风向换位副本
//   node tools/replay.mjs <inputs/xxx.json>
//   node tools/replay.mjs <copy-id>        # 使用浏览器内嵌副本（BK.INPUT_COPIES）
//   node tools/replay.mjs list             # 列出全部内嵌副本
import '../src/shared/core.js';
import '../src/shared/input-copies.js';
import { readFile } from 'node:fs/promises';

const BK = globalThis.BK;
const arg = process.argv[2];

if (arg === 'list') {
  for (const c of BK.INPUT_COPIES) {
    console.log(`${c.id}\n  场景 ${c.scenarioId} · ${c.commands.length} 条命令 · ${c.title}`);
  }
  process.exit(0);
}

let copy;
if (!arg) {
  copy = BK.INPUT_COPIES.find((c) => c.id === 'command-copy.standard-wind-shift');
} else if (BK.INPUT_COPIES.some((c) => c.id === arg)) {
  copy = BK.INPUT_COPIES.find((c) => c.id === arg);
} else {
  const rel = arg.endsWith('.json') ? arg : `inputs/${arg}.json`;
  copy = JSON.parse(await readFile(new URL('../' + rel, import.meta.url), 'utf8'));
}

const v = BK.validateCopy(copy);
if (!v.ok) {
  console.error('非法输入副本：' + v.errors.join('；'));
  process.exit(1);
}

const { state } = BK.playCopy(copy);
const card = BK.computeScorecard(state);

console.log('==================================================');
console.log(`副本：${copy.id}（${copy.title || ''}）`);
console.log(`场景：${state.scenario.title} · 用时 ${state.t.toFixed(1)}s`);
console.log('--------------------------------------------------');
const keyTypes = new Set(['wind-shift', 'stern-fallen', 'line-connected', 'line-secured', 'line-failed', 'command-rejected', 'command-withdrawn', 'line-released', 'recovery-choice', 'settle']);
for (const e of state.events) {
  if (keyTypes.has(e.type)) console.log(`[${e.t.toFixed(1).padStart(5)}s] ${e.type.padEnd(20)} ${e.text}`);
}
console.log('--------------------------------------------------');
console.log(`成绩单：${card.total} 分 · 等级 ${card.grade} · complete=${card.complete} · 必要缆位 ${card.necessaryCount}/${card.requiredCount} · 结算船速 ${card.speed} m/s`);
for (const c of card.checks) {
  console.log(`  - ${c.label}: ${c.ok ? '✓' : '✕'} ${c.ropeId || '-'} ${c.bollardLabel || ''} ${c.berthName || ''} quality=${c.quality}`);
}
console.log(`分解：必要 ${card.breakdown.necessary} + 质量 ${card.breakdown.quality} + 过程 ${card.breakdown.process}`);
for (const d of card.deductions) console.log(`  扣分 -${d.points}: ${d.note}`);
for (const b of card.bonuses) console.log(`  加分 +${b.points}: ${b.note}`);
console.log('==================================================');
process.exit(card.complete ? 0 : 2);
