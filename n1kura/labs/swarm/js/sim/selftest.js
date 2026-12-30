/* N1KURA LAB — SWARM INTELLIGENCE — sim/selftest.js
 * Самопроверка: детерминизм, непроницаемость стен, сбор еды, сходимость
 * двойного моста, потеря агентов, контрольные точки, стресс.
 * Пороги откалиброваны на измерениях (2026-12-31, probe): мост сходится к
 * короткой ветви до ~0.98 после 6000 шагов; фуражировка ~960/1900 за 3000. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  function pack() {
    return {
      SwarmWorld: g.N1KURA.sim.SwarmWorld,
      PheromoneField: g.N1KURA.sim.PheromoneField,
      Colony: g.N1KURA.sim.Colony,
      arenas: g.N1KURA.sim.arenas,
      core: g.N1KURA.core
    };
  }
  function now() {
    return (typeof performance !== 'undefined') ? performance.now() : Date.now();
  }

  const tests = [
    {
      name: 'Детерминизм: один seed → побитово одинаковый прогон',
      fn() {
        const { arenas } = pack();
        const run = (seed) => {
          const a = arenas.build('forage', seed);
          for (let s = 0; s < 800; s++) a.colony.step(a.rng);
          return a.colony.hash();
        };
        const h1 = run('selftest-a'), h2 = run('selftest-a'), h3 = run('selftest-b');
        const ok = h1 === h2 && h1 !== h3;
        return { pass: ok, detail: `h=${h1}; другой seed даёт другой прогон` };
      }
    },
    {
      name: 'Испарение феромона монотонно убывает и не уходит в минус',
      fn() {
        const { PheromoneField } = pack();
        const f = new PheromoneField(64, 64, { evap: 0.1 });
        f.deposit('food', 32, 32, 100);
        const v0 = f.sample('food', 32, 32);
        let ok = v0 === 100;
        for (let k = 0; k < 30; k++) f.maybeEvaporate(k + 1);
        const v1 = f.sample('food', 32, 32);
        ok = ok && v1 > 0 && v1 < v0;
        for (let k = 0; k < 2000; k++) f.maybeEvaporate(k + 1);
        const v2 = f.sample('food', 32, 32);
        ok = ok && v2 >= 0 && v2 < 0.001 && Number.isFinite(v2);
        return { pass: ok, detail: `100 → ${v1.toFixed(2)} (30 испарений) → ${v2.toExponential(2)} (к нуля)` };
      }
    },
    {
      name: 'Агенты не покидают мир (2000 шагов фуражировки)',
      fn() {
        const { arenas } = pack();
        const a = arenas.build('forage', 'bounds');
        for (let s = 0; s < 2000; s++) a.colony.step(a.rng);
        let ok = true;
        for (let i = 0; i < a.colony.n; i++) {
          const x = a.colony.x[i], y = a.colony.y[i];
          if (!(x >= 0 && x < 256 && y >= 0 && y < 256 && Number.isFinite(x) && Number.isFinite(y))) { ok = false; break; }
        }
        return { pass: ok, detail: `${a.colony.n} агентов внутри [0,256)² после 2000 шагов` };
      }
    },
    {
      name: 'Стены непроницаемы (3000 шагов против сплошной стены)',
      fn() {
        const { SwarmWorld, PheromoneField, Colony } = pack();
        const world = new SwarmWorld(256, 256);
        world.addBorder(2);
        world.addWallRect(128, 0, 130, 255);
        const field = new PheromoneField(256, 256);
        const colony = new Colony(world, field, { agents: 200 });
        const rng = g.N1KURA.core.makeRng('walltest');
        colony.spawnInNest(200, rng);
        for (let s = 0; s < 3000; s++) colony.step(rng);
        let leaked = 0;
        for (let i = 0; i < colony.n; i++) if (colony.x[i] > 131.5) leaked++;
        const ok = leaked === 0 && colony.isSane();
        return { pass: ok, detail: `проб={${leaked}} из ${colony.n} агентов (стена x=128..130)` };
      }
    },
    {
      name: 'Коллективный сбор еды: > 50 единиц за 2000 шагов',
      fn() {
        const { arenas } = pack();
        const a = arenas.build('forage', 'foodtest');
        for (let s = 0; s < 2000; s++) a.colony.step(a.rng);
        const ok = a.colony.collected > 50 && a.colony.isSane();
        return { pass: ok, detail: `собрано ${a.colony.collected} из 1900; темп(300)=${a.colony.collectRate(300)}` };
      }
    },
    {
      name: 'Двойной мост: колония выбирает короткую ветвь (доля > 0.6 после 6000 шагов)',
      fn() {
        const { arenas } = pack();
        const a = arenas.build('bridge', 'bridgetest');
        for (let s = 0; s < 6000; s++) a.colony.step(a.rng);
        const share = a.colony.shortShare();
        const ok = Number.isFinite(share) && share > 0.6 && a.colony.collected > 100;
        return { pass: ok, detail: `доля короткой=${share.toFixed(3)} (окно 200 возвратов), собрано=${a.colony.collected}; классика Deneubourg: сходимость к короткой` };
      }
    },
    {
      name: 'Потеря 30% агентов: популяция и симуляция живут',
      fn() {
        const { arenas } = pack();
        const a = arenas.build('forage', 'loss');
        const n0 = a.colony.n;
        const killed = a.colony.removeFraction(0.3);
        for (let s = 0; s < 500; s++) a.colony.step(a.rng);
        const ok = a.colony.n === n0 - killed && a.colony.isSane() && a.colony.steps >= 500;
        return { pass: ok, detail: `${n0} → −${killed} → ${a.colony.n}; симуляция после потери работает` };
      }
    },
    {
      name: 'Контрольная точка: позиции точно, поля приближённо, колония живёт',
      fn() {
        const { arenas, Colony } = pack();
        const a = arenas.build('forage', 'ckpt');
        for (let s = 0; s < 300; s++) a.colony.step(a.rng);
        const data = JSON.parse(JSON.stringify(a.colony.serialize()));
        const savedCollected = data.collected;
        const b = Colony.deserialize(data, a.world, a.colony.p);
        let maxPosErr = 0;
        for (let i = 0; i < a.colony.n; i++) {
          maxPosErr = Math.max(maxPosErr,
            Math.abs(a.colony.x[i] - b.x[i]) + Math.abs(a.colony.y[i] - b.y[i]));
        }
        const restoredOk = b.n === a.colony.n && b.collected === savedCollected;
        // КТ не сохраняет состояние ГСЧ (документировано): продолжаем со свежим rng
        const rng2 = g.N1KURA.core.makeRng('ckpt-continue');
        for (let s = 0; s < 100; s++) b.step(rng2);
        const ok = restoredOk && maxPosErr < 0.02 && b.isSane() && b.collected >= savedCollected;
        return { pass: ok, detail: `макс. ошибка позиций ${maxPosErr.toExponential(2)} (квантование 0.01), собрано ${savedCollected} → после 100 шагов ${b.collected}` };
      }
    },
    {
      name: 'Метрики в допустимых диапазонах',
      fn() {
        const { arenas } = pack();
        const a = arenas.build('forage', 'metrics');
        for (let s = 0; s < 1000; s++) a.colony.step(a.rng);
        const cf = a.colony.carryingFrac();
        const mt = a.colony.meanTrip();
        const ok = cf >= 0 && cf <= 1 && Number.isFinite(mt) && mt > 0 &&
          a.world.foodTotal >= 0 && a.world.foodTotal <= 1900;
        return { pass: ok, detail: `несущих=${cf.toFixed(3)}, средний маршрут=${mt.toFixed(0)}, еды осталось=${a.world.foodTotal}` };
      }
    },
    {
      name: 'Стресс: 500 агентов × 1000 шагов — быстро и без NaN',
      fn() {
        const { arenas } = pack();
        const a = arenas.build('forage', 'stress', { agents: 500 });
        const t0 = now();
        for (let s = 0; s < 1000; s++) a.colony.step(a.rng);
        const ms = now() - t0;
        const ok = a.colony.isSane() && ms < 5000 && a.field.hash().length > 0;
        return { pass: ok, detail: `${ms.toFixed(0)} мс, собрано=${a.colony.collected}, состояние конечное` };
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
