/* N1KURA LAB — SWARM INTELLIGENCE — sim/pheromone.js
 * Феромонные поля (стигмергия): два канала — «дом» (оставляют ищущие) и
 * «еда» (оставляют несущие). Классическая модель муравьиной фуражировки
 * (Deneubourg и др.):
 *   депозит:  P(x) += A            (в клетке текущего положения)
 *   испарение: P := P·(1 − ρ)      (раз в 3 шага, оба канала)
 * Без диффузии (допущение — указано в панели «Модель»).
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  class PheromoneField {
    constructor(w, h, params) {
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16) {
        throw new Error('PheromoneField: сетка минимум 16×16, получено ' + w + '×' + h);
      }
      this.w = w; this.h = h;
      this.home = new Float32Array(w * h);
      this.food = new Float32Array(w * h);
      this.p = { evap: 0.02, maxP: 200, evaporateEvery: 3 };
      if (params) this.setParams(params);
      this._evapCount = 0;
    }

    setParams(params) {
      if ('evap' in params) {
        const v = Number(params.evap);
        if (!Number.isFinite(v) || v < 0 || v >= 0.5) throw new Error('evap вне [0, 0.5): ' + params.evap);
        this.p.evap = v;
      }
      if ('maxP' in params) {
        const v = Number(params.maxP);
        if (!Number.isFinite(v) || v <= 0) throw new Error('maxP некорректен');
        this.p.maxP = v;
      }
    }

    clear() {
      this.home.fill(0);
      this.food.fill(0);
      this._evapCount = 0;
    }

    /** Положить феромон в клетку (координаты могут быть дробными — берётся ближайшая). */
    deposit(channel, x, y, amount) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return; // защита от NaN
      const f = (channel === 'food') ? this.food : this.home;
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return;
      const i = yi * this.w + xi;
      const v = f[i] + amount;
      f[i] = v > this.p.maxP ? this.p.maxP : v;
    }

    /** Значение поля в точке (стенки проверяет вызывающий код). */
    sample(channel, x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return 0; // защита от NaN
      const f = (channel === 'food') ? this.food : this.home;
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return 0;
      return f[yi * this.w + xi];
    }

    /** Испарение обоих каналов. Вызывается каждые evaporateEvery шагов колонии. */
    maybeEvaporate(stepCount) {
      if (stepCount % this.p.evaporateEvery !== 0) return false;
      const k = 1 - this.p.evap;
      const a = this.home, b = this.food;
      for (let i = 0; i < a.length; i++) { a[i] *= k; b[i] *= k; }
      this._evapCount++;
      return true;
    }

    hash() {
      const G = g.N1KURA.core.grid;
      return G.hashField(this.home) + ':' + G.hashField(this.food);
    }
  }

  g.N1KURA.sim.PheromoneField = PheromoneField;
})();
