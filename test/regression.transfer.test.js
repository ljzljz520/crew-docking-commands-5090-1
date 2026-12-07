// 转船棋局 · 独立回归用例（node --test test/）
// 覆盖：唯一桥位冲突、默认错过末班、固定窗口留空桥、提前卸货赶支线、
// 改签联票终点重算、舷边浮标幂等、commandId 去重不双算、名册封板、
// 《末班已走》延迟送达一次、快照断点续演与金样名册逐字段一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import '../src/shared/transfer-core.js';
import '../src/shared/transfer-copies.js';
import '../src/shared/transfer-golden.js';

const BKT = globalThis.BKT;
const HERE = dirname(fileURLToPath(import.meta.url));
const INPUTS_DIR = join(HERE, '..', 'inputs', 'transfer');
const GOLDEN_PATH = join(HERE, '..', 'artifacts', 'golden', 'roster.handoff-midway.json');
const copies = BKT.INPUT_COPIES;
const copyById = (id) => copies.find((c) => c.id === id);

async function readInputJson(name) {
  return JSON.parse(await readFile(join(INPUTS_DIR, name), 'utf8'));
}

test('转船输入副本：inputs/transfer/*.json 与浏览器内嵌副本 deepEqual 且全部合法', async () => {
  const files = (await readdir(INPUTS_DIR)).filter((f) => f.endsWith('.json')).sort();
  assert.ok(files.length >= 5, '至少五份转船输入副本');
  for (const f of files) {
    const disk = await readInputJson(f);
    const embedded = copies.find((c) => c.id === disk.id);
    assert.ok(embedded, `内嵌副本缺少 ${disk.id}`);
    assert.deepEqual(embedded, disk, `内嵌副本与 inputs/transfer/${f} 不一致，请运行 npm run build:transfer`);
    assert.equal(BKT.validateCopy(disk).ok, true, `${f} 合法`);
  }
});

test('转船回归电池 BKT.runRegressionChecks 全部通过（图形回归页共用同一电池）', async () => {
  const golden = JSON.parse(await readFile(GOLDEN_PATH, 'utf8'));
  const report = BKT.runRegressionChecks({ copies, golden });
  for (const r of report.results) {
    assert.ok(r.ok, `回归项失败：${r.name}\n  ${r.detail}`);
  }
  assert.equal(report.allPassed, true);
  assert.ok(report.total >= 12);
});

test('浏览器金样脚本 transfer-golden.js 与 artifacts/golden 金样完全一致', async () => {
  const golden = JSON.parse(await readFile(GOLDEN_PATH, 'utf8'));
  assert.ok(BKT.GOLDEN_ROSTER, '浏览器金样未挂载到 BKT.GOLDEN_ROSTER');
  assert.deepEqual(BKT.GOLDEN_ROSTER, golden, '请重新运行 npm run build:transfer');
});

test('默认局面：早船占住唯一桥位，晚船末班联票旅客被桥位拖到错过末班', () => {
  const { state } = BKT.playCopy(copyById('transfer-copy.default-strand'));
  const roster = BKT.buildRoster(state);
  const lateLast = roster.passengers.filter((p) => p.shipId === 'late' && p.via === 'last');
  assert.ok(lateLast.length >= 2);
  for (const p of lateLast) {
    assert.equal(p.status, 'missed');
    assert.equal(p.reason, 'missed-last-bridge-occupied');
    assert.equal(p.windowEnd, 17);
  }
  const shen = roster.passengers.find((p) => p.passengerId === 'p-e-2');
  assert.equal(shen.status, 'missed');
  assert.equal(shen.reason, 'missed-branch-too-late');
  assert.equal(roster.summary.missed, 4);
  assert.equal(roster.buoys.length, 2);
});

test('固定窗口：窗口钉死后空桥区间达标，晚船末班旅客全部赶上末班', () => {
  const { state } = BKT.playCopy(copyById('transfer-copy.window-fix'));
  const roster = BKT.buildRoster(state);
  const wins = Object.fromEntries(roster.windows.map((w) => [w.shipId, w]));
  assert.equal(wins.early.pinned, true);
  assert.equal(wins.late.pinned, true);
  assert.equal(wins.late.end, 15);
  const gap = roster.emptyBridgeGaps.find((g) => g.beforeShip === 'late');
  assert.ok(gap.duration >= state.scenario.timetable.passengerLeadTime);
  for (const p of roster.passengers.filter((x) => x.shipId === 'late' && x.via === 'last')) {
    assert.equal(p.status, 'caught');
    assert.equal(p.reason, 'ok-last');
  }
});

test('提前卸货：有效窗口缩短，货物与支线旅客赶上支线回航；不卸货则双双错过', () => {
  const unloaded = BKT.playCopy(copyById('transfer-copy.early-unload')).state;
  const win = BKT.effectiveWindow(unloaded, 'early');
  assert.equal(win.end, 4);
  assert.equal(BKT.cargoOutcome(unloaded, 'early').status, 'caught');
  const shen = BKT.buildRoster(unloaded).passengers.find((p) => p.passengerId === 'p-e-2');
  assert.equal(shen.status, 'caught');
  assert.equal(shen.reason, 'ok-branch');

  const baseline = BKT.playCopy(copyById('transfer-copy.default-strand')).state;
  assert.equal(BKT.cargoOutcome(baseline, 'early').status, 'missed');
  assert.equal(BKT.cargoOutcome(baseline, 'early').readyAt, 10);
});

test('换联票终点：改签历史留痕，后果按新终点的接驳方式与空桥时间重算', () => {
  const state = BKT.createState('transfer-chess-midnight');
  const before = BKT.buildRoster(state).passengers.find((p) => p.passengerId === 'p-l-1');
  assert.equal(before.destinationId, 'harbor-west');
  const res = BKT.applyCommand(state, { type: 'change-destination', passengerId: 'p-l-1', destinationId: 'island-south' });
  assert.ok(res.ok);
  const after = BKT.buildRoster(state).passengers.find((p) => p.passengerId === 'p-l-1');
  assert.equal(after.destinationId, 'island-south');
  assert.equal(after.via, 'branch');
  assert.equal(after.reason, 'missed-branch-before-arrival');
  assert.equal(state.tickets['p-l-1'].history.length, 2);
  // 重复改签同一终点被拒
  const same = BKT.applyCommand(state, { type: 'change-destination', passengerId: 'p-l-1', destinationId: 'island-south' });
  assert.equal(same.ok, false);
  assert.equal(same.code, 'same-destination');
});

test('舷边浮标：所见/所闻按时刻排序保存，封板后仍可追加', () => {
  const state = BKT.createState('transfer-chess-midnight');
  BKT.applyCommand(state, { id: 'b1', type: 'buoy-sighting', shipId: 'late', at: 9.4, kind: 'heard', note: '汽笛' });
  BKT.applyCommand(state, { id: 'b2', type: 'buoy-sighting', shipId: 'early', at: 1.2, kind: 'seen', note: '吃水线' });
  assert.deepEqual(state.buoys.map((b) => b.at), [1.2, 9.4]);
  BKT.applyCommand(state, { type: 'deliver-roster' });
  const post = BKT.applyCommand(state, { id: 'b3', type: 'buoy-sighting', shipId: 'late', at: 13, kind: 'seen', note: '交付后复核' });
  assert.ok(post.ok);
  assert.equal(state.buoys.length, 3);
  // 坏类型被拒
  const bad = BKT.applyCommand(state, { id: 'b4', type: 'buoy-sighting', shipId: 'late', at: 13, kind: 'smelled', note: 'x' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'bad-buoy-kind');
});

test('幂等不双算：同一 commandId 的重复/打乱指令只生效一次，名册与规范重放一致', () => {
  const base = copyById('transfer-copy.window-fix');
  const shuffled = {
    ...base,
    id: 'transfer-copy.window-fix.shuffled',
    commands: [...base.commands].reverse().map((c) => ({ ...c })),
  };
  // 追加两条与既有指令同 id 的重复
  shuffled.commands.push(JSON.parse(JSON.stringify(shuffled.commands[0])));
  shuffled.commands.push(JSON.parse(JSON.stringify(shuffled.commands[1])));
  const a = BKT.playCopy(base).state;
  const b = BKT.playCopy(shuffled).state;
  assert.ok(b.stats.duplicateCommands >= 2);
  const ra = BKT.buildRoster(a);
  const rb = BKT.buildRoster(b);
  assert.deepEqual(rb.passengers, ra.passengers);
  assert.deepEqual(rb.windows, ra.windows);
  assert.deepEqual(rb.buoys, ra.buoys);
  assert.equal(new Set(b.seenCommandIds).size, b.seenCommandIds.length);
});

test('名册封板：交付后窗口/终点/卸货拒收且计入封板拒绝，可修改余地报告正确', () => {
  const state = BKT.createState('transfer-chess-midnight');
  BKT.applyCommand(state, { type: 'deliver-roster' });
  for (const cmd of [
    { type: 'pin-window', shipId: 'late', start: 9, end: 15 },
    { type: 'change-destination', passengerId: 'p-l-1', destinationId: 'island-south' },
    { type: 'early-unload', shipId: 'early' },
  ]) {
    const r = BKT.applyCommand(state, cmd);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'artifact-sealed');
  }
  assert.equal(state.stats.sealedRejections, 3);
  const report = BKT.amendabilityReport(state);
  assert.equal(report.berthWindows, 'sealed');
  assert.equal(report.ticketDestinations, 'sealed');
  assert.equal(report.unloadPlan, 'sealed');
  assert.equal(report.buoyEvidence, 'appendable');
  assert.equal(report.lateMaterial, 'accept-once-available');
});

test('《末班已走》：交付前拒收、交付后只收一次、第二次留拒绝记录', () => {
  const state = BKT.createState('transfer-chess-midnight');
  assert.equal(BKT.applyCommand(state, { type: 'accept-late-material', noticeId: 'n' }).code, 'roster-not-delivered');
  BKT.applyCommand(state, { type: 'deliver-roster' });
  const first = BKT.applyCommand(state, { type: 'accept-late-material', noticeId: 'n', arrivedAt: 19 });
  assert.ok(first.ok);
  const second = BKT.applyCommand(state, { type: 'accept-late-material', noticeId: 'n2', arrivedAt: 20 });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'late-material-already-accepted');
  assert.equal(state.lateNotice.rejections.length, 1);
  assert.equal(BKT.amendabilityReport(state).lateMaterial, 'exhausted');
});

test('中途继续：快照断点续演与全程重放、金样名册三者逐字段一致', async () => {
  const copy = copyById('transfer-copy.handoff-midway');
  const golden = JSON.parse(await readFile(GOLDEN_PATH, 'utf8'));
  const midAt = copy.commands[Math.floor(copy.commands.length / 2)].at;
  const partial = BKT.playCopy(copy, { untilT: midAt }).state;
  const resumed = BKT.importSnapshot(BKT.exportSnapshot(partial));
  const maxAt = Math.max(...copy.commands.map((c) => c.at));
  let guard = 0;
  while (resumed.t < maxAt + 2 && guard < 100000) { BKT.step(resumed, BKT.STEP); guard += 1; }

  const full = BKT.playCopy(copy).state;
  const a = BKT.buildRoster(resumed);
  const b = BKT.buildRoster(full);
  assert.deepEqual(a, b, '断点续演必须与全程重放得到同一份名册');
  // 金样对比时归一化生成时刻与 artifactId（两者由运行时刻派生）
  const norm = (r) => ({ ...r, generatedAt: 0, artifactId: 'X' });
  assert.deepEqual(norm(a), norm(golden), '名册必须与入库金样逐字段一致');
});
