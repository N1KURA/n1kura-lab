/* N1KURA LAB — OBSERVATORY — tests/observatory.test.mjs
 * Тесты платформы: реестр и агрегация, импорт JSON, сравнение, серии по
 * seed'ам (детерминизм и осмысленность), CSV, журнал наблюдений.
 * Запуск: node labs/observatory/tests/observatory.test.mjs (код 1 при провале). */
import { createRequire } from 'node:module';

// shim localStorage до загрузки модулей
const storeMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
  setItem: (k, v) => { storeMap.set(k, String(v)); },
  removeItem: (k) => { storeMap.delete(k); }
};

const require = createRequire(import.meta.url);
require('../../../core/rng.js');
require('../../../core/metrics.js');
require('../../../core/grid.js');
require('../../../core/runstore.js');
require('../../../core/spatial.js');
require('../../swarm/js/sim/pheromone.js');
require('../../swarm/js/sim/world.js');
require('../../swarm/js/sim/colony.js');
require('../../swarm/js/sim/arenas.js');
require('../../alife/js/sim/genome.js');
require('../../alife/js/sim/world.js');
require('../../alife/js/sim/population.js');
require('../../mind/js/sim/world.js');
require('../../mind/js/sim/agent.js');
require('../../mind/js/sim/swarm.js');
require('../js/series.js');
require('../js/notes.js');

const NK = globalThis.N1KURA;
const store = new NK.core.RunStore('obs-test', 20);
const results = [];

const mkMetrics = (n, fn) => {
  const times = [], density = [];
  for (let i = 0; i < n; i++) { times.push(i * 10); density.push(fn(i * 10)); }
  return { times, series: { density } };
};

async function main() {
  const test = (name, fn) => {
    // fn может быть sync или async — нормализуем
    Promise.resolve().then(fn).then(
      (r) => { results.push({ name, pass: !!r.pass, detail: r.detail || '' }); checkDone(); },
      (e) => { results.push({ name, pass: false, detail: 'ошибка: ' + e.message }); checkDone(); }
    );
  };
  let expected = 0;
  let finished = false;
  const checkDone = () => {
    if (finished && results.length >= expected) report();
  };

  // ---------- синхронные ----------
  expected++;
  test('Реестр: прогоны сохраняются и группируются по лабораториям', () => {
    store.saveRun({ lab: 'gravity', algoVersion: '1.0.0-mvp', seed: 'g1', mode: '',
      config: {}, metrics: mkMetrics(50, (t) => t / 10) });
    store.saveRun({ lab: 'gravity', algoVersion: '1.0.0-mvp', seed: 'g2', mode: '',
      config: {}, metrics: mkMetrics(50, (t) => t / 20) });
    store.saveRun({ lab: 'mind', algoVersion: '1.0.0-mvp', seed: 'm1', mode: 'signals',
      config: {}, metrics: mkMetrics(40, (t) => Math.sin(t / 100)) });
    const all = store.listRuns();
    const groups = {};
    for (const r of all) groups[r.lab] = (groups[r.lab] || 0) + 1;
    return { pass: all.length === 3 && groups.gravity === 2 && groups.mind === 1,
             detail: JSON.stringify(groups) };
  });

  expected++;
  test('Импорт: JSON-экспорт лаборатории восстанавливается в реестре', () => {
    const exported = { lab: 'swarm', algoVersion: '1.0.0-mvp', mode: 'bridge', seed: 'imp-1',
      config: { agents: 80 }, metrics: { times: [0, 10, 20], series: { collected: [0, 3, 7] } } };
    const rec = store.saveRun(exported);
    const back = store.getRun(rec.id);
    return { pass: !!back && back.lab === 'swarm' && back.seed === 'imp-1' &&
             back.config.agents === 80 && back.metrics.times.length === 3,
             detail: `id=${rec ? rec.id : '—'}, lab=${back?.lab}, seed=${back?.seed}` };
  });

  expected++;
  test('CSV: реестр экспортируется с заголовком и строкой на прогон', () => {
    const csv = NK.core.RunStore.runsToCSV(store.listRuns());
    const lines = csv.trim().split('\n');
    return { pass: lines[0] === 'lab,mode,seed,algoVersion,savedAt,points' &&
             lines.length === store.listRuns().length + 1,
             detail: `${lines.length} строк (заголовок + ${lines.length - 1} прогонов)` };
  });

  expected++;
  test('Сравнение: идентичные траектории с одной каденцией → σ=0', () => {
    const a = store.saveRun({ lab: 'test', algoVersion: '1', seed: 'c1', mode: '',
      config: {}, metrics: mkMetrics(50, (t) => Math.sin(t / 50)) });
    const b = store.saveRun({ lab: 'test', algoVersion: '1', seed: 'c2', mode: '',
      config: {}, metrics: mkMetrics(50, (t) => Math.sin(t / 50)) });
    const res = store.compare([a.id, b.id], 'density');
    const maxSigma = Math.max(...res.sigmaCurve.map((v) => Number.isFinite(v) ? v : 0));
    return { pass: maxSigma < 1e-9, detail: `max σ=${maxSigma.toExponential(2)}` };
  });

  expected++;
  test('Версия алгоритма: все прогоны несут algoVersion', () => {
    const all = store.listRuns();
    return { pass: all.length > 0 && all.every((r) => (r.algoVersion || '').length > 0),
             detail: `${all.length} прогонов` };
  });

  expected++;
  test('Журнал наблюдений: добавление и удаление', () => {
    const notes = new NK.lab.NotesJournal('obs-notes-test');
    const n = notes.add('гипотеза', 'сигналы помогают при редких ресурсах');
    const after = notes.list();
    const removed = notes.remove(n.id);
    return { pass: after.length === 1 && after[0].tag === 'гипотеза' && removed,
             detail: `добавлена и удалена 1 заметка (текущих ${notes.list().length})` };
  });

  // ---------- async: серии ----------
  expected++;
  test('Серия Swarm-bridge: n=3, shortShare в [0,1], повтор детерминирован', async () => {
    const r1 = await NK.series.runSeries({ protocol: 'swarm-bridge', runs: 3, steps: 1500 });
    const r2 = await NK.series.runSeries({ protocol: 'swarm-bridge', runs: 3, steps: 1500 });
    const shares = r1.results.map((r) => r.shortShare);
    return { pass: r1.results.length === 3 &&
             shares.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
             JSON.stringify(r1.results) === JSON.stringify(r2.results) &&
             JSON.stringify(r1.summary) === JSON.stringify(r2.summary),
             detail: `shortShare=[${shares.map((v) => v.toFixed(2)).join(', ')}], mean=${r1.summary.shortShare.mean.toFixed(3)}; повтор серии побитово совпал` };
  });

  expected++;
  test('Серия ALife-стабильность: n=2, популяция > 0, аудит замкнут', async () => {
    const r = await NK.series.runSeries({ protocol: 'alife-stable', runs: 2, steps: 1200 });
    const pops = r.results.map((x) => x.population);
    const audits = r.results.map((x) => x.audit);
    return { pass: pops.every((p) => p > 0) && audits.every((a) => a < 1),
             detail: `популяции=[${pops.join(', ')}], аудиты=[${audits.map((a) => a.toExponential(1)).join(', ')}]` };
  });

  expected++;
  test('Серия Mind (пары сигналы вкл/выкл): выигрыш сигналов — число', async () => {
    const r = await NK.series.runSeries({ protocol: 'mind-signals', runs: 1, steps: 1500 });
    return { pass: r.results.length === 2 &&
             r.results.some((x) => x.variant === 'on') &&
             r.results.some((x) => x.variant === 'off') &&
             Number.isFinite(r.extra.gainMean),
             detail: `варианты on/off по seed, gainMean=×${r.extra.gainMean.toFixed(2)}` };
  });

  finished = true;
  checkDone();
}

function report() {
  let fail = 0;
  console.log('=== N1KURA OBSERVATORY — тесты платформы ===');
  for (const r of results) {
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
    if (r.detail) console.log(`      ${r.detail}`);
    if (!r.pass) fail++;
  }
  console.log(`=== ИТОГ: ${fail ? fail + ' провалено' : 'все проверки пройдены'} ===`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error('CI FAIL: ' + e.message);
  process.exit(1);
});
