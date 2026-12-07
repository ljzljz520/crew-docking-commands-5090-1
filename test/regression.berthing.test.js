// 靠泊口令 · 独立回归用例（node --test test/）
// 覆盖：双侧系缆桩渡口局面、首缆系紧后尾缆脱落、风向换位处置决策、
// 泊位侧撤回限制、缆绳身份与所属泊位、三因素接缆、过早放开丢约束、
// 必要缆位独立复算、输入副本回放与成绩单变化。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import '../src/shared/core.js';
import '../src/shared/input-copies.js';

const BK = globalThis.BK;
const HERE = dirname(fileURLToPath(import.meta.url));
const INPUTS_DIR = join(HERE, '..', 'inputs');
const copies = BK.INPUT_COPIES;
const copyById = (id) => copies.find((c) => c.id === id);

async function readInputJson(name) {
  return JSON.parse(await readFile(join(INPUTS_DIR, name), 'utf8'));
}

test('输入副本：inputs/*.json 与浏览器内嵌副本保持一致且全部合法', async () => {
  const files = (await readdir(INPUTS_DIR)).filter((f) => f.endsWith('.json')).sort();
  assert.ok(files.length >= 3, '至少三份输入副本');
  for (const f of files) {
    const disk = await readInputJson(f);
    const embedded = copies.find((c) => c.id === disk.id);
    assert.ok(embedded, `内嵌副本缺少 ${disk.id}`);
    assert.deepEqual(embedded, disk, `内嵌副本与 inputs/${f} 不一致，请运行 npm run build:copies`);
    assert.equal(BK.validateCopy(disk).ok, true, `${f} 合法`);
  }
  assert.ok(copyById('command-copy.standard-wind-shift'));
  assert.ok(copyById('command-copy.practice-stabilize'));
  assert.ok(copyById('command-copy.early-departure'));
});

test('回归电池 BK.runRegressionChecks 全部通过（图形回归页共用同一电池）', () => {
  const report = BK.runRegressionChecks({ copies });
  for (const r of report.results) {
    assert.ok(r.ok, `回归项失败：${r.name}\n  ${r.detail}`);
  }
  assert.equal(report.allPassed, true);
  assert.ok(report.total >= 10);
});

test('规定局面：先系首缆，风向改变后尾缆脱落，首缆身份与所属泊位不变', () => {
  const copy = copyById('command-copy.standard-wind-shift');
  const { state } = BK.playCopy(copy);

  const bowSecuredEv = state.events.find((e) => e.type === 'line-secured' && e.ropeId === 'rope-bow-1');
  const sternSecuredEv = state.events.find((e) => e.type === 'line-secured' && e.ropeId === 'rope-stern-1');
  const fallEv = state.events.find((e) => e.type === 'stern-fallen');
  const windEv = state.events.find((e) => e.type === 'wind-shift');

  assert.ok(bowSecuredEv, '首缆 rope-bow-1 必须系紧');
  assert.ok(sternSecuredEv, '原尾缆 rope-stern-1 必须先系紧');
  assert.ok(windEv && fallEv, '必须发生风向改变与尾缆脱落');
  assert.ok(bowSecuredEv.t < sternSecuredEv.t, '顺序：首缆先于尾缆系紧');
  assert.ok(sternSecuredEv.t < fallEv.t, '顺序：尾缆系紧之后才脱落');
  assert.ok(windEv.t <= fallEv.t);

  const bow = BK.ropeById(state, 'rope-bow-1');
  const oldStern = BK.ropeById(state, 'rope-stern-1');
  assert.equal(bow.status, 'secured');
  assert.equal(bow.bollardId, 'R_BOW');
  assert.equal(bow.berthId, 'berth-R'); // 所属泊位终身携带
  assert.equal(state.bollards.find((b) => b.id === 'R_BOW').occupiedBy, 'rope-bow-1', '首缆桩始终被首缆占用');
  assert.equal(oldStern.status, 'fallen');
  assert.equal(oldStern.bollardId, 'L_STERN');
  assert.equal(oldStern.berthId, 'berth-L'); // 脱落绳仍保留自身身份与所属泊位
  assert.equal(state.bollards.find((b) => b.id === 'L_STERN').occupiedBy, null, '脱落尾缆释放旧桩');

  // 最终通过松缆重靠在新尾桩完成
  const newStern = BK.ropeById(state, 'rope-stern-2');
  assert.equal(newStern.status, 'secured');
  assert.equal(newStern.bollardId, 'R_STERN');
  assert.equal(newStern.berthId, 'berth-R');
  assert.equal(state.stats.recoveryPath, 'slack-reberth');
  const card = BK.computeScorecard(state);
  assert.equal(card.complete, true);
  assert.ok(card.total >= 80, `标准局面成绩应≥80，实际 ${card.total}`);
  assert.equal(card.checks.every((c) => c.ok), true);
});

test('提前离位：仅首缆时用必要缆位状态独立复算，成绩与引擎一致且判定未完成', () => {
  const copy = copyById('command-copy.early-departure');
  const { state } = BK.playCopy(copy);

  assert.equal(state.stats.earlyDepartures >= 1, true);
  const engineCard = BK.computeScorecard(state);
  assert.equal(engineCard.complete, false);
  assert.equal(engineCard.checks[0].slot, 'bow');
  assert.equal(engineCard.checks[0].ok, true, '首缆位有 rope-bow-1');
  assert.equal(engineCard.checks[1].ok, false, '尾缆位缺失');

  // 测试侧自行从绳台账映射必要缆位（不调用 BK.buildNecessaryLedger），独立复算
  const necessary = {};
  for (const slot of BK.REQUIRED_SLOTS) {
    const rope = state.lines.filter((r) => r.slot === slot && r.status === 'secured').pop() || null;
    necessary[slot] = rope
      ? { present: true, status: 'secured', ropeId: rope.id, bollardId: rope.bollardId, berthId: rope.berthId, factors: rope.factors, quality: BK.lineQuality(rope) }
      : { present: false, status: 'missing' };
  }
  const independent = BK.recomputeFromNecessary({
    necessary,
    speed: state.ship.speed,
    stats: state.stats,
    duration: state.t,
    parTime: state.scenario.parTime,
  });
  assert.equal(independent.complete, engineCard.complete);
  assert.equal(independent.total, engineCard.total, '独立复算总分必须与引擎成绩单相同');
  assert.equal(independent.grade, engineCard.grade);
  assert.ok(independent.total < 70, '提前离位局面不应拿到合格成绩');

  // 对照：标准局面的完整成绩单显著更高，复盘可看出变化
  const standard = BK.playCopy(copyById('command-copy.standard-wind-shift')).state;
  assert.ok(BK.computeScorecard(standard).total > independent.total + 30);
});

test('处置决策由船员可达位置决定：主局面松缆重靠，练习局面补站稳船', () => {
  const main = BK.createState('dual-bollard-ferry-wind-shift');
  main.ship.cx = 32; main.ship.cy = 18; main.ship.speed = 0; main.ship.targetSpeed = 0;
  BK.issueLineOrder(main, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  for (let i = 0; i < 25; i++) BK.step(main, 0.1);
  main.wind.shifted = true; main.wind.lateral = 0.95;
  const dMain = BK.decideRecovery(main);
  assert.equal(dMain.decision, 'slack-reberth');
  assert.equal(dMain.targetBollardId, 'R_STERN');
  assert.ok(dMain.reachableCount >= 1);

  const practice = BK.createState('practice-stabilize');
  practice.ship.cx = 32; practice.ship.cy = 18; practice.ship.speed = 0; practice.ship.targetSpeed = 0;
  BK.issueLineOrder(practice, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  for (let i = 0; i < 25; i++) BK.step(practice, 0.1);
  practice.wind.shifted = true; practice.wind.lateral = 0.95;
  const dPractice = BK.decideRecovery(practice);
  assert.equal(dPractice.decision, 'add-stabilizer');
  assert.equal(dPractice.reachableCount, 0, '练习局面中 R_STERN 对全体船员都不可及');
  assert.ok(dPractice.reach.every((r) => r.ok === false));
});

test('练习副本：补稳路径真正建立补缆并通关，成绩轨迹不同于标准副本', () => {
  const { state } = BK.playCopy(copyById('command-copy.practice-stabilize'));
  const card = BK.computeScorecard(state);
  assert.equal(card.complete, true);
  assert.equal(state.stats.recoveryPath, 'add-stabilizer');
  const mid = state.lines.find((r) => r.id === 'rope-mid-1');
  assert.ok(mid && mid.status === 'secured', '补横缆必须实际系紧以站稳船');
  assert.equal(mid.berthId, 'berth-R');
  const moved = state.events.some((e) => e.type === 'crew-arrived' && e.crewId === 'crew-rover');
  assert.ok(moved, '陈岸必须完成向新尾站位的换位');
  const standard = BK.playCopy(copyById('command-copy.standard-wind-shift')).state;
  assert.notDeepEqual(state.history.map((h) => h.tag), standard.history.map((h) => h.tag));
  assert.ok(card.total >= 90);
});

test('撤回只在泊位一侧：泊位在途缆令可撤回，船侧车令被拒，已系紧不可撤回', () => {
  const state = BK.createState('dual-bollard-ferry-wind-shift');
  state.ship.cy = 18; state.ship.speed = 0; state.ship.targetSpeed = 0;
  const order = BK.issueLineOrder(state, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  const wd = BK.withdrawCommand(state, order.command.id);
  assert.equal(wd.ok, true);
  assert.equal(BK.ropeById(state, order.rope.id).status, 'retracted');
  // 撤回后绳实例仍保留身份与所属泊位台账
  const retracted = BK.ropeById(state, order.rope.id);
  assert.equal(retracted.id, 'rope-bow-1');
  assert.equal(retracted.berthId, 'berth-R');

  const throttle = BK.applyCommand(state, { type: 'throttle', value: 0.3 });
  const wdShip = BK.withdrawCommand(state, throttle.command.id);
  assert.equal(wdShip.ok, false);
  assert.equal(wdShip.code, 'withdraw-only-berth-channel');

  const order2 = BK.issueLineOrder(state, { slot: 'stern', bollardId: 'L_STERN', crewId: 'crew-stern' });
  for (let i = 0; i < 30; i++) BK.step(state, 0.1);
  assert.equal(BK.ropeById(state, order2.rope.id).status, 'secured');
  const wdSecured = BK.withdrawCommand(state, order2.command.id);
  assert.equal(wdSecured.ok, false);
  assert.equal(wdSecured.code, 'command-already-settled');
});

test('放开过早会失去已建立的约束，成绩单随即变为未完成', () => {
  const state = BK.createState('dual-bollard-ferry-wind-shift');
  state.ship.cy = 18; state.ship.speed = 0; state.ship.targetSpeed = 0;
  const order = BK.issueLineOrder(state, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  for (let i = 0; i < 25; i++) BK.step(state, 0.1);
  const rope = BK.ropeById(state, order.rope.id);
  assert.equal(rope.status, 'secured');
  const before = BK.computeScorecard(state);
  assert.equal(before.checks[0].ok, true);
  const rel = BK.releaseLine(state, rope.id, '验收：过早放开');
  assert.equal(rel.ok, true);
  const after = BK.computeScorecard(state);
  assert.equal(after.checks[0].ok, false);
  assert.equal(after.complete, false);
  assert.ok(after.total < before.total);
  assert.equal(state.bollards.find((b) => b.id === 'R_BOW').occupiedBy, null);
  assert.equal(state.stats.earlyReleases, 1);
});

test('接缆成功取决于站位、时机与船速三因素', () => {
  // 船速过高：拒接
  const fast = BK.createState('dual-bollard-ferry-wind-shift');
  fast.ship.speed = 1.2; fast.ship.targetSpeed = 1.2;
  const o1 = BK.issueLineOrder(fast, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  for (let i = 0; i < 20; i++) BK.step(fast, 0.1);
  const r1 = BK.ropeById(fast, o1.rope.id);
  assert.equal(r1.status, 'rejected');
  assert.equal(r1.attach.speed.ok, false);

  // 站位不可及：指令直接拒绝
  const far = BK.createState('practice-stabilize');
  const o2 = BK.issueLineOrder(far, { slot: 'stern', bollardId: 'R_STERN', crewId: 'crew-bow' });
  assert.equal(o2.ok, false);
  assert.equal(o2.code, 'crew-unreachable');

  // 时机偏差过大：抛空
  const miss = BK.createState('dual-bollard-ferry-wind-shift');
  miss.ship.cy = 24; miss.ship.speed = 0; miss.ship.targetSpeed = 0;
  const o3 = BK.issueLineOrder(miss, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  for (let i = 0; i < 20; i++) BK.step(miss, 0.1);
  const r3 = BK.ropeById(miss, o3.rope.id);
  assert.equal(r3.status, 'rejected');
  assert.equal(r3.attach.timing.ok, false);
});

test('完成靠泊需核对所有必要缆位：缺一不可，且结算船速必须达标', () => {
  const state = BK.createState('dual-bollard-ferry-wind-shift');
  state.ship.cy = 18; state.ship.speed = 0; state.ship.targetSpeed = 0;
  const o1 = BK.issueLineOrder(state, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
  for (let i = 0; i < 25; i++) BK.step(state, 0.1);
  const onlyBow = BK.computeScorecard(state);
  assert.equal(onlyBow.complete, false);
  assert.equal(onlyBow.necessaryCount, 1);

  const o2 = BK.issueLineOrder(state, { slot: 'stern', bollardId: 'L_STERN', crewId: 'crew-stern' });
  for (let i = 0; i < 25; i++) BK.step(state, 0.1);
  state.ship.speed = 0;
  const both = BK.computeScorecard(state);
  assert.equal(both.complete, true);
  assert.equal(both.necessaryCount, 2);

  // 缆位齐但船速超结算阈值仍不算完成
  state.ship.speed = 1.0;
  const fastSettle = BK.computeScorecard(state);
  assert.equal(fastSettle.complete, false);
  assert.equal(fastSettle.speedOk, false);
});
