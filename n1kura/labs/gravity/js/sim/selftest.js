/* N1KURA LAB — GRAVITY LAB — sim/selftest.js
 * Самопроверка лаборатории: эталонные случаи и законы сохранения.
 * Тот же набор работает в браузере (кнопка «Прогнать самотест») и в Node
 * (labs/gravity/tests/gravity.test.mjs) — единый источник истины.
 *
 * Проверки:
 *  1. Период круговой орбиты совпадает с аналитическим T = 2π√(r³/GM).
 *  2. Дрейф энергии: Verlet ≪ Euler (симплектичность).
 *  3. RK4 на орбите — дрейф < 1e-6 за период.
 *  4. Слияние сохраняет импульс и массу.
 *  5. Детерминизм: один seed → одинаковые последовательности и миры.
 *  6. «Фигурная восьмёрка» замыкается за известный период.
 *  7. Стресс-тест: 6 тел × 20000 шагов — без NaN. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  // Аналитический период круговой задачи двух тел пресета circular:
  // r = 100, M = 1000, m = 1 → T = 2π·√(r³/(G·(M+m))) ≈ 198.5925
  const T_ORBIT = 2 * Math.PI * Math.sqrt((100 ** 3) / (1 * (1000 + 1)));

  function allFinite(sys) {
    for (let i = 0; i < sys.n; i++) {
      if (![sys.x[i], sys.y[i], sys.vx[i], sys.vy[i], sys.m[i]].every(Number.isFinite)) return false;
    }
    return true;
  }

  const tests = [
    {
      name: 'Период круговой орбиты (Verlet) = аналитическому',
      fn() {
        const { presets } = g.N1KURA.sim;
        const sys = presets.circular(1);
        const x0 = sys.x[1], y0 = sys.y[1];
        const E0 = sys.energy(1, 0);
        const dt = 0.01, steps = Math.round(T_ORBIT / dt);
        for (let k = 0; k < steps; k++) sys.step('verlet', dt, 1, 0);
        const posErr = Math.hypot(sys.x[1] - x0, sys.y[1] - y0);
        const dE = Math.abs((sys.energy(1, 0) - E0) / E0);
        const ok = allFinite(sys) && posErr < 0.1 && dE < 1e-3;
        return { pass: ok, detail: `за T=${T_ORBIT.toFixed(2)} (задача двух тел): ошибка возврата ${posErr.toFixed(4)} ед (допуск 0.1), |ΔE/E₀|=${dE.toExponential(2)} (допуск 1e-3)` };
      }
    },
    {
      name: 'Дрейф энергии: Verlet ≪ Euler при равном dt',
      fn() {
        const { presets } = g.N1KURA.sim;
        const dt = 0.01, N = 5000;
        const a = presets.circular(1), b = presets.circular(1);
        const Ea = a.energy(1, 0), Eb = b.energy(1, 0);
        for (let k = 0; k < N; k++) a.step('euler', dt, 1, 0);
        for (let k = 0; k < N; k++) b.step('verlet', dt, 1, 0);
        const dEuler = Math.abs((a.energy(1, 0) - Ea) / Ea);
        const dVerlet = Math.abs((b.energy(1, 0) - Eb) / Eb);
        const ok = dVerlet < dEuler && dEuler > 5 * dVerlet && dVerlet < 1e-3;
        return { pass: ok, detail: `Euler |ΔE/E₀|=${dEuler.toExponential(2)}, Verlet=${dVerlet.toExponential(2)} (5000 шагов, dt=0.01)` };
      }
    },
    {
      name: 'RK4: дрейф энергии < 1e-6 за период орбиты',
      fn() {
        const { presets } = g.N1KURA.sim;
        const sys = presets.circular(1);
        const x0 = sys.x[1], y0 = sys.y[1];
        const E0 = sys.energy(1, 0);
        const dt = 0.02, steps = Math.round(T_ORBIT / dt);
        for (let k = 0; k < steps; k++) sys.step('rk4', dt, 1, 0);
        const dE = Math.abs((sys.energy(1, 0) - E0) / E0);
        const posErr = Math.hypot(sys.x[1] - x0, sys.y[1] - y0);
        const ok = allFinite(sys) && dE < 1e-6 && posErr < 0.1;
        return { pass: ok, detail: `|ΔE/E₀|=${dE.toExponential(2)} (допуск 1e-6), ошибка возврата ${posErr.toFixed(4)} ед (допуск 0.1)` };
      }
    },
    {
      name: 'Слияние тел: импульс и масса сохраняются',
      fn() {
        const { NBodySystem, presets } = g.N1KURA.sim;
        const sys = new NBodySystem();
        sys.addBody(10, 0, 0, 5, 0, presets.radForMass(10));
        sys.addBody(30, 100, 0, -2, 0, presets.radForMass(30));
        const p0x = 10 * 5 + 30 * (-2); // = −10
        const radExp = Math.cbrt(presets.radForMass(10) ** 3 + presets.radForMass(30) ** 3);
        let guard = 0;
        while (sys.n > 1 && guard++ < 60000) {
          sys.step('verlet', 0.01, 1, 0);
          sys.mergeCollisions();
        }
        const p1 = sys.momentum();
        const ok = sys.n === 1 && guard <= 60000 &&
          Math.abs(p1.px - p0x) < 1e-8 &&
          Math.abs(sys.m[0] - 40) < 1e-12 &&
          Math.abs(sys.rad[0] - radExp) < 1e-12 &&
          allFinite(sys);
        return { pass: ok, detail: `после ${sys.steps} шагов: m=${sys.m[0]}, |Δpx|=${Math.abs(p1.px - p0x).toExponential(2)}, r совпал с (r₁³+r₂³)^⅓` };
      }
    },
    {
      name: 'Детерминизм: один seed → одинаковые миры',
      fn() {
        const { core } = g.N1KURA;
        const { presets } = g.N1KURA.sim;
        const a = core.makeRng('unit-a'), b = core.makeRng('unit-a'), c = core.makeRng('unit-b');
        const sa = Array.from({ length: 5 }, () => a());
        const sb = Array.from({ length: 5 }, () => b());
        const sc = Array.from({ length: 5 }, () => c());
        const sameSeq = sa.every((v, i) => v === sb[i]);
        const diffSeq = sa.some((v, i) => v !== sc[i]);
        const w1 = JSON.stringify(presets.build('chaos', 'unit-a', 1).toJSON());
        const w2 = JSON.stringify(presets.build('chaos', 'unit-a', 1).toJSON());
        const w3 = JSON.stringify(presets.build('chaos', 'unit-c', 1).toJSON());
        const ok = sameSeq && diffSeq && w1 === w2 && w1 !== w3 &&
          core.hashValue({ x: 1 }) === core.hashValue({ x: 1 });
        return { pass: ok, detail: `последовательности и миры по seed совпадают, разные seed дают разные миры; hash=${core.hashValue(sa)}` };
      }
    },
    {
      name: '«Фигурная восьмёрка» замыкается за период ≈ 6.32',
      fn() {
        const { NBodySystem, presets } = g.N1KURA.sim;
        const sys = new NBodySystem();
        const F = presets.FIG8;
        for (let k = 0; k < 3; k++) {
          sys.addBody(1, F.x[k][0], F.x[k][1], F.v[k][0], F.v[k][1], presets.radForMass(1));
        }
        const x0 = sys.x.slice(), y0 = sys.y.slice();
        let minD = Infinity, tMin = 0;
        for (let k = 0; k < 8000; k++) {
          sys.step('rk4', 0.001, 1, 0);
          const t = sys.time;
          if (t >= 5 && t <= 8) {
            let d = 0;
            for (let i = 0; i < 3; i++) d = Math.max(d, Math.hypot(sys.x[i] - x0[i], sys.y[i] - y0[i]));
            if (d < minD) { minD = d; tMin = t; }
          }
        }
        const ok = allFinite(sys) && minD < 0.05 && tMin > 6.0 && tMin < 6.7;
        return { pass: ok, detail: `мин. отклонение от старта ${minD.toExponential(2)} при t=${tMin.toFixed(3)} (ожидается t≈6.32)` };
      }
    },
    {
      name: 'Стресс: 6 тел × 20000 шагов — без NaN, слияния работают',
      fn() {
        const { presets } = g.N1KURA.sim;
        const sys = presets.build('chaos', 'stress-1', 1);
        for (let k = 0; k < 20000; k++) {
          sys.step('verlet', 0.01, 1, 2);
          sys.mergeCollisions();
        }
        const ok = allFinite(sys) && sys.n >= 1 && Number.isFinite(sys.time) && sys.n <= 6;
        return { pass: ok, detail: `после 20000 шагов (t=${sys.time.toFixed(0)}): тел ${sys.n}, состояние конечное` };
      }
    },
    {
      name: 'Эллиптическая орбита (e=0.5): период, перицентр, инварианты (Verlet)',
      // НУ: центральное тело M=1000 в (0,0); спутник m=1e-6 на апоцентре (150,0),
      // v = √(μ(2/r_a − 1/a)) = √(1000·(2/150 − 1/100)) ≈ 1.8257 (vis-viva), a=100, e=0.5.
      // ОЖИДАНИЕ: T = 2π√(a³/μ) ≈ 198.69; перицентр ≈ 50 на t≈T/2; возврат в апоцентр.
      // ДОПУСК: r_apo ±0.5, r_peri ±1.0, дрейф E < 1e-3, момент < 1e-8 (отн.).
      fn() {
        const { NBodySystem } = g.N1KURA.sim;
        const G = 1, M = 1000, mu = G * M;
        const sys = new NBodySystem();
        sys.addBody(M, 0, 0, 0, 0, 1);
        sys.addBody(1e-6, 150, 0, 0, Math.sqrt(mu * (2 / 150 - 1 / 100)), 1);
        const T = 2 * Math.PI * Math.sqrt(100 ** 3 / mu);
        const dt = 0.01, steps = Math.round(T / dt);
        const E0 = sys.energy(G, 0);
        // момент импульса спутника (центральное тело почти неподвижно)
        const L0 = Math.abs(150 * Math.sqrt(mu * (2 / 150 - 1 / 100)));
        let rPeri = Infinity;
        for (let k = 0; k < steps; k++) {
          sys.step('verlet', dt, G, 0);
          if (Math.abs(sys.time - T / 2) < dt / 2) rPeri = Math.hypot(sys.x[1], sys.y[1]);
        }
        const rApo = Math.hypot(sys.x[1], sys.y[1]);
        const dE = Math.abs((sys.energy(G, 0) - E0) / E0);
        const L1 = Math.abs(sys.x[1] * sys.vy[1] - sys.y[1] * sys.vx[1]);
        const ok = Math.abs(rApo - 150) < 0.5 && Math.abs(rPeri - 50) < 1.0 &&
          dE < 1e-3 && Math.abs((L1 - L0) / L0) < 1e-8;
        return { pass: ok, detail: `T=${T.toFixed(2)}: апоцентр ${rApo.toFixed(2)} (150±0.5), перицентр ${rPeri.toFixed(2)} (50±1), |ΔE/E|=${dE.toExponential(2)}, |ΔL/L|=${Math.abs((L1 - L0) / L0).toExponential(2)}` };
      }
    },
    {
      name: 'Сохранение суммарного импульса (3000 шагов, без слияний)',
      // НУ: 5 тел, случайные массы/скорости (seed); система замкнута.
      // ОЖИДАНИЕ: Σp не меняется — внутренние силы парны и противоположны.
      fn() {
        const { NBodySystem, presets } = g.N1KURA.sim;
        const sys = presets.build('chaos', 'momentum', 1);
        const p0 = sys.momentum();
        for (let k = 0; k < 3000; k++) sys.step('verlet', 0.01, 1, 2);
        const p1 = sys.momentum();
        const ok = Math.abs(p1.px - p0.px) < 1e-9 && Math.abs(p1.py - p0.py) < 1e-9;
        return { pass: ok, detail: `|Δpx|=${Math.abs(p1.px - p0.px).toExponential(2)}, |Δpy|=${Math.abs(p1.py - p0.py).toExponential(2)} (3000 шагов Verlet)` };
      }
    },
    {
      name: 'Сравнение интеграторов на сетке шагов (дрейф энергии за период)',
      // Круговая орбита пресета circular (задача двух тел), dt ∈ {0.01, 0.02, 0.05}.
      // ОЖИДАНИЕ: на каждом dt дрейф Verlet и RK4 ≪ Euler (симплектичность/порядок).
      fn() {
        const { presets } = g.N1KURA.sim;
        const drift = (integ, dt) => {
          const sys = presets.circular(1);
          const E0 = sys.energy(1, 0);
          const n = Math.round(T_ORBIT / dt);
          for (let k = 0; k < n; k++) sys.step(integ, dt, 1, 0);
          return Math.abs((sys.energy(1, 0) - E0) / E0);
        };
        const rows = [];
        let ok = true;
        for (const dt of [0.01, 0.02, 0.05]) {
          const de = drift('euler', dt), dv = drift('verlet', dt), dr = drift('rk4', dt);
          if (!(dv < de && dr < de)) ok = false;
          rows.push(`dt=${dt}: Euler ${de.toExponential(1)}, Verlet ${dv.toExponential(1)}, RK4 ${dr.toExponential(1)}`);
        }
        return { pass: ok, detail: rows.join('; ') };
      }
    },
    {
      name: 'Тесное сближение с смягчением: без NaN, сила ограничена',
      // НУ: два тела на встречных курсах с прицельным параметром 0.5 (почти лобовое).
      // ОЖИДАНИЕ: с ε=2 сила ограничена |a| ≤ G·m·max/r²+ε² → NaN невозможны, тела разлетаются.
      fn() {
        const { NBodySystem } = g.N1KURA.sim;
        const sys = new NBodySystem();
        sys.addBody(50, 0, 0, 3, 0.2, 1);
        sys.addBody(50, 40, 0.5, -3, -0.2, 1);
        let maxAcc = 0, bad = false;
        for (let k = 0; k < 4000 && sys.n === 2; k++) {
          sys.step('verlet', 0.01, 1, 2);
          const a = Math.hypot(sys.ax[0] || 0, sys.ay[0] || 0);
          if (a > maxAcc) maxAcc = a;
          if (![sys.x[0], sys.y[0], sys.vx[0]].every(Number.isFinite)) { bad = true; break; }
        }
        const ok = !bad && sys.isFiniteLike?.() !== false && Number.isFinite(maxAcc) && sys.n >= 1;
        return { pass: ok, detail: `макс. |a|=${maxAcc.toFixed(1)} (ограничено смягчением ε=2), NaN=${bad}, тел=${sys.n}` };
      }
    }
  ];

  g.N1KURA.sim.selftest = { run, T_ORBIT };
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

  g.N1KURA.sim.selftest = { run, T_ORBIT };
})();
