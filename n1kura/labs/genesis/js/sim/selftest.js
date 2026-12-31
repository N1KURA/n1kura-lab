/* N1KURA LAB — GENESIS ENGINE — sim/selftest.js
 * Самопроверка лаборатории: эталонные паттерны «Жизни», пресеты Грея–Скотта,
 * детерминизм seed, метрики, контрольные точки. Один набор для браузера и Node.
 *
 * Пороги откалиброваны на измерениях (2026-12-31, probe): все пресеты GS
 * дают stdV 0.05–0.12 при 128²×800 шагов; глайдер сдвигается на (1,1) за 4
 * поколения; LWSS (9 клеток) смещается на −2 по X за 4 поколения. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  function lifeBox(sim) {
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity, pop = 0;
    for (let y = 0; y < sim.h; y++) {
      for (let x = 0; x < sim.w; x++) {
        if (sim.cur[y * sim.w + x]) {
          pop++;
          if (x < minx) minx = x; if (x > maxx) maxx = x;
          if (y < miny) miny = y; if (y > maxy) maxy = y;
        }
      }
    }
    return { minx, maxx, miny, maxy, pop };
  }

  const tests = [
    {
      name: 'Глайдер: сдвиг (1,1) за 4 поколения',
      fn() {
        const { LifeSim, patterns } = g.N1KURA.sim;
        const a = new LifeSim(64, 64);
        a.stamp(patterns.glider.cells, 10, 10);
        for (let k = 0; k < 4; k++) a.step();
        const b = new LifeSim(64, 64);
        b.stamp(patterns.glider.cells, 11, 11);
        const ok = a.hash() === b.hash() && a.population === 5;
        return { pass: ok, detail: `pop=${a.population}, конфигурация совпала со сдвинутой на (1,1)` };
      }
    },
    {
      name: 'Мигалка — период 2; блок — натюрморт',
      fn() {
        const { LifeSim, patterns } = g.N1KURA.sim;
        const b = new LifeSim(32, 32);
        b.stamp(patterns.blinker.cells, 10, 10);
        const h0 = b.hash();
        b.step();
        const h1 = b.hash();
        b.step();
        const bl = new LifeSim(32, 32);
        bl.stamp(patterns.block.cells, 10, 10);
        const hb = bl.hash();
        bl.step();
        const ok = h0 !== h1 && h0 === b.hash() && hb === bl.hash();
        return { pass: ok, detail: 'мигалка: h0≠h1, h0=h2; блок не меняется' };
      }
    },
    {
      name: 'Пульсар — период 3, 48 клеток',
      fn() {
        const { LifeSim, patterns } = g.N1KURA.sim;
        const s = new LifeSim(48, 48);
        s.stamp(patterns.pulsar.cells, 12, 12);
        const h0 = s.hash();
        for (let k = 0; k < 3; k++) s.step();
        const ok = s.hash() === h0 && s.population === 48;
        return { pass: ok, detail: `pop=${s.population}, конфигурация вернулась за 3 поколения` };
      }
    },
    {
      name: 'LWSS: 9 клеток, смещение −2 за 4 поколения',
      fn() {
        const { LifeSim, patterns } = g.N1KURA.sim;
        const s = new LifeSim(64, 64);
        s.stamp(patterns.lwss.cells, 24, 24);
        const b0 = lifeBox(s);
        for (let k = 0; k < 4; k++) s.step();
        const b1 = lifeBox(s);
        const ok = b0.pop === 9 && b1.pop === 9 &&
          b1.minx === b0.minx - 2 && b1.miny === b0.miny;
        return { pass: ok, detail: `pop ${b0.pop}→${b1.pop}, x ${b0.minx}→${b1.minx}, y ${b0.miny}→${b1.miny}` };
      }
    },
    {
      name: 'R-пентомино: динамика не затухает (256², 300 поколений)',
      fn() {
        const { LifeSim, patterns } = g.N1KURA.sim;
        const s = new LifeSim(256, 256);
        s.stamp(patterns.rpentomino.cells, 120, 120);
        for (let k = 0; k < 300; k++) s.step();
        const ok = s.population > 40 && s.activity() > 0 && Number.isFinite(s.population);
        return { pass: ok, detail: `pop=${s.population}, активность=${s.activity().toFixed(4)} (хвост эволюции жив)` };
      }
    },
    {
      name: 'Грея–Скотта: все 5 пресетов дают устойчивые паттерны (128², 800 шагов)',
      fn() {
        const { GrayScottSim, core } = pack();
        const gs = GrayScottSim, coreRng = core;
        const report = [];
        let ok = true;
        for (const [name, p] of Object.entries(gs.PRESETS)) {
          const s = new gs(128, 128, p);
          s.seedRandom(coreRng.makeRng('selftest::' + name), 6);
          let finite = true, bounded = true;
          for (let k = 0; k < 800; k++) {
            s.step();
          }
          for (let i = 0; i < s.v.length; i++) {
            if (!Number.isFinite(s.v[i])) { finite = false; break; }
            if (s.v[i] > 1.5 || s.u[i] > 1.5) bounded = false;
          }
          const std = s.stdV(), act = s.activeFraction(0.2);
          const pass = finite && bounded && std > 0.03 && act > 0.01;
          if (!pass) ok = false;
          report.push(`${name}: stdV=${std.toFixed(3)}, act=${act.toFixed(3)}${pass ? '' : ' ✗'}`);
        }
        return { pass: ok, detail: report.join('; ') };
      }
    },
    {
      name: 'Детерминизм: один seed → побитово одинаковые поля',
      fn() {
        const { LifeSim, GrayScottSim, core } = pack();
        const mk = (seed) => {
          const s = new LifeSim(96, 96);
          s.randomize(core.makeRng(seed + '::soup'), 0.28);
          for (let k = 0; k < 100; k++) s.step();
          return s.hash();
        };
        const h1 = mk('det-a'), h2 = mk('det-a'), h3 = mk('det-b');
        const g1 = new GrayScottSim(96, 96, GrayScottSim.PRESETS.coral);
        g1.seedRandom(core.makeRng('det-gs-a'), 6);
        for (let k = 0; k < 200; k++) g1.step();
        const g2 = new GrayScottSim(96, 96, GrayScottSim.PRESETS.coral);
        g2.seedRandom(core.makeRng('det-gs-a'), 6);
        for (let k = 0; k < 200; k++) g2.step();
        const ok = h1 === h2 && h1 !== h3 && g1.hash() === g2.hash();
        return { pass: ok, detail: `life h=${h1}, gs h=${g1.hash()}; разные seed дают разные поля` };
      }
    },
    {
      name: 'Метрики в допустимых диапазонах',
      fn() {
        const { LifeSim, GrayScottSim, core } = pack();
        const s = new LifeSim(96, 96);
        s.randomize(core.makeRng('metrics'), 0.3);
        for (let k = 0; k < 50; k++) s.step();
        const gs = new GrayScottSim(96, 96, GrayScottSim.PRESETS.worms);
        gs.seedRandom(core.makeRng('metrics-gs'), 6);
        for (let k = 0; k < 100; k++) gs.step();
        const d = s.density(), a = s.activity(), gd = gs.activeFraction(0.3), ga = gs.changed;
        const ok = d >= 0 && d <= 1 && a >= 0 && a <= 1 && gd >= 0 && gd <= 1 && ga >= 0 && ga <= 1;
        return { pass: ok, detail: `life: плотность=${d.toFixed(3)}, активность=${a.toFixed(3)}; gs:=${gd.toFixed(3)}/${ga.toFixed(3)}` };
      }
    },
    {
      name: 'Контрольные точки: Life — точно, GS — приближённо (квантование)',
      fn() {
        const { LifeSim, GrayScottSim, core } = pack();
        const s = new LifeSim(64, 64);
        s.randomize(core.makeRng('ckpt'), 0.3);
        for (let k = 0; k < 20; k++) s.step();
        const h0 = s.hash();
        const r = LifeSim.deserialize(JSON.parse(JSON.stringify(s.serialize())));
        const exact = r.hash() === h0;
        const gs = new GrayScottSim(64, 64, GrayScottSim.PRESETS.coral);
        gs.seedRandom(core.makeRng('ckpt-gs'), 4);
        for (let k = 0; k < 100; k++) gs.step();
        const a0 = gs.activeFraction(0.3);
        const g2 = GrayScottSim.deserialize(JSON.parse(JSON.stringify(gs.serialize())));
        const approx = Math.abs(g2.activeFraction(0.3) - a0) < 0.05 &&
          g2.serialize().format === 'n1kura-grayscott-1';
        const ok = exact && approx;
        return { pass: ok, detail: `life: побитово совпал (${exact}); gs: активная фаза ${a0.toFixed(3)}→${g2.activeFraction(0.3).toFixed(3)} (допуск 0.05)` };
      }
    },
    {
      name: 'Стресс: жизнь 256² × 200 шагов и GS 256² × 100 шагов — без NaN',
      fn() {
        const { LifeSim, GrayScottSim, core } = pack();
        const t0 = now();
        const s = new LifeSim(256, 256);
        s.randomize(core.makeRng('stress'), 0.3);
        for (let k = 0; k < 200; k++) s.step();
        const t1 = now();
        const gs = new GrayScottSim(256, 256, GrayScottSim.PRESETS.maze);
        gs.seedRandom(core.makeRng('stress-gs'), 8);
        for (let k = 0; k < 100; k++) gs.step();
        const t2 = now();
        let finite = true;
        for (let i = 0; i < gs.v.length; i++) if (!Number.isFinite(gs.v[i])) { finite = false; break; }
        const ok = finite && s.population >= 0 && Number.isFinite(gs.activeFraction(0.3));
        return { pass: ok, detail: `жизнь 200 ген.: ${(t1 - t0).toFixed(0)} мс; GS 100 шагов: ${(t2 - t1).toFixed(0)} мс; GS конечен: ${finite}` };
      }
    },
    {
      name: 'Gray-Scott: предохранитель не срабатывает на всех пресетах (1500 шагов)',
      // ОЖИДАНИЕ (устойчивость явной схемы, Гершгорин): dt·D·λmax ≤ 1, λmax = 2
      // (сумма |весов| лапласиана); при Du=0.2097, dt=1 запас ≈ 2.4× — предохранитель
      // [0,1.5] не задействуется. ФАКТ проверяется счётчиком clampHits.
      fn() {
        const { GrayScottSim, core } = pack();
        let totalClamps = 0, detailParts = [];
        for (const [name, prm] of Object.entries(GrayScottSim.PRESETS)) {
          const gs = new GrayScottSim(128, 128, prm);
          gs.seedRandom(core.makeRng('stability::' + name), 6);
          for (let k = 0; k < 1500; k++) gs.step();
          totalClamps += gs.clampHits;
          detailParts.push(`${name}:${gs.clampHits}`);
        }
        return { pass: totalClamps === 0, detail: `срабатываний предохранителя: ${detailParts.join(', ')} (суммарно ${totalClamps}, ожидается 0)` };
      }
    },
    {
      name: 'Gray-Scott: вне области устойчивости предохранитель срабатывает, поля конечны',
      // НУ: Du=0.9, dt=1 → dt·D·λmax = 1.8 > 1 — явная схема НЕустойчива (Гершгорин).
      // ОЖИДАНИЕ: clampHits > 0, NaN отсутствуют (предохранитель держит [0,1.5]).
      fn() {
        const { GrayScottSim, core } = pack();
        const gs = new GrayScottSim(128, 128, { Du: 0.9, Dv: 0.105, f: 0.0545, k: 0.062, dt: 1 });
        gs.seedRandom(core.makeRng('unstable'), 4);
        for (let k = 0; k < 300; k++) gs.step();
        let finite = true;
        for (let i = 0; i < gs.v.length; i++) if (!Number.isFinite(gs.v[i])) { finite = false; break; }
        const ok = gs.clampHits > 0 && finite;
        return { pass: ok, detail: `clampHits=${gs.clampHits} за 300 шагов при dt·Du·λmax=1.8>1; NaN=${!finite}` };
      }
    },
    {
      name: 'Life: тор — глайдер без искажений огибает мир (полный цикл)',
      // ОЖИДАНИЕ: глайдер (период 4, сдвиг (+1,+1)) за 128 поколений на 32²
      // огибает тор по обеим осям и возвращается в исходное состояние (hash).
      fn() {
        const { LifeSim, patterns } = pack();
        const s = new LifeSim(32, 32);
        s.stamp(patterns.glider.cells, 10, 10);
        const h0 = s.hash();
        for (let k = 0; k < 128; k++) s.step();
        return { pass: s.hash() === h0, detail: `hash после полного тор-цикла (128 ген) идентичен стартовому — границы не искажают динамику` };
      }
    }
  ];

  function pack() {
    return {
      LifeSim: g.N1KURA.sim.LifeSim,
      GrayScottSim: g.N1KURA.sim.GrayScottSim,
      patterns: g.N1KURA.sim.patterns,
      core: g.N1KURA.core
    };
  }
  function now() {
    return (typeof performance !== 'undefined') ? performance.now() : Date.now();
  }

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
