/* N1KURA LAB — core/metrics.js
 * Регистратор метрик для Observatory v0.1.
 * Синхронные серии «время → значения», экспорт JSON/CSV,
 * защита от неограниченного роста (децимация при превышении лимита).
 * Без DOM: работает и в браузере, и в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.core = g.N1KURA.core || {};

  class MetricsRecorder {
    /** names — имена серий метрик, например ['E', 'bodies']. */
    constructor(names) {
      this.times = [];
      this.series = {};
      this.cap = 20000; // максимум выборок; при превышении серии прореживаются вдвое
      (names || []).forEach((n) => { this.series[n] = []; });
    }

    /** Одна выборка: t — время симуляции, values — {имя: число}. */
    sample(t, values) {
      this.times.push(t);
      for (const k in this.series) {
        const v = values ? values[k] : NaN;
        this.series[k].push(typeof v === 'number' && isFinite(v) ? v : NaN);
      }
      if (this.times.length > this.cap) this._decimate();
    }

    /**
     * Прореживание вдвое. ВАЖНО: децимация КАСКАДНАЯ — при каждом превышении
     * лимита срезается половина, поэтому плотность старых точек ниже плотности
     * новых. Форма кривых сохраняется, но series НЕ является равномерной
     * выборкой по времени: для статистик по времени не полагайтесь на неё
     * после децимации (см. тест в core/tests/core.test.mjs).
     */
    _decimate() {
      const half = (a) => a.filter((_, i) => i % 2 === 0);
      this.times = half(this.times);
      for (const k in this.series) this.series[k] = half(this.series[k]);
    }

    clear() {
      this.times.length = 0;
      for (const k in this.series) this.series[k].length = 0;
    }

    count() { return this.times.length; }

    last(name) {
      const s = this.series[name];
      return s && s.length ? s[s.length - 1] : NaN;
    }

    /** Статистика серии: n (валидных), mean, σ, min, max, nNaN, first/last метки. */
    stats(name) {
      const s = this.series[name];
      if (!s || !s.length) return null;
      let n = 0, nNaN = 0, sum = 0, sum2 = 0, min = Infinity, max = -Infinity;
      for (const v of s) {
        if (Number.isFinite(v)) {
          n++; sum += v; sum2 += v * v;
          if (v < min) min = v;
          if (v > max) max = v;
        } else nNaN++;
      }
      const mean = n ? sum / n : NaN;
      // выборочная σ (несмещённая, деление на n−1) — согласована с RunStore.compare
      const sigma = n > 1 ? Math.sqrt(Math.max(0, (sum2 - n * mean * mean) / (n - 1))) : 0;
      return { n, nNaN, mean, sigma, min: n ? min : NaN, max: n ? max : NaN,
               t0: this.times[0], t1: this.times[this.times.length - 1] };
    }

    toJSON() {
      const series = {};
      for (const k in this.series) series[k] = this.series[k].slice();
      return { times: this.times.slice(), series };
    }

    /** CSV: колонка t + колонки серий. */
    toCSV() {
      const keys = Object.keys(this.series);
      let out = 't,' + keys.join(',') + '\n';
      for (let i = 0; i < this.times.length; i++) {
        out += String(this.times[i]);
        for (const k of keys) out += ',' + (this.series[k][i] ?? '');
        out += '\n';
      }
      return out;
    }

    static fromJSON(obj) {
      const rec = new MetricsRecorder(Object.keys((obj && obj.series) || {}));
      if (obj && Array.isArray(obj.times)) {
        rec.times = obj.times.slice();
        for (const k in rec.series) rec.series[k] = (obj.series[k] || []).slice();
      }
      return rec;
    }
  }

  g.N1KURA.core.MetricsRecorder = MetricsRecorder;
})();
