/* N1KURA LAB — OBSERVATORY — series.js
 * Серии экспериментов по N seed'ам (неблокирующий раннер: порции шагов
 * через setTimeout, UI не зависает). Протоколы:
 *   swarm-bridge   — двойной мост: shortShare/collected на каждый seed
 *   alife-stable   — стабильный климат: финальная популяция/ген скорости/аудит
 * Каждый протокол — детерминирован по seed: повтор запуска даёт тот же результат.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.series = g.N1KURA.series || {};

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN; }
  function sigma(xs) {
    if (xs.length < 2) return 0;
    const m = mean(xs);
    return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
  }

  const PROTOCOLS = {
    'swarm-bridge': {
      label: 'Swarm · Двойной мост',
      defaultSteps: 6000,
      /** Возвращает {seed, steps, shortShare, collected, foodLeft} */
      build(seed, steps) {
        const arenas = g.N1KURA.sim.arenas;
        const a = arenas.build('bridge', seed, {});
        let collectedStart = 0;
        return {
          totalSteps: steps,
          tick(portions) { // порции внутри одного вызова шага-пачки
            for (let k = 0; k < portions; k++) a.colony.step(a.rng);
          },
          collect() {
            const share = a.colony.shortShare();
            return { seed, steps, shortShare: Number.isFinite(share) ? share : null,
                     collected: a.colony.collected, foodLeft: a.world.foodTotal };
          }
        };
      }
    },
    'alife-stable': {
      label: 'ALife · Стабильный климат',
      defaultSteps: 3000,
      build(seed, steps) {
        const { LifeWorld, Population } = g.N1KURA.sim;
        const world = new LifeWorld(256, 256, seed);
        const pop = new Population(world, {});
        const rng = g.N1KURA.core.makeRng(seed + '::series');
        pop.spawnInitial(rng, 120);
        return {
          totalSteps: steps,
          tick(portions) {
            for (let k = 0; k < portions; k++) { world.step(); pop.step(rng); }
          },
          collect() {
            return { seed, steps, population: pop.organisms.length,
                     species: pop.speciesCount(), meanSpeed: pop.meanGenes()[0],
                     meanAggression: pop.meanGenes()[3],
                     audit: pop.auditResidual(), biomass: world.biomass() };
          }
        };
      }
    },
    'mind-signals': {
      label: 'Mind · Сигналы вкл/выкл (пары)',
      defaultSteps: 3000,
      paired: true, // каждый seed: два прогона — с сигналами и без
      build(seed, steps, variant) {
        const { MindWorld, MindSwarm } = g.N1KURA.sim;
        const world = new MindWorld(256, 256, seed + 'x', 2,
          { capBase: 60, capVar: 20, regen: 0.08 });
        const swarm = new MindSwarm(world, { agents: 80, signals: variant === 'on',
          memSteps: 120, epsilon: 0.1, vision: 22, hear: 80, gamma: 0.95,
          reactivity: 0.6, seedStr: seed + 'x' + variant });
        swarm.connect();
        const rng = g.N1KURA.core.makeRng(seed + '-run-' + variant);
        return {
          totalSteps: steps,
          tick(portions) { for (let k = 0; k < portions; k++) swarm.step(rng); },
          collect() {
            return { seed, variant, steps, collected: world.collected,
                     connectivity: swarm.connectivity() };
          }
        };
      },
      /** Сводка парной серии: средний выигрыш сигналов. */
      summarize(results) {
        const bySeed = {};
        for (const r of results) {
          bySeed[r.seed] = bySeed[r.seed] || {};
          bySeed[r.seed][r.variant] = r.collected;
        }
        const gains = [];
        for (const s in bySeed) {
          if (bySeed[s].on !== undefined && bySeed[s].off !== undefined) {
            gains.push(bySeed[s].on / Math.max(1, bySeed[s].off));
          }
        }
        return { gainMean: mean(gains), gainSigma: sigma(gains), seeds: gains.length };
      }
    }
  };

  /**
   * Асинхронная серия. spec: {protocol, runs, steps, onProgress(done, total)}.
   * Возвращает отчёт: {protocol, runs, steps, results, mean/sigma по ключевым полям}.
   */
  async function runSeries(spec) {
    const proto = PROTOCOLS[spec.protocol];
    if (!proto) throw new Error('Неизвестный протокол: ' + spec.protocol);
    const n = Math.max(1, Math.min(100, Math.round(spec.runs)));
    const steps = Math.max(500, Math.round(spec.steps || proto.defaultSteps));
    const results = [];
    const PORTION = 400; // шагов за тик
    const variants = proto.paired ? ['on', 'off'] : [null];
    const total = n * variants.length;
    let done = 0;
    for (let k = 0; k < n; k++) {
      const seed = 'series-' + k;
      for (const variant of variants) {
        const job = proto.build(seed, steps, variant);
        let doneSteps = 0;
        while (doneSteps < steps) {
          const portion = Math.min(PORTION, steps - doneSteps);
          job.tick(portion);
          doneSteps += portion;
          if (spec.onProgress) spec.onProgress(done + doneSteps / steps / variants.length, total);
          await sleep(0); // отдаём кадр UI
        }
        results.push(job.collect());
        done++;
        if (spec.onProgress) spec.onProgress(done, total);
      }
    }
    // сводка по ключевым числовым полям первого результата
    const keys = Object.keys(results[0]).filter((k) => typeof results[0][k] === 'number');
    const summary = {};
    for (const key of keys) {
      const xs = results.map((r) => r[key]).filter((v) => Number.isFinite(v));
      summary[key] = { mean: mean(xs), sigma: sigma(xs), n: xs.length };
    }
    const extra = proto.summarize ? proto.summarize(results) : {};
    return { protocol: spec.protocol, label: proto.label, runs: n, steps, results, summary, extra,
             savedAt: new Date().toISOString() };
  }

  g.N1KURA.series = { PROTOCOLS, runSeries, mean, sigma };
})();
