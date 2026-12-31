/* N1KURA LAB — core/tests/core.test.mjs
 * Тесты ядра Observatory: RunStore (временное выравнивание сравнения),
 * MetricsRecorder (статистика, NaN), rng (детерминизм), grid (хеш).
 * Запуск: node n1kura/core/tests/core.test.mjs (код выхода 1 при провале). */
import { createRequire } from 'node:module';

// shim localStorage для Node (RunStore хранит прогоны в localStorage)
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); }
};

const require = createRequire(import.meta.url);
require('../rng.js');
require('../metrics.js');
require('../grid.js');
require('../runstore.js');
require('../spatial.js');

const NK = globalThis.N1KURA;
const results = [];
const test = (name, fn) => {
  try {
    const r = fn();
    results.push({ name, pass: !!r.pass, detail: r.detail || '' });
  } catch (e) {
    results.push({ name, pass: false, detail: 'ошибка: ' + e.message });
  }
};

// ---------- RunStore: временное выравнивание ----------
const store0 = new NK.core.RunStore('audit-test', 10);
// Две идентичные «симуляции»: одна пишет каждые 10 шагов, другая — каждые 20.
// Истинная траектория метрики: v(t) = 0.1·t.
const mkMetrics = (tStart, tEnd, dt) => {
  const times = [], density = [];
  for (let t = tStart; t <= tEnd; t += dt) { times.push(t); density.push(0.1 * t + 0.02 * Math.sin(t)); }
  return { times, series: { density } };
};
{
  const a = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 's', mode: '',
    config: {}, metrics: mkMetrics(0, 1000, 10) });
  const b = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 's2', mode: '',
    config: {}, metrics: mkMetrics(0, 1000, 20) });
  const res = store0.compare([a.id, b.id], 'density');
  // главное: σ между кривыми на общем гриде ≈ 0 (кривые описывают одну траекторию)
  const maxSigma = Math.max(...res.sigmaCurve.map((v) => Number.isFinite(v) ? v : 0));
  // и обе кривые проходят через «истинное» значение в середине диапазона
  const mid = Math.floor(res.times.length / 2);
  const tMid = res.times[mid];
  const truth = 0.1 * tMid + 0.02 * Math.sin(tMid);
  const devMid = res.curves.map((c) => Math.abs(c.values[mid] - truth));
  test('RunStore: сравнение по времени (каденции 10 и 20 шагов)', () => ({
    pass: maxSigma < 0.05 && Math.max(...devMid) < 0.05,
    detail: `max σ между кривыми ${maxSigma.toExponential(2)} (допуск 0.05); отклонение от истинной траектории в середине ${Math.max(...devMid).toFixed(4)}`
  }));
}
test('RunStore: несопоставимые диапазоны дают предупреждение', () => {
  const a = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 'sa', mode: '',
    config: {}, metrics: mkMetrics(0, 1000, 10) });
  const b = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 'sb', mode: '',
    config: {}, metrics: mkMetrics(900, 1000, 10) });
  const res = store0.compare([a.id, b.id], 'density');
  return { pass: res.note.includes('меньше четверти'), detail: res.note || '(нет note)' };
});
test('RunStore: немонотонные временные метки отклоняются', () => {
  const bad = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 'sc', mode: '',
    config: {}, metrics: { times: [0, 5, 3, 10], series: { density: [1, 2, 3, 4] } } });
  let threw = false;
  try { store0.compare([bad.id, bad.id], 'density'); } catch (e) { threw = e.message.includes('монотонны'); }
  return { pass: threw, detail: threw ? 'выброшена ошибка о немонотонности' : 'ошибка не выброшена' };
});

// ---------- MetricsRecorder ----------
test('MetricsRecorder: stats корректны и NaN-устойчивы', () => {
  const rec = new NK.core.MetricsRecorder(['x']);
  const vals = [1, 2, NaN, 4, 6, 3];
  vals.forEach((v, i) => rec.sample(i, { x: v }));
  const st = rec.stats('x');
  const finite = [1, 2, 4, 6, 3];
  const mean = finite.reduce((a, b) => a + b, 0) / finite.length;
  const sigma = Math.sqrt(finite.reduce((a, b) => a + (b - mean) ** 2, 0) / (finite.length - 1));
  const ok = st.n === 5 && st.nNaN === 1 && Math.abs(st.mean - mean) < 1e-12 &&
    Math.abs(st.sigma - sigma) < 1e-12 && st.min === 1 && st.max === 6 &&
    st.t0 === 0 && st.t1 === 5;
  return { pass: ok, detail: `n=${st.n}, nNaN=${st.nNaN}, mean=${st.mean}, σ=${st.sigma.toFixed(3)}, min=${st.min}, max=${st.max}` };
});
test('MetricsRecorder: одинаковые данные → одинаковая статистика (повторяемость)', () => {
  const mk = () => {
    const rec = new NK.core.MetricsRecorder(['v']);
    for (let i = 0; i < 100; i++) rec.sample(i, { v: Math.sin(i * 0.1) });
    return JSON.stringify(rec.stats('v'));
  };
  return { pass: mk() === mk(), detail: 'две одинаковые записи дают одинаковый JSON статистики' };
});
test('MetricsRecorder: децимация ограничивает размер и сохраняет форму/границы ряда', () => {
  const rec = new NK.core.MetricsRecorder(['v']);
  for (let i = 0; i < 60000; i++) rec.sample(i, { v: i * 0.001 }); // монотонный ряд
  const st = rec.stats('v');
  // форма: монотонность сохраняется (каждая следующая выборка ≥ предыдущей)
  let monotone = true, prev = -Infinity;
  for (const v of rec.series.v) { if (v < prev - 1e-12) { monotone = false; break; } prev = v; }
  const ok = rec.count() <= 20000 && monotone && Math.abs(st.min - 0) < 0.05 &&
    Math.abs(st.max - 59.999) < 0.1;
  return { pass: ok, detail: `выборок ${rec.count()} (лимит 20000), форма монотонна=${monotone}, min=${st.min.toFixed(2)}, max=${st.max.toFixed(2)}; каскадная децимация сохраняет форму, но НЕ равномерную плотность — задокументировано` };
});

// ---------- rng и grid ----------
test('rng: одинаковый seed → одинаковая последовательность, разные seed различаются', () => {
  const a = NK.core.makeRng('core-a'), b = NK.core.makeRng('core-a'), c = NK.core.makeRng('core-b');
  const sa = Array.from({ length: 64 }, () => a());
  const sb = Array.from({ length: 64 }, () => b());
  const sc = Array.from({ length: 64 }, () => c());
  return { pass: sa.every((v, i) => v === sb[i]) && sa.some((v, i) => v !== sc[i]),
           detail: `64 значения совпадают побитово, hash=${NK.core.hashValue(sa)}` };
});
test('rng: seed в качестве строки и числа эквивалентны (String(seedStr))', () => {
  const a = NK.core.makeRng(12345), b = NK.core.makeRng('12345');
  return { pass: a() === b() && a() === b(), detail: 'makeRng(12345) и makeRng("12345") совпадают' };
});
test('grid: hashField стабилен и чувствителен к изменениям', () => {
  const f = new Float32Array(256);
  for (let i = 0; i < 256; i++) f[i] = i * 0.01;
  const h1 = NK.core.grid.hashField(f);
  f[100] += 1e-3;
  const h2 = NK.core.grid.hashField(f);
  const h3 = NK.core.grid.hashField(f);
  return { pass: h1 !== h2 && h2 === h3, detail: `h1=${h1}, h2=${h2}, h3=${h3} (стабилен)` };
});
test('SpatialHash: запрос находит вставленные объекты в радиусе', () => {
  const h = new NK.core.SpatialHash(256, 256, 32);
  h.insert(50, 50, 0); h.insert(60, 55, 1); h.insert(200, 200, 2);
  const found = new Set();
  h.query(55, 52, 15, (id) => found.add(id));
  return { pass: found.has(0) && found.has(1) && !found.has(2),
           detail: `найдено: ${[...found].join(',')}` };
});

// NaN в симуляционных данных RunStore: кривые с NaN в хвосте
test('RunStore: NaN в хвосте кривой не ломает статистику', () => {
  const m = mkMetrics(0, 1000, 10);
  const n = m.times.length;
  for (let i = n - 10; i < n; i++) m.series.density[i] = NaN;
  const a = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 'snan', mode: '',
    config: {}, metrics: m });
  const b = store0.saveRun({ lab: 'test', algoVersion: '1', seed: 'snan2', mode: '',
    config: {}, metrics: mkMetrics(0, 1000, 10) });
  const res = store0.compare([a.id, b.id], 'density');
  const ok = Number.isFinite(res.stats[0].final) && Number.isFinite(res.sigma);
  return { pass: ok, detail: `final=${res.stats[0].final?.toFixed(2)} (последняя валидная), σ=${res.sigma.toFixed(3)}` };
});

let fail = 0;
console.log('=== N1KURA core — тесты ядра Observatory ===');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}`);
  if (r.detail) console.log(`      ${r.detail}`);
  if (!r.pass) fail++;
}
console.log(`=== ИТОГ: ${fail ? fail + ' провалено' : 'все проверки пройдены'} ===`);
process.exit(fail ? 1 : 0);
