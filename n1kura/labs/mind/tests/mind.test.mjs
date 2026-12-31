/* N1KURA LAB — EMERGENT MIND — tests/mind.test.mjs
 * Node-прогон самопроверки + бенчмарк.
 * Запуск:  node labs/mind/tests/mind.test.mjs  (код выхода 1 при провале) */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/metrics.js');
require('../../../core/grid.js');
require('../../../core/runstore.js');
require('../../../core/spatial.js');
require('../js/sim/world.js');
require('../js/sim/agent.js');
require('../js/sim/swarm.js');
require('../js/sim/selftest.js');

const NK = globalThis.N1KURA;
const results = NK.sim.selftest.run();

let fail = 0;
console.log('=== N1KURA EMERGENT MIND — самопроверка ===');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
  if (r.detail) console.log(`      ${r.detail}`);
  if (!r.pass) fail++;
}

const { MindWorld, MindSwarm } = NK.sim;
const world = new MindWorld(256, 256, 'bench', 8);
const swarm = new MindSwarm(world, { agents: 300, seedStr: 'bench' });
swarm.connect();
const rng = NK.core.makeRng('bench');
const t0 = performance.now();
for (let k = 0; k < 1000; k++) swarm.step(rng);
const ms = performance.now() - t0;
console.log(`=== Бенчмарк: 300 агентов × 1000 шагов (256²) — ${ms.toFixed(0)} мс (${(1000000 / ms).toFixed(0)} агенто-шагов/с) ===`);

if (fail) {
  console.log(`=== ИТОГ: ${fail} проверок провалено ===`);
  process.exit(1);
}
console.log('=== ИТОГ: все проверки пройдены ===');
