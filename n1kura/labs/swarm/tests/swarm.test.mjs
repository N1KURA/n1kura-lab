/* N1KURA LAB — SWARM INTELLIGENCE — tests/swarm.test.mjs
 * Node-прогон самопроверки + бенчмарк.
 * Запуск:  node labs/swarm/tests/swarm.test.mjs  (код выхода 1 при провале) */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/metrics.js');
require('../../../core/grid.js');
require('../../../core/runstore.js');
require('../js/sim/pheromone.js');
require('../js/sim/world.js');
require('../js/sim/colony.js');
require('../js/sim/arenas.js');
require('../js/sim/selftest.js');

const NK = globalThis.N1KURA;
const results = NK.sim.selftest.run();

let fail = 0;
console.log('=== N1KURA SWARM INTELLIGENCE — самопроверка ===');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
  if (r.detail) console.log(`      ${r.detail}`);
  if (!r.pass) fail++;
}

const { arenas } = NK.sim;
const a = arenas.build('forage', 'bench', { agents: 400 });
const t0 = performance.now();
for (let k = 0; k < 1000; k++) a.colony.step(a.rng);
const ms = performance.now() - t0;
console.log(`=== Бенчмарк: 400 агентов × 1000 шагов (256²) — ${ms.toFixed(0)} мс (${(1000000 / (ms)).toFixed(0)} агенто-шагов/с) ===`);

if (fail) {
  console.log(`=== ИТОГ: ${fail} проверок провалено ===`);
  process.exit(1);
}
console.log('=== ИТОГ: все проверки пройдены ===');
