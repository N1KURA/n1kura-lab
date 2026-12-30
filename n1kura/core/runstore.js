/* N1KURA LAB — core/runstore.js
 * Observatory v0.2: хранилище и сравнение прогонов экспериментов.
 * Каждый прогон = { lab, algoVersion, seed, config, metrics, savedAt }.
 * Воспроизводимость обеспечивается seed + config: состояние симуляции
 * не хранится — прогон восстанавливается повторным запуском с тем же seed.
 * Хранилище: localStorage, серии метрик прореживаются (лимит памяти). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.core = g.N1KURA.core || {};

  const DEFAULT_KEY = 'n1kura.runs.v1';

  class RunStore {
    constructor(key, maxRuns) {
      this.key = key || DEFAULT_KEY;
      this.maxRuns = maxRuns || 40;
    }

    _all() {
      try {
        const raw = localStorage.getItem(this.key);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    _persist(all) {
      try {
        localStorage.setItem(this.key, JSON.stringify(all));
        return true;
      } catch (e) {
        return false; // переполнение localStorage
      }
    }

    /** Прореживание серий до лимита точек (сохраняет форму кривых). */
    static compressMetrics(metrics, maxPoints) {
      const cap = maxPoints || 1500;
      const times = metrics.times || [];
      const series = metrics.series || {};
      const n = times.length;
      if (n <= cap) return { times: times.slice(), series: JSON.parse(JSON.stringify(series)) };
      const stride = Math.ceil(n / cap);
      const pick = (a) => a.filter((_, i) => i % stride === 0);
      const out = { times: pick(times), series: {} };
      for (const k in series) out.series[k] = pick(series[k]);
      return out;
    }

    /** Сохранить прогон. run.metrics прореживаются. Возвращает run.id или null. */
    saveRun(run) {
      if (!run || !run.lab || !run.seed) throw new Error('saveRun: нужны lab и seed');
      if (!run.metrics || !run.metrics.times || !run.metrics.times.length) {
        throw new Error('saveRun: нет метрик для сохранения');
      }
      const all = this._all();
      const rec = {
        id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
        lab: run.lab,
        algoVersion: run.algoVersion || '?',
        mode: run.mode || '',
        seed: String(run.seed),
        config: JSON.parse(JSON.stringify(run.config || {})),
        metrics: RunStore.compressMetrics(run.metrics),
        savedAt: new Date().toISOString()
      };
      all.push(rec);
      while (all.length > this.maxRuns) all.shift();
      return this._persist(all) ? rec : null;
    }

    listRuns(lab) {
      const all = this._all();
      return lab ? all.filter((r) => r.lab === lab) : all;
    }

    getRun(id) {
      return this._all().find((r) => r.id === id) || null;
    }

    deleteRun(id) {
      const all = this._all();
      const next = all.filter((r) => r.id !== id);
      this._persist(next);
      return next.length !== all.length;
    }

    clear(lab) {
      if (!lab) { this._persist([]); return; }
      this._persist(this._all().filter((r) => r.lab !== lab));
    }

    /**
     * Сравнение прогонов по метрике.
     * Кривые выравниваются по индексу выборки (общая длина = минимальной).
     * Возвращает { times, curves:[{id,label,values}], stats:[{id,label,final,mean,σ}],
     *              meanCurve, sigmaCurve, note }.
     */
    compare(ids, metric) {
      const runs = ids.map((id) => this.getRun(id)).filter(Boolean)
        .filter((r) => r.metrics && r.metrics.series && Array.isArray(r.metrics.series[metric]));
      if (runs.length < 2) throw new Error('Для сравнения нужно минимум 2 прогона с метрикой «' + metric + '»');
      const minLen = Math.min(...runs.map((r) => r.metrics.series[metric].length));
      if (minLen < 2) throw new Error('Слишком короткие серии метрик');
      const curves = runs.map((r) => ({
        id: r.id,
        label: `${r.lab}${r.mode ? '/' + r.mode : ''} · seed ${r.seed}`,
        values: r.metrics.series[metric].slice(0, minLen)
      }));
      // устойчивое значение прогона = среднее последних 10% выборок
      const tail = Math.max(1, Math.floor(minLen / 10));
      const stats = curves.map((c) => {
        const tailVals = c.values.slice(minLen - tail);
        const m = tailVals.reduce((a, b) => a + b, 0) / tailVals.length;
        return { id: c.id, label: c.label, final: c.values[minLen - 1], mean: m };
      });
      const mean = stats.reduce((a, b) => a + b.mean, 0) / stats.length;
      const variance = stats.reduce((a, b) => a + (b.mean - mean) ** 2, 0) / (stats.length - 1);
      const sigma = Math.sqrt(variance);
      const meanCurve = [], sigmaCurve = [];
      for (let i = 0; i < minLen; i++) {
        let s = 0;
        for (const c of curves) s += c.values[i];
        meanCurve.push(s / curves.length);
      }
      for (let i = 0; i < minLen; i++) {
        let s = 0;
        for (const c of curves) s += (c.values[i] - meanCurve[i]) ** 2;
        sigmaCurve.push(Math.sqrt(s / (curves.length - 1)));
      }
      const note = (new Set(runs.map((r) => r.mode))).size > 1
        ? 'Внимание: сравниваются разные режимы лаборатории'
        : '';
      return { metric, times: runs[0].metrics.times.slice(0, minLen), curves, stats,
               mean, sigma, spread: Math.abs(mean) > 1e-12 ? sigma / Math.abs(mean) : null,
               meanCurve, sigmaCurve, note };
    }
  }

  g.N1KURA.core.RunStore = RunStore;
})();
