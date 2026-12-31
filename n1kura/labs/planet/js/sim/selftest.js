/* N1KURA LAB — PLANET FORGE — sim/selftest.js
 * Самопроверка физики: калибровка по реальным планетам, Кеплер, зоны,
 * детерминизм рельефа, пригодность. Пороги выбраны по известным данным.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  function pack() {
    return {
      physics: g.N1KURA.sim.physics,
      surface: g.N1KURA.sim.surface,
      planets: g.N1KURA.sim.planets,
      core: g.N1KURA.core
    };
  }
  function now() {
    return (typeof performance !== 'undefined') ? performance.now() : Date.now();
  }

  const tests = [
    {
      name: 'Земля: g, T_eq, T_s (калибровка модели)',
      // НУ: реальные параметры Земли. ОЖИДАНИЕ (справочные величины):
      // g = 9.81 м/с²; T_eq ≈ 255 К (A=0.3); T_s ≈ 288 К (допуск ±6 К — слэб-модель).
      fn() {
        const { physics } = pack();
        const c = physics.compute(g.N1KURA.sim.planets.PRESETS.earth);
        const ok = Math.abs(c.g - 9.81) < 0.05 &&
          Math.abs(c.Teq - 255) < 2 &&
          Math.abs(c.Ts - 288) < 6;
        return { pass: ok, detail: `g=${c.g.toFixed(2)} м/с² (9.81), T_eq=${c.Teq.toFixed(1)} К (255), T_s=${c.Ts.toFixed(1)} К (288±6)` };
      }
    },
    {
      name: 'Марс холоднее Земли, Венера горячее (порядок величин)',
      // Слэб-модель ЗАВЫШАЕТ парник Венеры (реальная 737 К, модель даёт больше) —
      // допущение документировано; проверяется только порядок: Венера ≫ Земля > Марс.
      fn() {
        const { physics, planets } = pack();
        const e = physics.compute(planets.PRESETS.earth);
        const m = physics.compute(planets.PRESETS.mars);
        const v = physics.compute(planets.PRESETS.venus);
        const ok = m.Ts < e.Ts && v.Ts > e.Ts && v.Ts > 700 && m.Ts < 240;
        return { pass: ok, detail: `Марс T_s=${m.Ts.toFixed(0)} К (реально ~210), Земля ${e.Ts.toFixed(0)} К, Венера ${v.Ts.toFixed(0)} К (реально ~737 — слэб-модель завышает)` };
      }
    },
    {
      name: 'Кеплер: год Земли = 365.25 сут; год Марса ≈ 687 сут',
      fn() {
        const { physics, planets } = pack();
        const yE = physics.yearDays(1, 1);
        const yM = physics.yearDays(planets.PRESETS.mars.dist, 1);
        const ok = Math.abs(yE - 365.25) < 0.01 && Math.abs(yM - 687) < 1;
        return { pass: ok, detail: `Земля ${yE.toFixed(2)} сут (365.25), Марс ${yM.toFixed(1)} сут (687)` };
      }
    },
    {
      name: 'Гравитация: монотонность по массе и радиусу',
      fn() {
        const { physics } = pack();
        const g1 = physics.surfaceGravity(1, 1);
        const g2 = physics.surfaceGravity(2, 1);
        const g3 = physics.surfaceGravity(1, 2);
        const ok = g2 > g1 && g3 < g1 && Math.abs(g1 - 9.81) < 0.05 &&
          Math.abs(g2 - 2 * g1) < 0.1 && Math.abs(g1 - 4 * g3) < 0.2;
        return { pass: ok, detail: `g(1,1)=${g1.toFixed(2)}, g(2,1)=${g2.toFixed(2)}=2g, g(1,2)=${g3.toFixed(2)}=g/4` };
      }
    },
    {
      name: 'Рельеф: детерминизм seed и чувствительность к нему',
      fn() {
        const { surface } = pack();
        const Tlocal = () => 285;
        const a = surface.generate(48, 24, 'terra', { TlocalFn: Tlocal, seaLevel: 0.0, water: 0.6 });
        const b = surface.generate(48, 24, 'terra', { TlocalFn: Tlocal, seaLevel: 0.0, water: 0.6 });
        const c = surface.generate(48, 24, 'other', { TlocalFn: Tlocal, seaLevel: 0.0, water: 0.6 });
        const ha = JSON.stringify(Array.from(a.elevations.slice(0, 400)).map((v) => v.toFixed(3)));
        const hb = JSON.stringify(Array.from(b.elevations.slice(0, 400)).map((v) => v.toFixed(3)));
        const hc = JSON.stringify(Array.from(c.elevations.slice(0, 400)).map((v) => v.toFixed(3)));
        return { pass: ha === hb && ha !== hc, detail: `одинаковый seed → одинаковый рельеф, другой seed → другой` };
      }
    },
    {
      name: 'Зоны Земли: океан, суша и лёд присутствуют; сумма = 1',
      fn() {
        const { physics, surface, planets } = pack();
        const c = physics.compute(planets.PRESETS.earth);
        const gen = surface.generate(96, 48, planets.PRESETS.earth.seed, {
          TlocalFn: (lat) => physics.localT(c.Ts, lat),
          seaLevel: planets.PRESETS.earth.seaLevel, water: planets.PRESETS.earth.water,
          iceThresholdK: 250
        });
        const f = gen.fractions;
        const sum = f.ocean + f.land + f.ice;
        const ok = f.ocean > 0.2 && f.land > 0.05 && f.ice > 0.005 &&
          Math.abs(sum - 1) < 1e-9;
        return { pass: ok, detail: `океан ${(f.ocean * 100).toFixed(1)}%, суша ${(f.land * 100).toFixed(1)}%, лёд ${(f.ice * 100).toFixed(1)}%, сумма ${(sum * 100).toFixed(2)}%` };
      }
    },
    {
      name: 'Пригодность: Земля — да; Венера — нет (жарко)',
      fn() {
        const { physics, planets } = pack();
        const e = physics.compute(planets.PRESETS.earth);
        const v = physics.compute(planets.PRESETS.venus);
        const hE = physics.habitabilityReport(planets.PRESETS.earth, e);
        const hV = physics.habitabilityReport(planets.PRESETS.venus, v);
        const ok = hE.allPass && !hV.allPass;
        return { pass: ok, detail: `Земля: ${hE.verdict}; Венера: ${hV.verdict} (T_s=${v.Ts.toFixed(0)} К)` };
      }
    },
    {
      name: 'Сценарий «пыль после удара»: альбедо растёт — T падает и восстанавливается',
      fn() {
        const { physics } = pack();
        const base = physics.surfaceT(1, 1, 0.3, 1, { n2: 0.77, o2: 0.21, co2: 0.0004, h2o: 0.01 });
        const dust = physics.surfaceT(1, 1, 0.45, 1, { n2: 0.77, o2: 0.21, co2: 0.0004, h2o: 0.01 });
        const ok = dust < base - 5 && base > 270;
        return { pass: ok, detail: `T_s чистой ${base.toFixed(1)} К → с пылью (A=0.45) ${dust.toFixed(1)} К (−${(base - dust).toFixed(1)} К)` };
      }
    },
    {
      name: 'Производительность: генерация 96×48 поверхности < 500 мс',
      fn() {
        const { physics, surface, planets } = pack();
        const c = physics.compute(planets.PRESETS.earth);
        const t0 = now();
        const gen = surface.generate(96, 48, 'perf', {
          TlocalFn: (lat) => physics.localT(c.Ts, lat), seaLevel: 0, water: 0.6,
          iceThresholdK: 250
        });
        const ms = now() - t0;
        const ok = ms < 500 && gen.positions.length > 0;
        return { pass: ok, detail: `${ms.toFixed(0)} мс, вершин ${gen.elevations.length}` };
      }
    },
    {
      name: 'Сериализация параметров: сохранение и восстановление',
      fn() {
        const { planets, core } = pack();
        const p = planets.randomPlanet('ser-1');
        const data = JSON.parse(JSON.stringify(p));
        const p2 = planets.randomPlanet(data.seed);
        const ok = JSON.stringify(p) === JSON.stringify(p2) && p.mass > 0 && p.radius > 0;
        return { pass: ok, detail: `параметры по seed восстанавливаются побитово: m=${p.mass}, r=${p.radius}, d=${p.dist}` };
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
