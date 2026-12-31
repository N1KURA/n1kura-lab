/* N1KURA LAB — EMERGENT MIND — sim/swarm.js
 * Популяция агентов-учеников: сигнальная сеть, метрики коллектива,
 * абляции (сигналы/память/удаление), детерминизм через seeded RNG.
 *
 * Метрики:
 *   связность сети — доля агентов, слышавших сигнал за окно 300 шагов
 *   кооперация     — среди шагов с сигналом и без видимой еды: доля движений к сигналу
 *   разнообразие политик — средняя попарная L2-дистанция Q-таблиц (субсэмпл)
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const A = () => g.N1KURA.sim.MindAgent;

  class MindSwarm {
    constructor(world, params) {
      this.world = world;
      this.seedStr = (params && params.seedStr) || 'mind';
      this.p = {
        agents: 200,
        speed: 2.0,
        vision: 40,        // радиус зрения (патчи)
        hear: 60,          // радиус слуха (сигналы)
        memSteps: 80,      // длительность beacon памяти; 0 — памяти нет
        signals: true,     // абляция: сигналы вкл/выкл
        reactivity: 0.6,   // доля шагов, когда агент слушается сигнала (врождённый рефлекс)
        alpha: 0.2,
        gamma: 0.8,
        epsilon: 0.1
      };
      if (params) this.setParams(params);
      this.reset();
    }

    setParams(params) {
      const checks = {
        agents: [1, 300], speed: [0.5, 4], vision: [15, 80], hear: [20, 120],
        memSteps: [0, 300], alpha: [0.01, 0.6], gamma: [0.1, 0.99], epsilon: [0, 1],
        reactivity: [0, 1]
      };
      for (const k in checks) {
        if (k in params) {
          const v = Number(params[k]);
          const [lo, hi] = checks[k];
          if (!Number.isFinite(v) || v < lo || v > hi) {
            throw new Error(k + ' вне [' + lo + ', ' + hi + ']: ' + params[k]);
          }
          this.p[k] = v;
        }
      }
      if ('signals' in params) this.p.signals = !!params.signals;
    }

    reset() {
      const rng = g.N1KURA.core.makeRng(this.seedStr + '::spawn');
      this.agents = [];
      for (let k = 0; k < Math.round(this.p.agents); k++) {
        this.agents.push(new (A())(k, rng() * this.world.w, rng() * this.world.h,
          rng() * Math.PI * 2, {}));
      }
      this.steps = 0;
      this._windowCollect = [];   // шаги сборов (окно темпа)
      this._lastHeard = new Map(); // id → шаг последнего слышания сигнала
      this._coopHits = 0;         // шаги к сигналу (в выборке кооперации)
      this._coopTotal = 0;
      this.lastEdges = [];        // рёбра сети последнего шага (для рендера)
    }

    /** Синхронизировать численность (слайдер агентов). */
    setAgents(n) {
      n = Math.round(Math.max(10, Math.min(300, n)));
      while (this.agents.length > n) this.agents.pop();
      while (this.agents.length < n) {
        const rng = g.N1KURA.core.makeRng(this.seedStr + '::add' + this.agents.length);
        this.agents.push(new (A())(this.agents.length, rng() * this.world.w, rng() * this.world.h,
          rng() * Math.PI * 2, {}));
      }
    }

    removeFraction(frac) {
      const kill = Math.round(this.agents.length * Math.max(0, Math.min(0.9, frac)));
      this.agents.splice(this.agents.length - kill, kill);
      // перенумерация идентификаторов для консистентности сети
      for (let i = 0; i < this.agents.length; i++) this.agents[i].id = i;
      return kill;
    }

    resetQ() {
      for (const a of this.agents) a.resetQ();
    }

    /** Один шаг симуляции (мир продвигается колонией). */
    step(rng) {
      const world = this.world, p = this.p;
      world.step(); // регенерация ресурсов и счётчик времени мира
      // сигналящие (для слуха) — отдельный список, слух через него O(сигналящие)
      const listeners = [];
      for (const a of this.agents) if (a.signalT > 0) listeners.push(a);

      // применяем параметры обучения
      const ap = {
        speed: p.speed, vision: p.vision, hear: p.hear, memSteps: p.memSteps,
        signals: p.signals, alpha: p.alpha, gamma: p.gamma, epsilon: p.epsilon,
        reactivity: p.reactivity
      };

      let coopHits = 0, coopTotal = 0;
      const edges = [];
      let listenCount = 0;

      for (const a of this.agents) {
        a.step(world, rng, ap, p.signals ? listeners : null);
        // сеть сигналов
        if (a.signalSource >= 0) {
          edges.push([a.id, a.signalSource]);
          this._lastHeard.set(a.id, this.steps);
          listenCount++;
          // кооперация: сигнал слышен, еды не видно, шаг выполнен по рефлексу к сигналу
          if (a.foodDir === 0 && a.signalDir !== 0) {
            coopTotal++;
            if (a.innateFollow) coopHits++;
          }
        }
      }

      this.lastEdges = edges;
      this._coopHits += coopHits;
      this._coopTotal += coopTotal;
      if (this._coopTotal > 3000) { this._coopHits = Math.round(this._coopHits / 2); this._coopTotal = Math.round(this._coopTotal / 2); }

      // сборы в окно
      const newCollected = world.collected - this._lastCollected;
      this._lastCollected = world.collected;
      for (let k = 0; k < newCollected; k++) this._windowCollect.push(this.steps);
      while (this._windowCollect.length > 2000) this._windowCollect.shift();

      this.steps++;
    }

    connect() {
      this._lastCollected = this.world.collected;
    }

    /** Коллективная эффективность: сборов за окно 300 шагов. */
    collectRate(window) {
      const w = window || 300, cut = this.steps - w;
      let c = 0;
      for (const t of this._windowCollect) if (t >= cut) c++;
      return c;
    }

    individualRate(window) {
      const n = this.agents.length;
      return n ? this.collectRate(window) / n : 0;
    }

    /** Связность сети: доля агентов, слышавших сигнал за окно 300 шагов. */
    connectivity() {
      if (!this.agents.length) return 0;
      let c = 0;
      for (const a of this.agents) {
        const t = this._lastHeard.get(a.id);
        if (t !== undefined && this.steps - t <= 300) c++;
      }
      return c / this.agents.length;
    }

    /** Уровень кооперации: доля движений к сигналу среди релевантных шагов (0..1). */
    cooperation() {
      return this._coopTotal ? this._coopHits / this._coopTotal : NaN;
    }

    /** Разнообразие политик: средняя попарная L2-дистанция Q-таблиц (субсэмпл 50). */
    policyDiversity(rng) {
      const n = this.agents.length;
      if (n < 2) return 0;
      const K = Math.min(50, n);
      let sum = 0;
      for (let k = 0; k < 60; k++) {
        const a = this.agents[Math.floor(rng() * n)];
        const b = this.agents[Math.floor(rng() * n)];
        if (a === b) continue;
        let s = 0;
        for (let i = 0; i < a.Q.length; i += 7) { // стрижённый обход для скорости
          const d = a.Q[i] - b.Q[i];
          s += d * d;
        }
        sum += Math.sqrt(s);
      }
      return sum / 60;
    }

    isSane() {
      for (const a of this.agents) {
        if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.ang)) return false;
        for (let i = 0; i < a.Q.length; i++) if (!Number.isFinite(a.Q[i])) return false;
      }
      return true;
    }

    hash() {
      const G = g.N1KURA.core.grid;
      const pos = new Float32Array(this.agents.length * 3);
      for (let i = 0; i < this.agents.length; i++) {
        pos[i * 3] = this.agents[i].x; pos[i * 3 + 1] = this.agents[i].y; pos[i * 3 + 2] = this.agents[i].ang;
      }
      let qs = 0;
      for (const a of this.agents) qs += a.Q[0] + a.Q[15 * 4 + 2];
      return `${this.agents.length}:${this.world.collected}:${G.hashField(pos)}:${qs.toFixed(4)}`;
    }

    serialize() {
      const G = g.N1KURA.core.grid;
      const pos = new Float32Array(this.agents.length * 3);
      for (let i = 0; i < this.agents.length; i++) {
        pos[i * 3] = this.agents[i].x; pos[i * 3 + 1] = this.agents[i].y; pos[i * 3 + 2] = this.agents[i].ang;
      }
      return { format: 'n1kura-mind-1', w: this.world.w, h: this.world.h,
               steps: this.steps, n: this.agents.length,
               pos: G.fieldToBase64(pos),
               memAge: this.agents.map((a) => (a.memAge === Infinity ? -1 : a.memAge)),
               memX: this.agents.map((a) => Math.round(a.memX * 10) / 10),
               memY: this.agents.map((a) => Math.round(a.memY * 10) / 10),
               q: this.agents.map((a) => Array.from(a.Q)) };
    }

    static deserialize(obj, params) {
      if (!obj || obj.format !== 'n1kura-mind-1') throw new Error('Неверный формат состояния Mind');
      const G = g.N1KURA.core.grid;
      const world = new g.N1KURA.sim.MindWorld(obj.w, obj.h, 'ckpt', 8);
      const swarm = new MindSwarm(world, params);
      swarm.agents = [];
      const pos = G.fieldFromBase64(obj.pos, Float32Array);
      for (let i = 0; i < obj.n; i++) {
        const a = new (A())(i, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], {});
        a.Q = Float32Array.from(obj.q[i]);
        a.memAge = obj.memAge[i] === -1 ? Infinity : obj.memAge[i];
        a.memX = obj.memX[i]; a.memY = obj.memY[i];
        swarm.agents.push(a);
      }
      swarm.steps = obj.steps;
      swarm.connect();
      return swarm;
    }
  }

  g.N1KURA.sim.MindSwarm = MindSwarm;
})();
