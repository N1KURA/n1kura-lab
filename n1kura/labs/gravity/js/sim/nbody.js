/* N1KURA LAB — GRAVITY LAB — sim/nbody.js
 * Система N тел: ньютоновская гравитация в 2D с мягким смягчением (Plummer).
 *
 * Формулы (и допущения):
 *   a_i = Σ_j G·m_j·(r_j − r_i) / (|r_j − r_i|² + ε²)^{3/2}
 *   U_ij = −G·m_i·m_j / √(|Δr|² + ε²)      (потенциал, согласованный с силой)
 *   E  = Σ_i ½·m_i·v_i² + Σ_{i<j} U_ij
 *   Слияние: абсолютно неупругое — масса и импульс сохраняются, радиус по объёму.
 *
 * Модуль без DOM: используется в браузере и в Node-тестах. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  /** Ускорения всех тел в выходные буферы ax, ay (Float64Array длиной ≥ n). */
  function accelInto(n, m, x, y, G, eps, ax, ay) {
    ax.fill(0, 0, n);
    ay.fill(0, 0, n);
    const e2 = eps * eps;
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], mi = m[i];
      for (let j = i + 1; j < n; j++) {
        const dx = x[j] - xi, dy = y[j] - yi;
        const d2 = dx * dx + dy * dy + e2;
        const f = G / (Math.sqrt(d2) * d2); // G / d³ (смягчённое)
        const fx = f * dx, fy = f * dy;
        ax[i] += fx * m[j]; ay[i] += fy * m[j];
        ax[j] -= fx * mi;   ay[j] -= fy * mi; // равные по модулю, противоположные
      }
    }
  }

  class NBodySystem {
    constructor() {
      this.m = []; this.x = []; this.y = []; this.vx = []; this.vy = [];
      this.rad = [];   // радиус тела (коллизии/отрисовка), ед.
      this.ids = [];   // стабильные идентификаторы (для трейлов и логов)
      this.nextId = 1;
      this.n = 0;
      this.time = 0;
      this.steps = 0;
      this.ax = new Float64Array(0);
      this.ay = new Float64Array(0);
      this.accValid = false;
      this._ox = new Float64Array(0);
      this._oy = new Float64Array(0);
      this._rk = null;
    }

    /** Добавить тело. Параметры проверяются. Возвращает id. */
    addBody(mass, x, y, vx, vy, rad) {
      for (const v of [mass, x, y, vx, vy, rad]) {
        if (!Number.isFinite(v)) throw new Error('addBody: параметр не число: ' + v);
      }
      if (mass <= 0) throw new Error('addBody: масса должна быть > 0');
      this.m.push(mass); this.x.push(x); this.y.push(y);
      this.vx.push(vx); this.vy.push(vy);
      this.rad.push(rad > 0 ? rad : 1e-6);
      this.ids.push(this.nextId++);
      this.n++;
      this._ensure(this.n);
      this.accValid = false;
      return this.ids[this.n - 1];
    }

    removeBody(i) {
      if (i < 0 || i >= this.n) return;
      this.m.splice(i, 1); this.x.splice(i, 1); this.y.splice(i, 1);
      this.vx.splice(i, 1); this.vy.splice(i, 1);
      this.rad.splice(i, 1); this.ids.splice(i, 1);
      this.n--;
      this.accValid = false;
    }

    _ensure(n) {
      const cap = Math.max(16, n * 2);
      const grow = (a) => (a && a.length >= n) ? a : new Float64Array(cap);
      this.ax = grow(this.ax); this.ay = grow(this.ay);
      this._ox = grow(this._ox); this._oy = grow(this._oy);
      const rk = this._rk || (this._rk = {});
      for (const k of ['a1x','a1y','a2x','a2y','a3x','a3y','a4x','a4y',
                       'k2x','k2y','k3x','k3y','k4x','k4y','px','py']) {
        rk[k] = grow(rk[k]);
      }
    }

    computeAccel(G, eps) {
      accelInto(this.n, this.m, this.x, this.y, G, eps, this.ax, this.ay);
      this.accValid = true;
    }

    /** Один шаг выбранного интегратора (euler | verlet | rk4). */
    step(integrator, dt, G, eps) {
      const reg = g.N1KURA.sim.integrators;
      const fn = reg && reg[integrator];
      if (!fn) throw new Error('Неизвестный интегратор: ' + integrator);
      if (!Number.isFinite(dt) || dt <= 0) throw new Error('Некорректный dt: ' + dt);
      fn(this, dt, G, eps);
      this.time += dt;
      this.steps++;
    }

    /** Полная механическая энергия (с тем же смягчением, что и сила). */
    energy(G, eps) {
      const n = this.n, m = this.m, x = this.x, y = this.y, vx = this.vx, vy = this.vy;
      const e2 = eps * eps;
      let ke = 0, pe = 0;
      for (let i = 0; i < n; i++) {
        ke += 0.5 * m[i] * (vx[i] * vx[i] + vy[i] * vy[i]);
        for (let j = i + 1; j < n; j++) {
          const dx = x[j] - x[i], dy = y[j] - y[i];
          pe -= G * m[i] * m[j] / Math.sqrt(dx * dx + dy * dy + e2);
        }
      }
      return ke + pe;
    }

    momentum() {
      let px = 0, py = 0;
      for (let i = 0; i < this.n; i++) { px += this.m[i] * this.vx[i]; py += this.m[i] * this.vy[i]; }
      return { px, py, mag: Math.hypot(px, py) };
    }

    centerOfMass() {
      let sx = 0, sy = 0, mt = 0;
      for (let i = 0; i < this.n; i++) { sx += this.m[i] * this.x[i]; sy += this.m[i] * this.y[i]; mt += this.m[i]; }
      return { x: mt ? sx / mt : 0, y: mt ? sy / mt : 0, mass: mt };
    }

    /**
     * Слияние перекрывающихся тел (абсолютно неупругое):
     * масса и импульс сохраняются, радиус — по объёму: r = (r₁³+r₂³)^{1/3}.
     * Возвращает список событий [{a, b, mass}].
     */
    mergeCollisions() {
      const events = [];
      let again = true;
      let guard = 0;
      while (again && guard++ < 64) { // защита от бесконечного цикла
        again = false;
        outer:
        for (let i = 0; i < this.n; i++) {
          for (let j = i + 1; j < this.n; j++) {
            const dx = this.x[j] - this.x[i], dy = this.y[j] - this.y[i];
            const rr = this.rad[i] + this.rad[j];
            if (dx * dx + dy * dy <= rr * rr) {
              const mi = this.m[i], mj = this.m[j], mt = mi + mj;
              this.x[i] = (mi * this.x[i] + mj * this.x[j]) / mt;
              this.y[i] = (mi * this.y[i] + mj * this.y[j]) / mt;
              this.vx[i] = (mi * this.vx[i] + mj * this.vx[j]) / mt;
              this.vy[i] = (mi * this.vy[i] + mj * this.vy[j]) / mt;
              this.rad[i] = Math.cbrt(this.rad[i] ** 3 + this.rad[j] ** 3);
              this.m[i] = mt;
              events.push({ a: this.ids[i], b: this.ids[j], mass: mt, time: this.time });
              this.removeBody(j);
              again = true;
              break outer; // индексы изменились — начинаем поиск заново
            }
          }
        }
      }
      return events;
    }

    toJSON() {
      const bodies = [];
      for (let i = 0; i < this.n; i++) {
        bodies.push({ id: this.ids[i], m: this.m[i], x: this.x[i], y: this.y[i],
                      vx: this.vx[i], vy: this.vy[i], rad: this.rad[i] });
      }
      return { format: 'n1kura-nbody-1', time: this.time, steps: this.steps,
               nextId: this.nextId, bodies };
    }

    static fromJSON(obj) {
      if (!obj || obj.format !== 'n1kura-nbody-1') throw new Error('Неверный формат состояния');
      const s = new NBodySystem();
      for (const b of obj.bodies || []) {
        s.addBody(b.m, b.x, b.y, b.vx, b.vy, b.rad);
        s.ids[s.n - 1] = b.id;
      }
      s.nextId = obj.nextId || (s.n ? Math.max(...s.ids) + 1 : 1);
      s.time = Number(obj.time) || 0;
      s.steps = Number(obj.steps) || 0;
      return s;
    }
  }

  NBodySystem.accelInto = accelInto;
  g.N1KURA.sim.NBodySystem = NBodySystem;
})();
