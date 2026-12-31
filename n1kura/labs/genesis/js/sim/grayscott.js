/* N1KURA LAB — GENESIS ENGINE — sim/grayscott.js
 * Реакционно-диффузионная модель Грея–Скотта (Тьюринг-паттерны).
 *
 * Уравнения:
 *   ∂u/∂t = Du·∇²u − u·v² + f·(1−u)
 *   ∂v/∂t = Dv·∇²v + u·v² − (f+k)·v
 *
 * Дискретизация и допущения:
 *   • сетка с торическими границами;
 *   • 9-точечный лапласиан (веса Кулиша: центр −1, рёбра 0.2, диагонали 0.05);
 *   • явная схема Эйлера, dt = 1;
 *   • численный предохранитель: значения ограничиваются [0, 1.5]
 *     (при корректных параметрах не задействуется — проверяется самотестом);
 *   • классические коэффициенты Du = 0.2097, Dv = 0.105 (Sims).
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const grid = () => g.N1KURA.core.grid;

  /** Пресеты режимов (f, k) — значения проверяются самотестом. */
  const PRESETS = {
    spots:   { f: 0.030, k: 0.062 },   // пятна-солитоны
    worms:   { f: 0.078, k: 0.061 },   // черви
    maze:    { f: 0.029, k: 0.057 },   // лабиринт
    coral:   { f: 0.0545, k: 0.062 },  // коралл
    mitosis: { f: 0.0367, k: 0.0649 }  // митоз
  };

  class GrayScottSim {
    constructor(w, h, params) {
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 8 || h < 8) {
        throw new Error('GrayScottSim: сетка минимум 8×8, получено ' + w + '×' + h);
      }
      this.w = w; this.h = h;
      this.u = new Float32Array(w * h);
      this.v = new Float32Array(w * h);
      this.u2 = new Float32Array(w * h);
      this.v2 = new Float32Array(w * h);
      this.steps = 0;
      this.changed = 0;   // доля клеток, изменившихся за последний шаг
      this.clampHits = 0; // срабатывания предохранителя [0,1.5]: 0 = схема в области устойчивости
      this.p = { Du: 0.2097, Dv: 0.105, f: 0.0545, k: 0.062, dt: 1.0 };
      if (params) this.setParams(params);
    }

    setParams(params) {
      for (const key of ['Du', 'Dv', 'f', 'k', 'dt']) {
        if (key in params) {
          const v = Number(params[key]);
          if (!Number.isFinite(v) || v < 0) throw new Error('Некорректный параметр ' + key + '=' + params[key]);
          this.p[key] = v;
        }
      }
      if (this.p.dt <= 0) throw new Error('dt должен быть > 0');
    }

    /** Стартовое состояние: u = 1, v = 0; засеять N случайных квадратов v = 1. */
    seedRandom(rng, nPatches) {
      const { w, h } = this;
      this.u.fill(1);
      this.v.fill(0);
      const n = nPatches ?? 6;
      for (let q = 0; q < n; q++) {
        const cx = Math.floor(rng() * w), cy = Math.floor(rng() * h);
        const r = 4 + Math.floor(rng() * 6);
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const x = ((cx + dx) % w + w) % w;
            const y = ((cy + dy) % h + h) % h;
            this.v[y * w + x] = 1;
            this.u[y * w + x] = 0.25;
          }
        }
      }
      this.steps = 0;
      this.changed = 0;
      return this;
    }

    brush(x, y, r, value) {
      const { w, h, u, v } = this;
      const rr = r * r;
      const val = (value === undefined) ? 1 : value;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > rr) continue;
          const xx = ((x + dx) % w + w) % w;
          const yy = ((y + dy) % h + h) % h;
          const i = yy * w + xx;
          if (val > 0) { v[i] = val; u[i] = Math.min(1, Math.max(0, 1 - val)); }
          else { v[i] = 0; u[i] = 1; }
        }
      }
      return this;
    }

    step() {
      const { w, h, u, v, u2, v2, p } = this;
      const { Du, Dv, f, k, dt } = p;
      let changed = 0;
      const total = w * h;
      for (let y = 0; y < h; y++) {
        const ym = ((y - 1 + h) % h) * w;
        const y0 = y * w;
        const yp = ((y + 1) % h) * w;
        for (let x = 0; x < w; x++) {
          const xm = (x - 1 + w) % w;
          const xp = (x + 1) % w;
          const i = y0 + x;
          const uc = u[i], vc = v[i];
          const uvv = uc * vc * vc;
          const lu = -uc
            + 0.2 * (u[ym + x] + u[yp + x] + u[y0 + xm] + u[y0 + xp])
            + 0.05 * (u[ym + xm] + u[ym + xp] + u[yp + xm] + u[yp + xp]);
          const lv = -vc
            + 0.2 * (v[ym + x] + v[yp + x] + v[y0 + xm] + v[y0 + xp])
            + 0.05 * (v[ym + xm] + v[ym + xp] + v[yp + xm] + v[yp + xp]);
          let nu = uc + (Du * lu - uvv + f * (1 - uc)) * dt;
          let nv = vc + (Dv * lv + uvv - (f + k) * vc) * dt;
          // численный предохранитель: каждое срабатывание учитывается
          // (0 = численная схема в области устойчивости, см. условие Гершгорина в «Модели»)
          if (nu < 0) { nu = 0; this.clampHits++; }
          else if (nu > 1.5) { nu = 1.5; this.clampHits++; }
          if (nv < 0) { nv = 0; this.clampHits++; }
          else if (nv > 1.5) { nv = 1.5; this.clampHits++; }
          u2[i] = nu;
          v2[i] = nv;
          if (nv - vc > 0.0005 || vc - nv > 0.0005) changed++;
        }
      }
      this.u = u2; this.v = v2;
      this.u2 = u; this.v2 = v;
      this.changed = changed / total;
      this.steps++;
      return this;
    }

    /** Доля клеток в «активной фазе» (v > threshold) — метрика плотности. */
    activeFraction(threshold) {
      const th = threshold ?? 0.3;
      let n = 0;
      const v = this.v;
      for (let i = 0; i < v.length; i++) if (v[i] > th) n++;
      return n / v.length;
    }

    stdV() {
      const v = this.v;
      let m = 0;
      for (let i = 0; i < v.length; i++) m += v[i];
      m /= v.length;
      let s = 0;
      for (let i = 0; i < v.length; i++) { const d = v[i] - m; s += d * d; }
      return Math.sqrt(s / v.length);
    }

    hash() { return grid().hashField(this.v); }

    /** Контрольная точка: квантование 8 бит (приближённая), воспроизводимость — через seed. */
    serialize() {
      const { grid: G } = g.N1KURA.core;
      const w = this.w, h = this.h, n = w * h;
      const qu = new Uint8Array(n), qv = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        qu[i] = Math.max(0, Math.min(255, Math.round(this.u[i] * 170)));
        qv[i] = Math.max(0, Math.min(255, Math.round(this.v[i] * 170)));
      }
      return { format: 'n1kura-grayscott-1', w, h, steps: this.steps, p: Object.assign({}, this.p),
               u: G.fieldToBase64(qu), v: G.fieldToBase64(qv), quantized: true };
    }

    static deserialize(obj) {
      if (!obj || obj.format !== 'n1kura-grayscott-1') throw new Error('Неверный формат состояния Gray-Scott');
      const G = g.N1KURA.core.grid;
      const s = new GrayScottSim(obj.w, obj.h, obj.p || {});
      const qu = G.fieldFromBase64(obj.u, Uint8Array);
      const qv = G.fieldFromBase64(obj.v, Uint8Array);
      for (let i = 0; i < qu.length; i++) { s.u[i] = qu[i] / 170; s.v[i] = qv[i] / 170; }
      s.steps = obj.steps || 0;
      return s;
    }
  }

  GrayScottSim.PRESETS = PRESETS;
  g.N1KURA.sim.GrayScottSim = GrayScottSim;
})();
