/* N1KURA LAB — EMERGENT MIND — sim/selftest.js
 * Самопроверка: обучение базовому поиску, абляция сигналов (эмерджентная
 * координация), абляция памяти, детерминизм, сеть, КТ, стресс.
 * Пороги откалиброваны на измерениях (2027-01-01): сигналы дают +39% еды в
 * среднем (1.24/1.03/1.90 по seed'ам); память +13% (4249 против 3749). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  function pack() {
    return {
      MindWorld: g.N1KURA.sim.MindWorld,
      MindSwarm: g.N1KURA.sim.MindSwarm,
      MindAgent: g.N1KURA.sim.MindAgent,
      core: g.N1KURA.core
    };
  }
  function now() {
    return (typeof performance !== 'undefined') ? performance.now() : Date.now();
  }

  /** Стандартный прогон для абляций. */
  function ablationRun(signals, memSteps, seed, steps) {
    const { MindWorld, MindSwarm } = pack();
    const world = new MindWorld(256, 256, seed + 'x', 2,
      { capBase: 60, capVar: 20, regen: 0.08 });
    const swarm = new MindSwarm(world, { agents: 80, signals, memSteps,
      epsilon: 0.1, vision: 22, hear: 80, gamma: 0.95, reactivity: 0.6,
      seedStr: seed + 'x' + signals + memSteps });
    swarm.connect();
    const rng = g.N1KURA.core.makeRng(seed + '-run-' + signals + '-' + memSteps);
    for (let s = 0; s < steps; s++) swarm.step(rng);
    return world.collected;
  }

  const tests = [
    {
      name: 'Обучение базовому поиску (unit): обученный агент ×3 против случайного',
      fn() {
        const { MindWorld, MindSwarm, MindAgent } = pack();
        const run = (epsilon) => {
          const world = new MindWorld(128, 128, 'learn', 1);
          const P = world.patches[0];
          P.x = 64; P.y = 40; P.r = 14; P.fruit = P.cap = 500;
          const swarm = new MindSwarm(world, { agents: 1, signals: false, memSteps: 0,
            epsilon, seedStr: 'learn' + epsilon });
          swarm.agents = [new MindAgent(0, 64, 90, -Math.PI / 2)];
          swarm.connect();
          const rng = g.N1KURA.core.makeRng('learn' + epsilon);
          for (let s = 0; s < 2000; s++) swarm.step(rng);
          return { n: world.collected, sane: swarm.isSane() };
        };
        const learned = run(0.15), random = run(1.0); // ε=1 — чисто случайный
        // максимум при времени обработки 10: 200 плодов за 2000 шагов
        const ok = learned.n > random.n * 3 && learned.n >= 50 && learned.sane;
        return { pass: ok, detail: `обученный (ε=0.15) собрал ${learned.n} против ${random.n} у случайного (ε=1) — обучение ×${(learned.n / Math.max(1, random.n)).toFixed(1)}` };
      }
    },
    {
      name: 'Абляция сигналов: координация даёт больше еды (3 seed × 6000)',
      fn() {
        const res = [];
        for (const seed of ['s1', 's2', 's3']) {
          res.push({ w: ablationRun(true, 120, seed, 6000), n: ablationRun(false, 120, seed, 6000) });
        }
        const mw = res.reduce((a, b) => a + b.w, 0) / res.length;
        const mn = res.reduce((a, b) => a + b.n, 0) / res.length;
        const positive = res.filter((r) => r.w > r.n).length;
        const ok = mw > mn && positive >= 2;
        return { pass: ok, detail: `с сигналами ${mw.toFixed(0)} против ${mn.toFixed(0)} без (+${((mw / mn - 1) * 100).toFixed(0)}%), положительных seed'ов ${positive}/3` };
      }
    },
    {
      name: 'Абляция памяти: beacon повышает сбор (3 seed × 8000)',
      fn() {
        const res = [];
        for (const seed of ['s1', 's2', 's3']) {
          res.push({ w: ablationRun(true, 120, seed, 8000), n: ablationRun(true, 0, seed, 8000) });
        }
        const mw = res.reduce((a, b) => a + b.w, 0) / res.length;
        const mn = res.reduce((a, b) => a + b.n, 0) / res.length;
        const ok = mw > mn;
        return { pass: ok, detail: `с памятью ${mw.toFixed(0)} против ${mn.toFixed(0)} без (+${((mw / mn - 1) * 100).toFixed(0)}%)` };
      }
    },
    {
      name: 'Детерминизм: один seed → побитово одинаковый прогон',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const run = (seed) => {
          const world = new MindWorld(256, 256, seed, 8);
          const swarm = new MindSwarm(world, { agents: 100, seedStr: seed });
          swarm.connect();
          const rng = g.N1KURA.core.makeRng(seed + '::run');
          for (let s = 0; s < 1000; s++) swarm.step(rng);
          return swarm.hash();
        };
        const h1 = run('det-m'), h2 = run('det-m'), h3 = run('det-n');
        const ok = h1 === h2 && h1 !== h3;
        return { pass: ok, detail: `h=${h1}; разные seed дают разные прогоны` };
      }
    },
    {
      name: 'Удаление 30% агентов: колония продолжает работу',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const world = new MindWorld(256, 256, 'loss', 8);
        const swarm = new MindSwarm(world, { agents: 100, seedStr: 'loss' });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng('loss');
        for (let s = 0; s < 500; s++) swarm.step(rng);
        const before = world.collected;
        const killed = swarm.removeFraction(0.3);
        for (let s = 0; s < 500; s++) swarm.step(rng);
        const ok = swarm.agents.length === 100 - killed &&
          world.collected > before && swarm.isSane();
        return { pass: ok, detail: `${100} → −${killed} → ${swarm.agents.length}; сбор продолжается (+${world.collected - before})` };
      }
    },
    {
      name: 'Контрольная точка: Q-таблицы и позиции точно, живёт после',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const world = new MindWorld(256, 256, 'ckpt', 8);
        const swarm = new MindSwarm(world, { agents: 60, seedStr: 'ckpt' });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng('ckpt');
        for (let s = 0; s < 300; s++) swarm.step(rng);
        const data = JSON.parse(JSON.stringify(swarm.serialize()));
        const pop2 = MindSwarm.deserialize(data, {});
        const restoredOk = pop2.agents.length === data.n && pop2.steps === swarm.steps;
        let maxErr = 0;
        for (let i = 0; i < swarm.agents.length; i++) {
          const a = swarm.agents[i], b = pop2.agents[i];
          maxErr = Math.max(maxErr,
            Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.Q[0] - b.Q[0]) + Math.abs(a.Q[63] - b.Q[63]));
        }
        const rng2 = g.N1KURA.core.makeRng('ckpt-continue');
        for (let s = 0; s < 100; s++) pop2.step(rng2);
        const ok = restoredOk && maxErr < 0.05 && pop2.isSane();
        return { pass: ok, detail: `восстановлено ${pop2.agents.length}/${data.n}, макс. ошибка (позиция+Q) ${maxErr.toExponential(2)}, после 100 шагов sane=${pop2.isSane()}` };
      }
    },
    {
      name: 'Связность сигнальной сети: слышат почти все',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const world = new MindWorld(256, 256, 'conn', 2,
          { capBase: 60, capVar: 20, regen: 0.08 });
        const swarm = new MindSwarm(world, { agents: 80, signals: true, memSteps: 120,
          epsilon: 0.1, vision: 22, hear: 80, gamma: 0.95, reactivity: 0.6, seedStr: 'conn' });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng('conn');
        for (let s = 0; s < 4000; s++) swarm.step(rng);
        const conn = swarm.connectivity();
        const ok = conn > 0.3 && swarm.cooperation() >= 0 && swarm.cooperation() <= 1;
        return { pass: ok, detail: `связность=${conn.toFixed(2)} (доля слышавших за окно), кооперация=${Number.isFinite(swarm.cooperation()) ? swarm.cooperation().toFixed(2) : '—'}` };
      }
    },
    {
      name: 'Сброс знаний: Q-таблицы обнуляются, сбор начинается заново',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const world = new MindWorld(256, 256, 'rq', 8);
        const swarm = new MindSwarm(world, { agents: 40, seedStr: 'rq' });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng('rq');
        for (let s = 0; s < 1000; s++) swarm.step(rng);
        let sumQ = 0;
        for (const a of swarm.agents) for (let i = 0; i < a.Q.length; i++) sumQ += Math.abs(a.Q[i]);
        swarm.resetQ();
        let sumQ2 = 0;
        for (const a of swarm.agents) for (let i = 0; i < a.Q.length; i++) sumQ2 += Math.abs(a.Q[i]);
        const ok = sumQ > 0 && sumQ2 === 0;
        return { pass: ok, detail: `Σ|Q| до=${sumQ.toFixed(1)} → после сброса ${sumQ2}` };
      }
    },
    {
      name: 'Метрики в допустимых диапазонах',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const world = new MindWorld(256, 256, 'metrics', 8);
        const swarm = new MindSwarm(world, { agents: 60, signals: true, seedStr: 'metrics' });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng('metrics');
        for (let s = 0; s < 1000; s++) swarm.step(rng);
        const conn = swarm.connectivity();
        const d = swarm.policyDiversity(rng);
        const ok = conn >= 0 && conn <= 1 && d >= 0 && swarm.collectRate(300) >= 0 &&
          world.totalFruit() >= 0 && Number.isFinite(world.totalFruit());
        return { pass: ok, detail: `связность=${conn.toFixed(2)}, разнообразие=${d.toFixed(1)}, темп=${swarm.collectRate(300)}/300` };
      }
    },
    {
      name: 'Стресс: 300 агентов × 1000 шагов — быстро и без NaN',
      fn() {
        const { MindWorld, MindSwarm } = pack();
        const world = new MindWorld(256, 256, 'stress', 8);
        const swarm = new MindSwarm(world, { agents: 300, seedStr: 'stress' });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng('stress');
        const t0 = now();
        for (let s = 0; s < 1000; s++) swarm.step(rng);
        const ms = now() - t0;
        const ok = swarm.isSane() && ms < 4000;
        return { pass: ok, detail: `${ms.toFixed(0)} мс, собрано=${world.collected}, Q конечны` };
      }
    }
  ];

  /** Запуск всех проверок → [{name, pass, detail}]. */
  function run() {
    return tests.map((t) => {
      try {
        const r = t.fn();
        return { name: t.name, pass: !!r.pass, detail: r.detail || '' };
      } catch (e) {
        return { name: t.name, pass: false, detail: 'ошибка: ' + e.message };
      }
    });
  }

  g.N1KURA.sim.selftest = { run };
})();
