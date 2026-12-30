/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — sim/world.js
 * Мир: растительная биомасса на сетке с логистической регенерацией
 *   P := P + r·P·(1 − P/K)·dt,
 * где r (скорость роста) и K (ёмкость) зависят от климата и карты
 * плодородия (seeded value-noise, 3 октавы). Трупы возвращают энергию
 * в почву (замкнутый энергетический аудит).
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const grid = () => g.N1KURA.core.grid;

  /** Value-noise с билинейной интерполяцией, несколько октав. */
  function makeNoise(w, h, rng) {
    const out = new Float32Array(w * h);
    let amp = 0.5, sum = 0;
    for (let oct = 0; oct < 3; oct++) {
      const scale = 64 >> oct; // решётка: 64, 32, 16 px
      if (scale < 4) break;
      const gw = Math.ceil(w / scale) + 2, gh = Math.ceil(h / scale) + 2;
      const lattice = new Float32Array(gw * gh);
      for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
      for (let y = 0; y < h; y++) {
        const fy = y / scale, y0 = Math.floor(fy), ty = fy - y0;
        const sy = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < w; x++) {
          const fx = x / scale, x0 = Math.floor(fx), tx = fx - x0;
          const sx = tx * tx * (3 - 2 * tx);
          const a = lattice[y0 * gw + x0] * (1 - sx) + lattice[y0 * gw + x0 + 1] * sx;
          const b = lattice[(y0 + 1) * gw + x0] * (1 - sx) + lattice[(y0 + 1) * gw + x0 + 1] * sx;
          out[y * w + x] += (a * (1 - sy) + b * sy) * amp;
        }
      }
      sum += amp;
      amp *= 0.55;
    }
    for (let i = 0; i < out.length; i++) out[i] /= sum;
    return out;
  }

  class LifeWorld {
    constructor(w, h, seedStr) {
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16) {
        throw new Error('LifeWorld: сетка минимум 16×16');
      }
      this.w = w; this.h = h;
      const rng = g.N1KURA.core.makeRng(String(seedStr) + '::fertility');
      const noise = makeNoise(w, h, rng);
      this.fertility = new Float32Array(w * h);
      for (let i = 0; i < this.fertility.length; i++) {
        this.fertility[i] = 0.25 + noise[i] * 1.15; // 0.25..1.4
      }
      this.plant = new Float32Array(w * h);
      for (let i = 0; i < this.plant.length; i++) {
        this.plant[i] = 0.5 * this.fertility[i]; // стартовая биомасса
      }
      this.climate = 0.55;      // 0 (ледник) .. 1 (цветущий)
      this.rMul = 2;            // множитель регенерации (откалиброван: циклы популяции без вымираний)
      this.climatePeriod = 0;   // 0 = ручной климат; >0 = циклы (шагов на период)
      this.steps = 0;
    }

    setClimate(c) {
      this.climate = Math.max(0, Math.min(1, c));
    }

    /** Шаг мира: климатические циклы + регенерация растений. */
    step() {
      this.steps++;
      if (this.climatePeriod > 0) {
        const t = (this.steps % this.climatePeriod) / this.climatePeriod;
        this.climate = 0.5 + 0.42 * Math.sin(2 * Math.PI * t);
      }
      const r = 0.006 * this.rMul * (0.35 + this.climate);          // скорость роста (медленная — пищевой лимит реален)
      const climateK = 0.3 + this.climate * 1.2;        // климатический множитель ёмкости
      const P = this.plant, F = this.fertility;
      for (let i = 0; i < P.length; i++) {
        const K = 0.75 * climateK * F[i];
        const p = P[i];
        if (p < K) P[i] = p + r * p * (1 - p / K);
      }
    }

    /** Пастбище: взять биомассу, вернуть её «энергию». */
    graze(x, y, amount) {
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return 0;
      const i = yi * this.w + xi;
      const take = Math.min(this.plant[i], amount);
      this.plant[i] -= take;
      return take;
    }

    /** Труп возвращает энергию в почву (биомасса = энергия / 10). */
    addCorpse(x, y, energy) {
      if (!(energy > 0)) return;
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return;
      const i = yi * this.w + xi;
      this.plant[i] = Math.min(1.2, this.plant[i] + energy / 10);
    }

    /** Общая биомасса (нормированная 0..1 на клетку). */
    biomass() {
      let s = 0;
      for (let i = 0; i < this.plant.length; i++) s += this.plant[i];
      return s / this.plant.length;
    }

    /** Массовое опустошение (астероид/оледенение): доля оставшейся биомассы. */
    devastate(fraction) {
      const k = Math.max(0, Math.min(1, fraction));
      for (let i = 0; i < this.plant.length; i++) this.plant[i] *= k;
    }

    hash() { return grid().hashField(this.plant); }
  }

  g.N1KURA.sim.LifeWorld = LifeWorld;
})();
