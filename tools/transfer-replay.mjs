// 转船棋局 · 输入副本回放 CLI
// 用法：
//   npm run transfer:replay                          # 默认回放默认局面副本
//   node tools/transfer-replay.mjs <inputs/transfer/xxx.json>
//   node tools/transfer-replay.mjs <copy-id>         # 使用浏览器内嵌副本
//   node tools/transfer-replay.mjs list              # 列出全部内嵌副本
//   node tools/transfer-replay.mjs <copy> --snapshot # 额外演示中途快照导出/导入续演
import '../src/shared/transfer-core.js';
import '../src/shared/transfer-copies.js';
import { readFile, writeFile } from 'node:fs/promises';

const BKT = globalThis.BKT;
const args = process.argv.slice(2);
const arg = args.find((a) => !a.startsWith('--'));
const wantSnapshot = args.includes('--snapshot');

if (arg === 'list' || (!arg && wantSnapshot === false && args.includes('list'))) {
  for (const c of BKT.INPUT_COPIES) {
    console.log(`${c.id}\n  ${c.scenarioId} · ${c.commands.length} 条指令 · ${c.title}`);
  }
  process.exit(0);
}

let copy;
if (!arg) {
  copy = BKT.INPUT_COPIES.find((c) => c.id === 'transfer-copy.default-strand');
} else if (BKT.INPUT_COPIES.some((c) => c.id === arg)) {
  copy = BKT.INPUT_COPIES.find((c) => c.id === arg);
} else {
  const rel = arg.endsWith('.json') ? arg : `inputs/transfer/${arg}.json`;
  copy = JSON.parse(await readFile(new URL('../' + rel, import.meta.url), 'utf8'));
}

const v = BKT.validateCopy(copy);
if (!v.ok) {
  console.error('非法输入副本：' + v.errors.join('；'));
  process.exit(1);
}

let state;
if (wantSnapshot) {
  // 中途继续：在一半指令处导出快照，再从快照导入续演
  const midAt = copy.commands[Math.floor(copy.commands.length / 2)].at;
  const partial = BKT.playCopy(copy, { untilT: midAt }).state;
  const snapshot = BKT.exportSnapshot(partial);
  await writeFile(new URL('../artifacts/handoff-snapshot.demo.json', import.meta.url), JSON.stringify(snapshot, null, 2));
  state = BKT.importSnapshot(snapshot);
  const maxAt = Math.max(...copy.commands.map((c) => c.at));
  let guard = 0;
  while (state.t < maxAt + 2 && guard < 100000) { BKT.step(state, BKT.STEP); guard += 1; }
  console.log('已演示中途快照：artifacts/handoff-snapshot.demo.json（断点 t=' + midAt + ' 续演）');
} else {
  ({ state } = BKT.playCopy(copy));
}

const roster = BKT.buildRoster(state);
const report = BKT.amendabilityReport(state);

console.log('==================================================');
console.log(`转船副本：${copy.id}（${copy.title || ''}）`);
console.log(`局面：${state.scenario.title} · 用时 ${state.t.toFixed(1)}`);
console.log('--------------------------------------------------');
for (const e of state.events) {
  if (!['scenario-loaded', 'replay-start', 'record-history'].includes(e.type)) {
    console.log(`[${String(e.t).padStart(5)}] ${e.type.padEnd(22)} ${e.text}`);
  }
}
console.log('--------------------------------------------------');
console.log('有效靠岸窗口：');
for (const w of roster.windows) console.log(`  - ${w.shipId} [${w.start}, ${w.end}) ${w.pinned ? '已固定' : '计划'}${w.earlyUnload ? ' · 提前卸货' : ''}`);
console.log('留空接驳桥：');
for (const g of roster.emptyBridgeGaps) console.log(`  - ${g.afterShip} 之后 ${g.from}→${g.beforeShip} 靠桥前 ${g.to}，空桥 ${g.duration} 分钟`);
console.log('联票旅客下船名册：');
for (const p of roster.passengers) {
  console.log(`  - ${p.name}（${p.shipId === 'late' ? '晚船' : '早船'} · ${p.ticket === 'through' ? '联票' : '普通票'} → ${p.destinationName}/${p.via === 'last' ? '末班' : '支线'}）：${p.status === 'regular' ? '不参与联票核算' : p.status === 'caught' ? '赶上' : '错过'}（${p.reasonText}）`);
}
for (const c of roster.cargo) console.log(`  - 货物（${c.shipId}）：${c.readyAt} 就绪，支线 ${c.branchDepartAt}，${c.status === 'caught' ? '赶上回航' : '错过回航'}`);
console.log('舷边浮标证据：');
for (const b of roster.buoys) console.log(`  - ${b.id} ${b.kind === 'seen' ? '所见' : '所闻'} @${b.at}：${b.note}`);
console.log(`汇总：联票 ${roster.summary.through} 人，赶上 ${roster.summary.caught} / 错过 ${roster.summary.missed}（末班 ${roster.summary.caughtLast}赶${roster.summary.missedLast}误 · 支线 ${roster.summary.caughtBranch}赶${roster.summary.missedBranch}误）；货物赶支线 ${roster.summary.cargoCaughtBranch} 件`);
console.log(`名册：${roster.delivered ? `已交付（${roster.artifactId} @${roster.deliveredAt}，封板）` : '未交付（仍可调度）'}；延迟材料：${roster.lateNotice.accepted ? '已送达一次' : '未送达'}`);
console.log('可修改余地：' + JSON.stringify(report));
console.log(`重复指令跳过：${state.stats.duplicateCommands} 次；封板拒绝：${state.stats.sealedRejections} 次；延迟材料拒收：${state.stats.lateRejections} 次`);
console.log('==================================================');
// 重放本身成功即退出 0；有人错过船是调度后果而非工具失败（金样校验由 npm test 负责）
process.exit(0);
