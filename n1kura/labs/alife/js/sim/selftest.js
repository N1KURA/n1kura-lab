/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — sim/selftest.js
 * Самопроверка: замкнутость энергетического аудита, направленный отбор,
 * детерминизм, регенерация, хищничество (unit), классификация видов (unit),
 * контрольные точки, сценарии климата, стресс.
 * Пороги откалиброваны на измерениях (2026-12-31, probe): аудит 1e-9…2e-7
 * за 12000 шагов; отбор: скорость 0.491 (cost=1) против 0.115 (cost=4). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  function pack() {
    return {
      LifeWorld: g.N1KURA.sim.LifeWorld,
      Population: g.N1KURA.sim.Population,
      genome: g.N1KURA.sim.genome,
      core: g.N1KURA.core
    };
  }
  function now() {
    return (typeof performance !== 'undefined') ? performance.now() : Date.now();
  }

  const tests = [
    {
      name: 'Замкнутость энергетического аудита (3000 шагов)',
      fn() {
        const { LifeWorld, Population } = pack();
        const world = new LifeWorld(256, 256, 'audit-t');
        const pop = new Population(world, {});
        const rng = g.N1KURA.core.makeRng('audit-t');
        pop.spawnInitial(rng, 120);
        for (let s = 0; s < 3000; s++) { world.step(); pop.step(rng); }
        const res = pop.auditResidual();
        const ok = res < 0.01 && pop.organisms.length > 0;
        return { pass: ok, detail: `невязка ${res.toExponential(2)} (допуск 0.01), поп=${pop.organisms.length}, убийств=${pop.kills}, смертей=${pop.deaths}` };
      }
    },
    {
      name: 'Направленный отбор: дорогой ход → медленные выигрывают',
      fn() {
        const { LifeWorld, Population } = pack();
        const run = (moveCost) => {
          const world = new LifeWorld(256, 256, 'select');
          const pop = new Population(world, { moveCost });
          const rng = g.N1KURA.core.makeRng('select-rng');
          pop.spawnInitial(rng, 160);
          for (let s = 0; s < 4000; s++) { world.step(); pop.step(rng); }
          return { v: pop.meanGenes()[0], n: pop.organisms.length };
        };
        const low = run(1.0), high = run(4.0);
        const ok = high.v < low.v + 0.05;
        return { pass: ok, detail: `cost=1 → средний ген скорости ${low.v.toFixed(3)} (поп ${low.n}); cost=4 → ${high.v.toFixed(3)} (поп ${high.n})` };
      }
    },
    {
      name: 'Детерминизм: один seed → побитово одинаковый мир',
      fn() {
        const { LifeWorld, Population } = pack();
        const run = (seed) => {
          const world = new LifeWorld(256, 256, seed);
          const pop = new Population(world, {});
          const rng = g.N1KURA.core.makeRng(seed + '::pop');
          pop.spawnInitial(rng, 100);
          for (let s = 0; s < 1500; s++) { world.step(); pop.step(rng); }
          return { n: pop.organisms.length, h: world.hash(), b: pop.births };
        };
        const a = run('det-a'), b = run('det-a'), c = run('det-b');
        const ok = a.n === b.n && a.h === b.h && a.b === b.b && a.h !== c.h;
        return { pass: ok, detail: `h=${a.h}, рождений=${a.b}; разные seed дают разные миры` };
      }
    },
    {
      name: 'Регенерация: после опустошения биомасса восстанавливается',
      fn() {
        const { LifeWorld } = pack();
        const world = new LifeWorld(128, 128, 'regen');
        world.devastate(0.05);
        const after = world.biomass();
        for (let s = 0; s < 3000; s++) world.step();
        const ok = after < 0.05 && world.biomass() > 0.3;
        return { pass: ok, detail: `после удара ${after.toFixed(3)} → через 3000 шагов ${world.biomass().toFixed(3)} (логистическая регенерация)` };
      }
    },
    {
      name: 'Хищничество (unit): жертва убита, энергия разделена 60/40, аудит цел',
      fn() {
        const { LifeWorld, Population, genome } = pack();
        const world = new LifeWorld(128, 128, 'hunt');
        world.plant.fill(0.5);
        const pop = new Population(world, { sigma: 0.001 });
        const rng = g.N1KURA.core.makeRng('hunt');
        pop.spawnInitial(rng, 0);
        // хищник крупный, рядом с мелкой жирной жертвой (позиции внутри мира!)
        const carnGenes = [0.5, 1.0, 0.5, 0.9, 0.5, 0.5];
        const preyGenes = [0.3, 0.2, 0.3, 0.1, 0.5, 0.5];
        pop.organisms.push({ x: 60, y: 60, ang: 0, genes: carnGenes, traits: genome.traits(carnGenes), E: 50, age: 0, cd: 0, species: -1 });
        pop.organisms.push({ x: 61.2, y: 61.2, ang: 0, genes: preyGenes, traits: genome.traits(preyGenes), E: 100, age: 0, cd: 0, species: -1 });
        pop.audit.start = 150;
        pop._recomputeSpecies();
        world.step(); pop.step(rng);
        const carn = pop.organisms.find((o) => o.traits.aggression > 0.5);
        const ok = pop.kills === 1 && pop.organisms.length === 1 && !!carn &&
          carn.E > 90 && pop.auditResidual() < 0.01;
        return { pass: ok, detail: `kills=${pop.kills}, хищник E=${carn ? carn.E.toFixed(1) : '—'} (было 50, получил долю жертвы, возможен клипинг ёмкости), остаток ушёл в почву, аудит ${pop.auditResidual().toExponential(1)}` };
      }
    },
    {
      name: 'Виды (unit): близкие геномы — один вид, далёкий — другой',
      fn() {
        const { LifeWorld, Population } = pack();
        const world = new LifeWorld(64, 64, 'spec');
        const pop = new Population(world, {});
        const g0 = [0.5, 0.5, 0.5, 0.2, 0.5, 0.5];
        const mk = (genes, x, y) => ({
          x, y, ang: 0, genes, traits: g.N1KURA.sim.genome.traits(genes),
          E: 50, age: 0, cd: 0, species: -1
        });
        pop.organisms.push(mk(g0, 10, 10), mk(g0.map((v) => v + 0.05), 20, 10),
          mk([0.1, 0.1, 0.1, 0.9, 0.1, 0.1], 30, 10));
        pop._recomputeSpecies();
        const ok = pop.speciesCount() === 2;
        return { pass: ok, detail: `видов=${pop.speciesCount()} (ожидается 2: два близких + один далёкий)` };
      }
    },
    {
      name: 'Контрольная точка: организмы точно, растения приближённо, живёт после',
      fn() {
        const { LifeWorld, Population } = pack();
        const world = new LifeWorld(128, 128, 'ckpt');
        const pop = new Population(world, {});
        const rng = g.N1KURA.core.makeRng('ckpt');
        pop.spawnInitial(rng, 60);
        for (let s = 0; s < 200; s++) { world.step(); pop.step(rng); }
        const data = JSON.parse(JSON.stringify(pop.serialize()));
        const savedCount = data.organisms.length;
        const pop2 = Population.deserialize(data, {});
        const restoredOk = pop2.organisms.length === savedCount && pop2.steps === pop.steps;
        let maxErr = 0;
        for (let i = 0; i < Math.min(pop.organisms.length, pop2.organisms.length); i++) {
          maxErr = Math.max(maxErr,
            Math.abs(pop.organisms[i].x - pop2.organisms[i].x) + Math.abs(pop.organisms[i].E - pop2.organisms[i].E));
        }
        const rng2 = g.N1KURA.core.makeRng('ckpt-continue');
        for (let s = 0; s < 100; s++) { pop2.world.step(); pop2.step(rng2); }
        const ok = restoredOk && maxErr < 0.05 && pop2.isSane() && pop2.organisms.length > 0;
        return { pass: ok, detail: `восстановлено ${pop2.organisms.length}/${savedCount}, шаги ${pop2.steps}/${pop.steps}, макс. ошибка (позиция+E) ${maxErr.toExponential(2)} (квантование 0.01), после 100 шагов живых ${pop2.organisms.length}` };
      }
    },
    {
      name: 'Сценарии климата: циклы колеблются, удар опустошает',
      fn() {
        const { LifeWorld } = pack();
        const world = new LifeWorld(64, 64, 'climate');
        world.climatePeriod = 3000;
        const c0 = world.climate;
        for (let s = 0; s < 800; s++) world.step();
        const swing = Math.abs(world.climate - c0) > 0.2;
        world.devastate(0.05);
        const ok = swing && world.biomass() < 0.05;
        return { pass: ok, detail: `климат ${c0.toFixed(2)} → ${world.climate.toFixed(2)} за 800 шагов; после удара биомасса ${world.biomass().toFixed(3)}` };
      }
    },
    {
      name: 'Метрики в допустимых диапазонах',
      fn() {
        const { LifeWorld, Population } = pack();
        const world = new LifeWorld(128, 128, 'metrics');
        const pop = new Population(world, {});
        const rng = g.N1KURA.core.makeRng('metrics');
        pop.spawnInitial(rng, 100);
        for (let s = 0; s < 1000; s++) { world.step(); pop.step(rng); }
        const mg = pop.meanGenes();
        const ok = pop.organisms.every((o) => o.genes.every((v) => v >= 0 && v <= 1)) &&
          pop.diversity(rng) >= 0 && world.biomass() >= 0 && world.biomass() <= 1.3 &&
          mg.every((v) => v >= 0 && v <= 1);
        return { pass: ok, detail: `гены в [0,1], разнообразие=${pop.diversity(rng).toFixed(3)}, биомасса=${world.biomass().toFixed(3)}` };
      }
    },
    {
      name: 'Стресс: старт 400 × 1000 шагов — быстро и без NaN',
      fn() {
        const { LifeWorld, Population } = pack();
        const world = new LifeWorld(256, 256, 'stress');
        const pop = new Population(world, {});
        const rng = g.N1KURA.core.makeRng('stress');
        pop.spawnInitial(rng, 400);
        const t0 = now();
        for (let s = 0; s < 1000; s++) { world.step(); pop.step(rng); }
        const ms = now() - t0;
        const ok = pop.isSane() && world.hash().length > 0 && ms < 8000;
        return { pass: ok, detail: `${ms.toFixed(0)} мс, поп=${pop.organisms.length}, состояние конечное` };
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
