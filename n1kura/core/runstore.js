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
     * Сравнение прогонов по метрике НА ОБЩЕЙ ВРЕМЕННОЙ ШКАЛЕ.
     * Кривые приводятся к общему гриду из N точек линейной интерполяцией
     * по временным меткам (а не по индексу выборки) — корректно для прогонов
     * с разной частотой записи. Сравнивается только пересечение диапазонов:
     * [max(стартов), min(концов)].
     * Возвращает { times, curves, stats, mean, sigma, spread, meanCurve, sigmaCurve, note }.
     */
    compare(ids, metric) {
      const runs = ids.map((id) => this.getRun(id)).filter(Boolean)
        .filter((r) => r.metrics && r.metrics.series && Array.isArray(r.metrics.series[metric]));
      if (runs.length < 2) throw new Error('Для сравнения нужно минимум 2 прогона с метрикой «' + metric + '»');
      for (const r of runs) {
        const times = r.metrics.times;
        if (!Array.isArray(times) || times.length !== r.metrics.series[metric].length ||
            times.length < 2) {
          throw new Error('Прогон ' + r.id + ': некорректные временные метки');
        }
        for (let i = 1; i < times.length; i++) {
          if (!(times[i] >= times[i - 1])) {
            throw new Error('Прогон ' + r.id + ': временные метки не монотонны');
          }
        }
      }
      // пересечение временных диапазонов
      const tStart = Math.max(...runs.map((r) => r.metrics.times[0]));
      const tEnd = Math.min(...runs.map((r) => r.metrics.times[r.metrics.times.length - 1]));
      if (!(tEnd > tStart)) throw new Error('Временные диапазоны прогонов не пересекаются');
      const GRID = 200;
      const times = [];
      const dt = (tEnd - tStart) / (GRID - 1);
      for (let i = 0; i < GRID; i++) times.push(tStart + dt * i);

      // линейная интерполяция кривой в момент t (NaN пропускаются: берётся
      // ближайшая валидная точка с каждой стороны; если нет — NaN)
      const sampleAt = (timesArr, valuesArr, t) => {
        let lo = 0, hi = timesArr.length - 1;
        if (t <= timesArr[0]) return valuesArr[0];
        if (t >= timesArr[hi]) return valuesArr[hi];
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (timesArr[mid] <= t) lo = mid; else hi = mid;
        }
        const v0 = valuesArr[lo], v1 = valuesArr[hi];
        if (Number.isNaN(v0) || Number.isNaN(v1)) return NaN;
        const span = timesArr[hi] - timesArr[lo] || 1;
        return v0 + (v1 - v0) * ((t - timesArr[lo]) / span);
      };

      const curves = runs.map((r) => {
        const timesArr = r.metrics.times;
        const src = r.metrics.series[metric];
        const values = times.map((t) => sampleAt(timesArr, src, t));
        return { id: r.id, label: `${r.lab}${r.mode ? '/' + r.mode : ''} · seed ${r.seed}`, values };
      });

      // устойчивое значение = среднее последних 10% общего грида
      const tail = Math.max(1, Math.floor(GRID / 10));
      const stats = curves.map((c) => {
        const tailVals = c.values.slice(GRID - tail).filter((v) => Number.isFinite(v));
        const m = tailVals.length ? tailVals.reduce((a, b) => a + b, 0) / tailVals.length : NaN;
        const lastFinite = (() => {
          for (let i = GRID - 1; i >= 0; i--) if (Number.isFinite(c.values[i])) return c.values[i];
          return NaN;
        })();
        return { id: c.id, label: c.label, final: lastFinite, mean: m };
      });
      const validMeans = stats.map((s) => s.mean).filter((v) => Number.isFinite(v));
      if (validMeans.length < 2) throw new Error('Мало валидных (не NaN) значений для сравнения');
      const mean = validMeans.reduce((a, b) => a + b, 0) / validMeans.length;
      const variance = validMeans.reduce((a, b) => a + (b - mean) ** 2, 0) / (validMeans.length - 1);
      const sigma = Math.sqrt(variance);
      const meanCurve = [], sigmaCurve = [];
      for (let i = 0; i < GRID; i++) {
        const vals = curves.map((c) => c.values[i]).filter((v) => Number.isFinite(v));
        if (vals.length >= 2) {
          const m = vals.reduce((a, b) => a + b, 0) / vals.length;
          meanCurve.push(m);
          sigmaCurve.push(Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / (vals.length - 1)));
        } else {
          meanCurve.push(NaN);
          sigmaCurve.push(NaN);
        }
      }
      let note = (new Set(runs.map((r) => r.mode))).size > 1
        ? 'Внимание: сравниваются разные режимы лаборатории'
        : '';
      const spans = runs.map((r) => r.metrics.times[r.metrics.times.length - 1] - r.metrics.times[0]);
      if (tEnd - tStart < 0.25 * Math.max(...spans)) {
        note = (note ? note + ' · ' : '') +
          'Внимание: сравнивается меньше четверти длительности самого длинного прогона';
      }
      return { metric, times, curves, stats,
               mean, sigma, spread: Math.abs(mean) > 1e-12 ? sigma / Math.abs(mean) : null,
               meanCurve, sigmaCurve, note };
    }
  }

  /** CSV реестра прогонов: одна строка на прогон (метаданные + число точек). */
  RunStore.runsToCSV = function (runs) {
    let out = 'lab,mode,seed,algoVersion,savedAt,points\n';
    for (const r of runs || []) {
      const pts = (r.metrics && r.metrics.times) ? r.metrics.times.length : 0;
      const esc = (v) => String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ');
      out += `${esc(r.lab)},${esc(r.mode)},${esc(r.seed)},${esc(r.algoVersion)},${esc(r.savedAt)},${pts}\n`;
    }
    return out;
  };

  g.N1KURA.core.RunStore = RunStore;
})();
