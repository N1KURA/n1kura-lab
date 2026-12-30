/* N1KURA LAB — GENESIS ENGINE — sim/life.js
 * Клеточный автомат «Жизнь» и тоталистичные правила (окрестность Мура, радиус 1).
 * Правило задаётся списками B (рождение) / S (выживание) по числу живых соседей.
 * Формула: n = Σ соседей (8 штук, тор); new = alive ? S[n] : B[n].
 * Метрики: population (живые), changed (изменившиеся за шаг) → плотность/активность.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const grid = () => g.N1KURA.core.grid;

  class LifeSim {
    constructor(w, h) {
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 8 || h < 8) {
        throw new Error('LifeSim: сетка минимум 8×8, получено ' + w + '×' + h);
      }
      this.w = w; this.h = h;
      this.cur = new Uint8Array(w * h);
      this.next = new Uint8Array(w * h);
      this.age = new Uint8Array(w * h); // возраст живой клетки (для палитры)
      this.gen = 0;
      this.population = 0;
      this.changed = 0;
      this.birth = [3];
      this.survive = [2, 3];
      this._bLUT = new Uint8Array(9);
      this._sLUT = new Uint8Array(9);
      this._rebuildLUT();
    }

    setRule(birth, survive) {
      for (const n of birth) if (!(n >= 0 && n <= 8)) throw new Error('B вне 0..8: ' + n);
      for (const n of survive) if (!(n >= 0 && n <= 8)) throw new Error('S вне 0..8: ' + n);
      this.birth = birth.slice(); this.survive = survive.slice();
      this._rebuildLUT();
    }

    _rebuildLUT() {
      this._bLUT.fill(0); this._sLUT.fill(0);
      for (const n of this.birth) this._bLUT[n] = 1;
      for (const n of this.survive) this._sLUT[n] = 1;
    }

    clear() {
      this.cur.fill(0); this.next.fill(0); this.age.fill(0);
      this.gen = 0; this.population = 0; this.changed = 0;
      return this;
    }

    randomize(rng, prob) {
      this.clear();
      grid().randomFill(this.cur, rng, prob, 1);
      this._countPop();
      return this;
    }

    /** Штамп [[dx,dy],...] в (ox, oy). */
    stamp(cells, ox, oy) {
      grid().stamp(this.cur, this.w, this.h, cells, ox, oy);
      this._countPop();
      return this;
    }

    brush(x, y, r, value) {
      const { w, h } = this;
      const rr = r * r;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > rr) continue;
          const xx = ((x + dx) % w + w) % w;
          const yy = ((y + dy) % h + h) % h;
          this.cur[yy * w + xx] = value;
        }
      }
      this._countPop();
      return this;
    }

    _countPop() {
      let p = 0;
      for (let i = 0; i < this.cur.length; i++) p += this.cur[i];
      this.population = p;
      return p;
    }

    step() {
      const { w, h, cur, next, _bLUT, _sLUT } = this;
      let changed = 0, pop = 0;
      for (let y = 0; y < h; y++) {
        const ym = ((y - 1 + h) % h) * w;
        const y0 = y * w;
        const yp = ((y + 1) % h) * w;
        for (let x = 0; x < w; x++) {
          const xm = (x - 1 + w) % w;
          const xp = (x + 1) % w;
          const n = cur[ym + xm] + cur[ym + x] + cur[ym + xp]
                  + cur[y0 + xm] + cur[y0 + xp]
                  + cur[yp + xm] + cur[yp + x] + cur[yp + xp];
          const a = cur[y0 + x];
          const nv = a ? _sLUT[n] : _bLUT[n];
          next[y0 + x] = nv;
          pop += nv;
          changed += (nv !== a) ? 1 : 0;
        }
      }
      const t = cur; this.cur = next; this.next = t;
      this.population = pop;
      this.changed = changed;
      this.gen++;
      // возраст живых клеток (палитра)
      const age = this.age, c = this.cur;
      for (let i = 0; i < c.length; i++) {
        age[i] = c[i] ? (age[i] < 255 ? age[i] + 1 : 255) : 0;
      }
      return this;
    }

    /** Единый интерфейс счётчика шагов (как у GrayScottSim.steps) — для записи метрик. */
    get steps() { return this.gen; }

    density() { return this.population / (this.w * this.h); }
    activity() { return this.changed / (this.w * this.h); }
    hash() { return grid().hashField(this.cur); }

    /** Точная контрольная точка (base64 сетки). */
    serialize() {
      return { format: 'n1kura-life-1', w: this.w, h: this.h, gen: this.gen,
               ruleB: this.birth, ruleS: this.survive,
               grid: grid().fieldToBase64(this.cur) };
    }

    static deserialize(obj) {
      if (!obj || obj.format !== 'n1kura-life-1') throw new Error('Неверный формат состояния Life');
      const s = new LifeSim(obj.w, obj.h);
      s.cur = grid().fieldFromBase64(obj.grid, Uint8Array);
      s.next = new Uint8Array(s.w * s.h);
      s.age = new Uint8Array(s.w * s.h);
      s.setRule(obj.ruleB || [3], obj.ruleS || [2, 3]);
      s.gen = obj.gen || 0;
      s._countPop();
      return s;
    }
  }

  g.N1KURA.sim.LifeSim = LifeSim;
})();
