// 船位/船速轨迹实验：node tools/approach-lab.mjs inputs/<copy>.json [printStep]
import '../src/shared/core.js';
import { readFile } from 'node:fs/promises';

const file = process.argv[2] || 'inputs/command-copy.standard-wind-shift.json';
const step = Number(process.argv[3] || 0.5);
const copy = JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const BK = globalThis.BK;
const state = BK.createState(copy.scenarioId);
BK.startReplay(state, copy);
let next = 0;
for (let i = 0; i < 4000; i++) {
  BK.step(state, 0.1);
  if (state.t >= next) {
    next += step;
    const ropes = state.lines.map((r) => `${r.id}:${r.status}${r.attach ? '/align' + r.attach.timing.alignErr : ''}`).join(' ');
    console.log(`t=${state.t.toFixed(1).padStart(5)} cy=${state.ship.cy.toFixed(2)} spd=${state.ship.speed.toFixed(2)} tgt=${state.ship.targetSpeed.toFixed(2)} ${ropes}`);
  }
  if (state.t > 20) break;
}
