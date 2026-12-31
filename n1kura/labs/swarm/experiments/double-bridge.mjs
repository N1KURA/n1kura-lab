/* N1KURA LAB — SWARM INTELLIGENCE — experiments/double-bridge.mjs
 * Статистический протокол эксперимента «двойной мост» (Deneubourg, 1990).
 * Один запуск не даёт научного вывода — здесь выполняется серия независимых
 * запусков с разными seed и рассчитывается:
 *   mean, выборочная σ, 95% доверительный интервал (t-Стьюдент),
 *   доля запусков, где колония выбрала короткую ветвь (shortShare > 0.5).
 * Результаты сохраняются в results-double-bridge.json (включая seed и параметры
 * каждого запуска — эксперимент воспроизводим).
 *
 * Запуск: node labs/swarm/experiments/double-bridge.mjs [--runs 30] [--steps 6000] */
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/grid.js');
require('../../../core/metrics.js');
require('../js/sim/pheromone.js');
require('../js/sim/world.js');
require('../js/sim/colony.js');
require('../js/sim/arenas.js');

const NK = globalThis.N1KURA;

const args = process.argv.slice(2);
const getArg = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const RUNS = Math.max(10, getArg('runs', 30));
const STEPS = Math.max(1000, getArg('steps', 6000));

console.log(`=== Двойной мост: ${RUNS} независимых запусков × ${STEPS} шагов ===`);
const t0 = performance.now();

const runs = [];
for (let k = 0; k < RUNS; k++) {
  const seed = 'db-' + k; // разные seed — независимые прогоны
  const a = NK.sim.arenas.build('bridge', seed, {});
  for (let s = 0; s < STEPS; s++) a.colony.step(a.rng);
  const share = a.colony.shortShare();
  runs.push({
    seed, steps: STEPS,
    shortShare: Number.isFinite(share) ? share : null,
    collected: a.colony.collected,
    foodLeft: a.world.foodTotal
  });
  if ((k + 1) % 10 === 0) console.log(`  выполнено ${k + 1}/${RUNS}`);
}

const shares = runs.map((r) => r.shortShare).filter((v) => Number.isFinite(v));
const n = shares.length;
const mean = shares.reduce((a, b) => a + b, 0) / n;
const sigma = Math.sqrt(shares.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
// t-квантиль Стьюдента для 95% ДИ (df = n−1); для n≥30 норм-аппроксимация 1.96 близка,
// используем точные константы для малых n
const tTable = { 9: 2.262, 14: 2.145, 19: 2.093, 24: 2.064, 29: 2.045, 39: 2.023, 49: 2.010 };
const tcrit = tTable[Math.min(49, Math.max(9, n - 1))] ?? 1.96;
const ci95 = [mean - tcrit * sigma / Math.sqrt(n), mean + tcrit * sigma / Math.sqrt(n)];
const shortWins = runs.filter((r) => r.shortShare !== null && r.shortShare > 0.5).length;
const medianShare = (() => {
  const s = [...shares].sort((a, b) => a - b);
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
})();

console.log(`\n=== Результаты (n=${n} запусков с данными, ${STEPS} шагов каждый) ===`);
console.log(`доля короткой ветви: mean=${mean.toFixed(3)}, σ=${sigma.toFixed(3)}, медиана=${medianShare.toFixed(3)}`);
console.log(`95% ДИ (t-Стьюдент, df=${n - 1}): [${ci95[0].toFixed(3)}, ${ci95[1].toFixed(3)}]`);
console.log(`запусков с выбором короткой ветви (share>0.5): ${shortWins}/${n}`);
console.log(`собрано еды: mean=${(runs.reduce((a, r) => a + r.collected, 0) / n).toFixed(0)}`);
console.log(`время: ${((performance.now() - t0) / 1000).toFixed(1)} с`);

const report = {
  experiment: 'double-bridge',
  lab: 'swarm',
  algoVersion: '1.0.0-mvp',
  protocol: { runs: RUNS, stepsPerRun: STEPS, window: 200, branchZones: 'arenas.buildDoubleBridge' },
  results: { n, mean, sigma, median: medianShare, ci95, shortWins, shortWinsRatio: shortWins / n },
  runs,
  savedAt: new Date().toISOString()
};
mkdirSync(new URL('../experiments/', import.meta.url), { recursive: true });
const outPath = new URL('results-double-bridge.json', import.meta.url);
writeFileSync(outPath, JSON.stringify(report, null, 1));
console.log(`Результаты сохранены: ${outPath.pathname}`);
