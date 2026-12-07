// 输入副本回放追踪：node tools/trace.mjs inputs/xxx.json
// 打印每秒船位/船速/风/缆绳状态与关键事件，用于标定脚本时序。
import '../src/shared/core.js';
import { readFile } from 'node:fs/promises';

const file = process.argv[2] || 'inputs/command-copy.standard-wind-shift.json';
const copy = JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const BK = globalThis.BK;
const v = BK.validateCopy(copy);
if (!v.ok) { console.error('副本非法', v.errors); process.exit(1); }

const state = BK.createState(copy.scenarioId);
BK.startReplay(state, copy);
const dt = 0.1;
const maxAt = Math.max(...copy.commands.map((c) => c.at));
let nextPrint = 0;
let guard = 0;
while (state.t < maxAt + 8 && guard < 100000) {
  BK.step(state, dt);
  guard++;
  if (state.t >= nextPrint) {
    nextPrint += 1;
    const ropes = state.lines.map((r) => `${r.id}:${r.status}${r.status === 'throwing' ? '(' + Math.round(r.progress * 100) + '%)' : ''}${r.factors ? ' f=' + JSON.stringify(r.factors) : ''}`).join(' | ');
    console.log(
      `t=${state.t.toFixed(1).padStart(5)} cy=${state.ship.cy.toFixed(2)} cx=${state.ship.cx.toFixed(2)} yaw=${state.ship.yaw.toFixed(3)} spd=${state.ship.speed.toFixed(2)} tgt=${state.ship.targetSpeed.toFixed(2)} wind=${state.wind.shifted ? 'SHIFT' : 'init'} lat=${state.wind.lateral.toFixed(2)} | ${ropes || 'no-rope'}`
    );
  }
}
console.log('\n== 事件 ==');
for (const e of state.events) console.log(`[${e.t}] ${e.type} ${e.text}`);
const card = BK.computeScorecard(state);
console.log('\n== 成绩单 ==');
console.log(JSON.stringify({ total: card.total, grade: card.grade, complete: card.complete, checks: card.checks.map((c) => ({ slot: c.slot, ok: c.ok, rope: c.ropeId, bollard: c.bollardId, q: c.quality })), breakdown: card.breakdown, deductions: card.deductions, bonuses: card.bonuses }, null, 1));
console.log('\n== 历史 ==');
for (const h of state.history) console.log(`t=${h.t} ${h.tag} -> ${h.total} ${h.grade} complete=${h.complete}`);
