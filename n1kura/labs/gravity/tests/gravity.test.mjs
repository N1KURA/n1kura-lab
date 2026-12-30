/* N1KURA LAB — GRAVITY LAB — tests/gravity.test.mjs
 * Node-прогон самопроверки (тот же набор, что кнопка в UI) + бенчмарк.
 * Запуск:  node labs/gravity/tests/gravity.test.mjs
 * Код выхода 1 — если хоть одна проверка провалена. */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/metrics.js');
require('../js/sim/nbody.js');
require('../js/sim/integrators.js');
require('../js/sim/presets.js');
require('../js/sim/selftest.js');

const NK = globalThis.N1KURA;
const results = NK.sim.selftest.run();

let fail = 0;
console.log('=== N1KURA GRAVITY LAB — самопроверка ===');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
  if (r.detail) console.log(`      ${r.detail}`);
  if (!r.pass) fail++;
}

// бенчмарк производительности
const { NBodySystem, presets } = NK.sim;
const rng = NK.core.makeRng('bench');
const bench = presets.chaos(rng, 24);
const t0 = performance.now();
const STEPS = 1000;
for (let k = 0; k < STEPS; k++) bench.step('verlet', 0.01, 1, 2);
const ms = performance.now() - t0;
console.log(`=== Бенчмарк: ${bench.n} тел × ${STEPS} шагов Verlet — ${ms.toFixed(0)} мс (${(STEPS / (ms / 1000)).toFixed(0)} шагов/с) ===`);

if (fail) {
  console.log(`=== ИТОГ: ${fail} проверок провалено ===`);
  process.exit(1);
}
console.log('=== ИТОГ: все проверки пройдены ===');
