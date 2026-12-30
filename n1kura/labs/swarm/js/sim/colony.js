/* N1KURA LAB — SWARM INTELLIGENCE — sim/colony.js
 * Колония муравьёв: локальное восприятие (3 сенсора), стигмергия через
 * феромонные поля, без центрального управления.
 *
 * Правила агента (формулы):
 *   Сенсор: три точки на дистанции sd под углами ang ± sa и ang;
 *           значение — феромон нужного канала (через стенку = 0).
 *   Стееринг: если max(сенсоры) > порога → поворот к лучшему сенсору
 *             на угловую скорость turnRate; иначе блуждание
 *             ang += (2·u − 1)·wander, u ∈ [0,1) — из seeded RNG.
 *   Движение: x += cos(ang)·v; y += sin(ang)·v; при стене — перебор
 *             углов [±0.7, ±1.4, π] и первый свободный.
 *   Стигмергия: ищущий кладёт канал «дом», несущий — «еда» (A за шаг).
 *   Смена состояния: взял еду → разворот на π, состояние «несу»;
 *             донёс до гнезда → разворот на π, состояние «ищу».
 *
 * Детерминизм: весь randomness — seeded RNG (core/rng.js), порядок агентов
 * фиксированный → один seed даёт побитово одинаковый прогон.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const TAU = Math.PI * 2;

  class Colony {
    constructor(world, field, params) {
      this.world = world;
      this.field = field;
      this.p = {
        agents: 300,
        speed: 1.6,
        sensorDist: 7,
        sensorAngle: 0.45,
        turnRate: 0.3,
        wander: 0.3,
        deposit: 6,
        threshold: 0.05
      };
      if (params) this.setParams(params);
      this.reset();
    }

    setParams(params) {
      const checks = {
        agents: [10, 800], speed: [0.2, 4], sensorDist: [2, 12],
        sensorAngle: [0.1, 1.2], turnRate: [0.05, 1], wander: [0, 1.5],
        deposit: [0.5, 30], threshold: [0, 50]
      };
      for (const k in checks) {
        if (k in params) {
          const v = Number(params[k]);
          const [lo, hi] = checks[k];
          if (!Number.isFinite(v) || v < lo || v > hi) {
            throw new Error(k + ' вне диапазона [' + lo + ', ' + hi + ']: ' + params[k]);
          }
          this.p[k] = v;
        }
      }
    }

    reset() {
      // Создаётся ПУСТАЯ колония (n = 0): агентов добавляет только spawnInNest.
      const cap = Math.round(this.p.agents);
      this.x = new Float32Array(cap);
      this.y = new Float32Array(cap);
      this.ang = new Float32Array(cap);
      this.carrying = new Uint8Array(cap);   // 0 — ищет, 1 — несёт
      this.tripSteps = new Float32Array(cap);
      this.branchTag = new Uint8Array(cap).fill(255); // метка ветви текущего рейса (255 — нет)
      this.n = 0;
      this.steps = 0;
      this.collected = 0;
      // скользящие буферы (метрики)
      this._tripBuf = [];       // длины завершённых маршрутов
      this._deliverySteps = []; // шаги доставки (для темпа)
      this._branchBuf = [];     // 0 — короткая ветвь, 1 — длинная (двойной мост)
      this.branchZones = null;  // { short: {x0,x1,y0,y1}, long: {...} } — задаёт арена
    }

    /** Рост массивов при добавлении агентов сверх начальной ёмкости. */
    _ensure(minCap) {
      if (this.x.length >= minCap) return;
      const cap = Math.max(minCap, this.x.length * 2, 16);
      const grow = (a, Ctor) => {
        const b = new Ctor(cap);
        b.set(a);
        return b;
      };
      this.x = grow(this.x, Float32Array);
      this.y = grow(this.y, Float32Array);
      this.ang = grow(this.ang, Float32Array);
      this.carrying = grow(this.carrying, Uint8Array);
      this.tripSteps = grow(this.tripSteps, Float32Array);
      const bt = new Uint8Array(cap).fill(255);
      bt.set(this.branchTag.subarray(0, Math.min(this.branchTag.length, cap)));
      this.branchTag = bt;
    }

    /** Добавить агентов в гнезде (детерминированно по rng). Единственный способ создать агентов. */
    spawnInNest(count, rng) {
      this._ensure(Math.min(800, this.n + count));
      for (let k = 0; k < count; k++) {
        if (this.n >= 800) return; // глобальный лимит
        const a = rng() * TAU;
        const d = Math.sqrt(rng()) * this.world.nest.r * 0.8;
        const i = this.n;
        this.x[i] = this.world.nest.x + Math.cos(a) * d;
        this.y[i] = this.world.nest.y + Math.sin(a) * d;
        this.ang[i] = rng() * TAU;
        this.carrying[i] = 0;
        this.tripSteps[i] = 0;
        this.branchTag[i] = 255;
        this.n++;
      }
    }

    /** Эксперимент «потеря части агентов»: убрать долю frac популяции. */
    removeFraction(frac) {
      const kill = Math.min(this.n - 1, Math.round(this.n * Math.min(0.9, Math.max(0, frac))));
      const keep = this.n - kill;
      this.x = this.x.slice(0, keep); this.y = this.y.slice(0, keep);
      this.ang = this.ang.slice(0, keep); this.carrying = this.carrying.slice(0, keep);
      this.tripSteps = this.tripSteps.slice(0, keep);
      this.n = keep;
      return kill;
    }

    _sense(i, channel) {
      const { p, world, field } = this;
      const base = this.ang[i];
      let best = 0, bestSign = 0;
      for (let k = -1; k <= 1; k++) {
        const a = base + k * p.sensorAngle;
        const sx = this.x[i] + Math.cos(a) * p.sensorDist;
        const sy = this.y[i] + Math.sin(a) * p.sensorDist;
        const v = world.isWall(sx, sy) ? 0 : field.sample(channel, sx, sy);
        if (v > best) { best = v; bestSign = k; }
      }
      return { best, bestSign };
    }

    _tryMove(i, ang) {
      const { world, p } = this;
      const nx = this.x[i] + Math.cos(ang) * p.speed;
      const ny = this.y[i] + Math.sin(ang) * p.speed;
      if (!world.isWall(nx, ny)) {
        this.x[i] = nx; this.y[i] = ny;
        this.ang[i] = ang;
        return true;
      }
      return false;
    }

    /** Плавный поворот к целевому углу с ограничением скорости поворота. */
    _turnToward(i, target, rate) {
      let d = target - this.ang[i];
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      return this.ang[i] + Math.sign(d) * Math.min(rate, Math.abs(d));
    }

    step(rng) {
      const { world, field, p } = this;
      for (let i = 0; i < this.n; i++) {
        const channel = this.carrying[i] ? 'home' : 'food';
        const { best, bestSign } = this._sense(i, channel);
        let target;
        if (best > p.threshold) {
          // следуем за феромоном (выбор ветви в мосту — только феромонный)
          target = this.ang[i] + bestSign * p.turnRate;
          if (this.carrying[i]) {
            // лёгкий врождённый уклон к гнезду (path integration, как у муравьёв)
            const aNest = Math.atan2(world.nest.y - this.y[i], world.nest.x - this.x[i]);
            let d = aNest - target;
            while (d > Math.PI) d -= TAU;
            while (d < -Math.PI) d += TAU;
            target += Math.sign(d) * p.turnRate * 0.15;
          }
        } else if (this.carrying[i]) {
          // нет следа — идём к гнезду с лёгким дрожанием
          const aNest = Math.atan2(world.nest.y - this.y[i], world.nest.x - this.x[i]);
          target = this._turnToward(i, aNest, p.turnRate) + (rng() * 2 - 1) * p.wander * 0.25;
        } else {
          // блуждание
          target = this.ang[i] + (rng() * 2 - 1) * p.wander;
        }
        if (!this._tryMove(i, target)) this._slide(i);
        // стигмергия: несущие кладут «еду», ищущие — «дом»
        field.deposit(this.carrying[i] ? 'food' : 'home', this.x[i], this.y[i], p.deposit);
        // взаимодействие с миром
        if (this.carrying[i]) {
          this._trackBranch(i); // метка ветви запоминается при прохождении коридора
          if (world.inNest(this.x[i], this.y[i])) {
            this.collected++;
            this.carrying[i] = 0;
            this.ang[i] += Math.PI;
            this._deliverySteps.push(this.steps);
            if (this._deliverySteps.length > 500) this._deliverySteps.shift();
            this._tripBuf.push(this.tripSteps[i]);
            if (this._tripBuf.length > 200) this._tripBuf.shift();
            this.tripSteps[i] = 0;
            this._markBranch(i); // фиксация ветви возврата (двойной мост)
          }
        } else {
          // еда проверяется и в подшаге (иначе муравьи перепрыгивают клетки)
          const mx = this.x[i] - Math.cos(this.ang[i]) * p.speed * 0.5;
          const my = this.y[i] - Math.sin(this.ang[i]) * p.speed * 0.5;
          if (world.takeFood(mx, my) || world.takeFood(this.x[i], this.y[i])) {
            this.carrying[i] = 1;
            this.ang[i] += Math.PI;
            this.branchTag[i] = 255; // новый рейс — метка сброшена
          }
        }
        this.tripSteps[i]++;
      }
      this.steps++;
      field.maybeEvaporate(this.steps);
    }

    /** Скольжение вдоль стены: перебор углов, первый свободный. */
    _slide(i) {
      const cand = [0.7, -0.7, 1.4, -1.4, Math.PI];
      for (let k = 0; k < cand.length; k++) {
        if (this._tryMove(i, this.ang[i] + cand[k])) return;
      }
      // полностью зажат — остаёмся на месте
    }

    /** Запомнить ветвь, через которую идёт несущий агент (зоны задаёт арена). */
    _trackBranch(i) {
      if (!this.branchZones) return;
      const z = this.branchZones;
      const x = this.x[i], y = this.y[i];
      const inRect = (r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
      if (inRect(z.short)) this.branchTag[i] = 0;
      else if (inRect(z.long)) this.branchTag[i] = 1;
    }

    /** При доставке учесть ветвь последнего рейса. */
    _markBranch(i) {
      if (!this.branchZones) return;
      const tag = this.branchTag[i];
      if (tag === 255) return;
      this._branchBuf.push(tag);
      this.branchTag[i] = 255;
      if (this._branchBuf.length > 200) this._branchBuf.shift();
    }

    /** Доля короткой ветви в скользящем окне возвратов (0..1), NaN если мало данных. */
    shortShare() {
      if (!this.branchZones || this._branchBuf.length < 20) return NaN;
      let s = 0;
      for (const b of this._branchBuf) s += (b === 0) ? 1 : 0;
      return s / this._branchBuf.length;
    }

    /** Темп сбора: доставок за последние 300 шагов. */
    collectRate(window) {
      const w = window || 300;
      const cutoff = this.steps - w;
      let c = 0;
      for (const t of this._deliverySteps) if (t >= cutoff) c++;
      return c;
    }

    /** Средняя длина маршрута (скользящее окно), NaN если пусто. */
    meanTrip() {
      if (!this._tripBuf.length) return NaN;
      let s = 0;
      for (const t of this._tripBuf) s += t;
      return s / this._tripBuf.length;
    }

    carryingFrac() {
      let c = 0;
      for (let i = 0; i < this.n; i++) c += this.carrying[i];
      return this.n ? c / this.n : 0;
    }

    /** Колония в порядке: все координаты конечны. */
    isSane() {
      if (!Number.isFinite(this.collected) || !Number.isFinite(this.steps)) return false;
      for (let i = 0; i < this.n; i++) {
        if (!Number.isFinite(this.x[i]) || !Number.isFinite(this.y[i]) || !Number.isFinite(this.ang[i])) return false;
      }
      return true;
    }

    hash() {
      const G = g.N1KURA.core.grid;
      const pos = new Float32Array(this.n * 2);
      for (let i = 0; i < this.n; i++) { pos[i * 2] = this.x[i]; pos[i * 2 + 1] = this.y[i]; }
      return this.n + ':' + this.collected + ':' + G.hashField(pos) + ':' + this.field.hash();
    }

    /** Контрольная точка: позиции точно (JSON), поля приближённо (квантование 8 бит). */
    serialize() {
      const G = g.N1KURA.core.grid;
      const maxP = this.field.p.maxP;
      const qh = new Uint8Array(this.field.home.length);
      const qf = new Uint8Array(this.field.food.length);
      const s = 255 / maxP;
      for (let i = 0; i < qh.length; i++) {
        qh[i] = Math.max(0, Math.min(255, Math.round(this.field.home[i] * s)));
        qf[i] = Math.max(0, Math.min(255, Math.round(this.field.food[i] * s)));
      }
      return {
        format: 'n1kura-swarm-1',
        w: this.world.w, h: this.world.h,
        steps: this.steps, collected: this.collected,
        maxP: this.field.p.maxP,
        agents: this.n,
        x: Array.from(this.x, (v) => Math.round(v * 100) / 100),
        y: Array.from(this.y, (v) => Math.round(v * 100) / 100),
        ang: Array.from(this.ang, (v) => Math.round(v * 1000) / 1000),
        carrying: Array.from(this.carrying),
        trip: Array.from(this.tripSteps),
        branchTag: Array.from(this.branchTag),
        ph: G.fieldToBase64(qh), pf: G.fieldToBase64(qf),
        quantized: true
      };
    }

    static deserialize(obj, world, params) {
      if (!obj || obj.format !== 'n1kura-swarm-1') throw new Error('Неверный формат состояния колонии');
      const field = new g.N1KURA.sim.PheromoneField(obj.w, obj.h, { maxP: obj.maxP || 200 });
      const G = g.N1KURA.core.grid;
      const qh = G.fieldFromBase64(obj.ph, Uint8Array);
      const qf = G.fieldFromBase64(obj.pf, Uint8Array);
      const s = field.p.maxP / 255;
      for (let i = 0; i < qh.length; i++) { field.home[i] = qh[i] * s; field.food[i] = qf[i] * s; }
      const c = new Colony(world, field, params);
      c.reset();
      c.n = obj.agents;
      c.x = Float32Array.from(obj.x); c.y = Float32Array.from(obj.y);
      c.ang = Float32Array.from(obj.ang);
      c.carrying = Uint8Array.from(obj.carrying);
      c.tripSteps = Float32Array.from(obj.trip);
      c.branchTag = Uint8Array.from(obj.branchTag || new Array(obj.agents).fill(255));
      c.steps = obj.steps; c.collected = obj.collected;
      return c;
    }
  }

  g.N1KURA.sim.Colony = Colony;
})();
