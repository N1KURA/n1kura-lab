/* N1KURA LAB — GENESIS ENGINE — tests/genesis.test.mjs
 * Node-прогон самопроверки + бенчмарки.
 * Запуск:  node labs/genesis/tests/genesis.test.mjs  (код выхода 1 при провале) */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/metrics.js');
require('../../../core/grid.js');
require('../../../core/runstore.js');
require('../js/sim/life.js');
require('../js/sim/grayscott.js');
require('../js/sim/patterns.js');
require('../js/sim/selftest.js');

const NK = globalThis.N1KURA;
const results = NK.sim.selftest.run();

let fail = 0;
console.log('=== N1KURA GENESIS ENGINE — самопроверка ===');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
  if (r.detail) console.log(`      ${r.detail}`);
  if (!r.pass) fail++;
}

// бенчмарки
const { LifeSim, GrayScottSim } = NK.sim;
const rng = NK.core.makeRng('bench');
const t0 = performance.now();
const life = new LifeSim(256, 256);
life.randomize(rng, 0.28);
for (let k = 0; k < 500; k++) life.step();
const t1 = performance.now();
const gs = new GrayScottSim(256, 256, GrayScottSim.PRESETS.coral);
gs.seedRandom(rng, 6);
for (let k = 0; k < 100; k++) gs.step();
const t2 = performance.now();
console.log(`=== Бенчмарк: Life 256² × 500 шагов — ${(t1 - t0).toFixed(0)} мс (${(500000 / (t1 - t0)).toFixed(0)} ген/с) ===`);
console.log(`=== Бенчмарк: Gray-Scott 256² × 100 шагов — ${(t2 - t1).toFixed(0)} мс (${(100000 / (t2 - t1)).toFixed(0)} шаг/с) ===`);

if (fail) {
  console.log(`=== ИТОГ: ${fail} проверок провалено ===`);
  process.exit(1);
}
console.log('=== ИТОГ: все проверки пройдены ===');
