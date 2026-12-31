/* N1KURA LAB — EMERGENT MIND — sim/agent.js
 * Агент: локальное восприятие, ограниченная память (beacon), табличное
 * Q-обучение базового поиска + ВРОЖДЁННЫЙ рефлекс на сигналы (как реакция
 * пчёл на танец: протокол и реакция врождённые, базовый поиск — выученный).
 *
 * Восприятие → состояние Q (16 состояний × 4 действия):
 *   foodDir ∈ {0 нет, 1 прямо, 2 слева, 3 справа} — ближайший источник плодов
 *   memDir  ∈ {0 нет, 1 прямо, 2 слева, 3 справа} — beacon памяти
 *   s = foodDir·4 + memDir
 *
 * Действия: 0 вперёд, 1 влево (−60°), 2 вправо (+60°), 3 «поиск» (случайный поворот).
 *
 * Обучение: Q(s,a) ← Q(s,a) + α·(r + γ·maxQ(s') − Q(s,a));
 *   r = +питательность плода (10 патч / 18 вспышка) − 0.02 (стоимость времени).
 *   Сигнальное состояние считается ценным врождённо: maxQ(s') = max(maxQ(s'), V_SIG=15),
 *   поэтому обучение ведёт агентов в зону слышимости сигналов.
 *
 * Рефлекс: при heard signal и невидимой еде агент с вероятностью reactivity
 * поворачивает к сигналу (действие помечено как «следование»).
 *
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const STATES = 16;
  const ACTIONS = 4;
  const V_SIG = 15; // врождённая ценность сигнального состояния

  /** Направление на цель: 0 нет, 1 прямо (±0.6 rad), 2 слева, 3 справа. */
  function dirCode(ang, targetAng) {
    if (targetAng === null) return 0;
    let d = targetAng - ang;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) <= 0.6) return 1;
    return d < 0 ? 2 : 3;
  }

  class MindAgent {
    constructor(id, x, y, ang) {
      this.id = id;
      this.x = x; this.y = y; this.ang = ang;
      this.Q = new Float32Array(STATES * ACTIONS);
      this.memX = 0; this.memY = 0; this.memAge = Infinity;
      this.signalT = 0;
      this.eatCooldown = 0;
      this.state = 0;
      this.innateFollow = false; // шаг выполнен по рефлексу на сигнал
      this.signalDir = 0;
      this.signalSource = -1;
      this.foodDir = 0;
      this.memDir = 0;
      this._prevS = 0; this._prevA = 0; this._pendingR = 0; this._hasPrev = false;
    }

    resetQ() { this.Q.fill(0); this._hasPrev = false; }

    /** Один шаг: восприятие → рефлекс/действие → движение → питание → обучение. */
    step(world, rng, p, listeners) {
      // ---------- восприятие ----------
      const food = world.nearestFruit(this.x, this.y, p.vision);
      const foodTarget = food ? Math.atan2(food.patch.y - this.y, food.patch.x - this.x) : null;
      const foodDir = dirCode(this.ang, foodTarget);

      let signalDir = 0, signalSource = -1;
      if (p.signals && listeners && listeners.length) {
        let best = null, bestD = p.hear * p.hear;
        for (let k = 0; k < listeners.length; k++) {
          const s = listeners[k];
          if (s.id === this.id) continue;
          const dx = s.x - this.x, dy = s.y - this.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD) { bestD = d2; best = s; }
        }
        if (best) {
          signalDir = dirCode(this.ang, Math.atan2(best.y - this.y, best.x - this.x));
          signalSource = best.id;
        }
      }

      let memDir = 0;
      if (p.memSteps > 0 && this.memAge < p.memSteps) {
        memDir = dirCode(this.ang, Math.atan2(this.memY - this.y, this.memX - this.x));
      }

      const s = foodDir * 4 + memDir;

      // ---------- рефлекс на сигнал или ε-greedy ----------
      let a;
      this.innateFollow = false;
      const reflexActive = p.signals && foodDir === 0 && signalDir !== 0 && rng() < p.reactivity;
      if (reflexActive) {
        a = signalDir === 1 ? 0 : (signalDir === 2 ? 1 : 2);
        this.innateFollow = true;
      } else if (rng() < p.epsilon) {
        a = Math.floor(rng() * ACTIONS) % ACTIONS;
      } else {
        let best = 0, bestV = -Infinity;
        for (let k = 0; k < ACTIONS; k++) {
          const v = this.Q[s * ACTIONS + k];
          if (v > bestV) { bestV = v; best = k; }
        }
        a = best;
      }

      // ---------- движение ----------
      if (a === 1) this.ang -= 1.05;
      else if (a === 2) this.ang += 1.05;
      else if (a === 3) this.ang += (rng() * 2 - 1) * 1.5;
      this.x += Math.cos(this.ang) * p.speed;
      this.y += Math.sin(this.ang) * p.speed;
      if (this.x < 2) { this.x = 2; this.ang = Math.PI - this.ang; }
      if (this.y < 2) { this.y = 2; this.ang = -this.ang; }
      if (this.x > world.w - 2) { this.x = world.w - 2; this.ang = Math.PI - this.ang; }
      if (this.y > world.h - 2) { this.y = world.h - 2; this.ang = -this.ang; }

      // ---------- потребление и награда ----------
      let r = -0.02;
      if (this.eatCooldown > 0) this.eatCooldown--;
      const eatenValue = (this.eatCooldown <= 0) ? world.tryEat(this.x, this.y) : 0;
      if (eatenValue > 0) {
        this.eatCooldown = 10; // время обработки пищи
        r += eatenValue;
        this.memX = this.x; this.memY = this.y; this.memAge = 0;
        if (p.signals && eatenValue >= 15) this.signalT = 40; // протокол: танец только за вспышку (как пчёлы за богатый нектар)
      }
      if (this.memAge !== Infinity && this.memAge < 1e6) this.memAge++;

      // ---------- Q-обновление (врождённая ценность сигнальных состояний) ----------
      if (this._hasPrev) {
        const old = this._prevS * ACTIONS + this._prevA;
        let maxNext = -Infinity;
        for (let k = 0; k < ACTIONS; k++) {
          const v = this.Q[s * ACTIONS + k];
          if (v > maxNext) maxNext = v;
        }
        if (foodDir === 0 && signalDir !== 0 && maxNext < V_SIG) maxNext = V_SIG;
        this.Q[old] += p.alpha * (this._pendingR + p.gamma * maxNext - this.Q[old]);
      }
      this._pendingR = r;
      this._prevS = s;
      this._prevA = a;
      this._hasPrev = true;

      this.state = s;
      this.lastAction = a;
      this.lastReward = r;
      this.signalDir = signalDir;
      this.signalSource = signalSource;
      this.foodDir = foodDir;
      this.memDir = memDir;
      if (this.signalT > 0) this.signalT--;
      return r;
    }

    /** Жадное действие для состояния (оценка политик). */
    greedyAction(s) {
      let best = 0, bestV = -Infinity;
      for (let k = 0; k < ACTIONS; k++) {
        const v = this.Q[s * ACTIONS + k];
        if (v > bestV) { bestV = v; best = k; }
      }
      return best;
    }
  }

  g.N1KURA.sim.MindAgent = MindAgent;
  g.N1KURA.sim.MIND_STATES = STATES;
  g.N1KURA.sim.MIND_ACTIONS = ACTIONS;
})();
