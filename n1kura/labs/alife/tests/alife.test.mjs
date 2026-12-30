/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — tests/alife.test.mjs
 * Node-прогон самопроверки + бенчмарк.
 * Запуск:  node labs/alife/tests/alife.test.mjs  (код выхода 1 при провале) */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/metrics.js');
require('../../../core/grid.js');
require('../../../core/runstore.js');
require('../../../core/spatial.js');
require('../js/sim/genome.js');
require('../js/sim/world.js');
require('../js/sim/population.js');
require('../js/sim/selftest.js');

const NK = globalThis.N1KURA;
const results = NK.sim.selftest.run();

let fail = 0;
console.log('=== N1KURA ARTIFICIAL LIFE 2.0 — самопроверка ===');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
  if (r.detail) console.log(`      ${r.detail}`);
  if (!r.pass) fail++;
}

const { LifeWorld, Population } = NK.sim;
const world = new LifeWorld(256, 256, 'bench');
const pop = new Population(world, {});
const rng = NK.core.makeRng('bench');
pop.spawnInitial(rng, 300);
const t0 = performance.now();
for (let k = 0; k < 1000; k++) { world.step(); pop.step(rng); }
const ms = performance.now() - t0;
console.log(`=== Бенчмарк: 1000 шагов (старт 300, 256²) — ${ms.toFixed(0)} мс (${(1000 / (ms / 1000)).toFixed(0)} шагов/с) ===`);

if (fail) {
  console.log(`=== ИТОГ: ${fail} проверок провалено ===`);
  process.exit(1);
}
console.log('=== ИТОГ: все проверки пройдены ===');
