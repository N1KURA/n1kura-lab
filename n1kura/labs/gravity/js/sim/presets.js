/* N1KURA LAB — GRAVITY LAB — sim/presets.js
 * Готовые сценарии. Все случайные сценарии берут случайность только из
 * seeded-генератора ядра (core/rng.js) → детерминизм по seed.
 *
 * Масштабирование «фигурной восьмёрки» (точное, для однородного масштаба
 * ньютоновской задачи): x = s·X, период T = T₀·s^{3/2}/√(G·m),
 * скорости v = v₀·√(G·m/s), где X, v₀, T₀ — исходное решение при G=m=1. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const S = () => g.N1KURA.sim.NBodySystem; // ленивый доступ к классу системы

  /** Радиус тела из массы (объёмная плотность): r = 1.3·m^{1/3}, ед. */
  function radForMass(m) {
    return 1.3 * Math.cbrt(m);
  }

  /* Известное периодическое решение трёх тел «восьмёрка»
   * (Chenciner & Montgomery, 2000; G = 1, массы = 1). */
  const FIG8 = {
    x: [[0.97000436, -0.24308753], [-0.97000436, 0.24308753], [0, 0]],
    v: [[0.4662036850, 0.4323657300], [0.4662036850, 0.4323657300], [-0.9324073700, -0.8647314600]],
    period: 6.3246 // приблизительно, уточняется самотестом
  };

  /** Круговая орбита: точная круговая задача двух тел, суммарный импульс = 0.
   *  Центральное тело M=1000, спутник m=1, разделение r=100.
   *  ω = √(G(M+m)/r³), T = 2π/ω = 2π·√(r³/(G(M+m))) — аналитическая проверка. */
  function circular(G) {
    const s = new (S())();
    const M = 1000, m = 1, r = 100;
    const aM = r * m / (M + m);       // радиус центрального тела вокруг барицентра
    const am = r * M / (M + m);       // радиус спутника
    const omega = Math.sqrt(G * (M + m) / (r ** 3));
    s.addBody(M, -aM, 0, 0, -omega * aM, radForMass(M));
    s.addBody(m, am, 0, 0, omega * am, radForMass(m));
    return s;
  }

  /** Двойная звезда: две равные массы через D, круговой взаимный оборот.
   *  v = √(G·m/(2D)) — радиус каждого D/2. */
  function binary(G) {
    const s = new (S())();
    const m = 500, D = 150;
    const v = Math.sqrt(G * m / (2 * D));
    s.addBody(m, -D / 2, 0, 0, v, radForMass(m));
    s.addBody(m, D / 2, 0, 0, -v, radForMass(m));
    return s;
  }

  /** «Фигурная восьмёрка», масштабированная на экран. */
  function figureEight(G, scale, mass) {
    const s = Math.abs(scale ?? 100) || 100;
    const m = Math.abs(mass ?? 25) || 25;
    const sOut = new (S())();
    const vsc = Math.sqrt(G * m / s);
    for (let k = 0; k < 3; k++) {
      sOut.addBody(m, FIG8.x[k][0] * s, FIG8.x[k][1] * s,
                   FIG8.v[k][0] * vsc, FIG8.v[k][1] * vsc, radForMass(m));
    }
    return sOut;
  }

  /** Хаотическая система из n тел: случайные позиции/скорости без перекрытий. */
  function chaos(rng, n) {
    const s = new (S())();
    n = Math.max(2, Math.min(24, Math.round(n ?? 6)));
    let attempts = 0;
    while (s.n < n && attempts++ < 4000) { // предохранитель бесконечного цикла
      const m = 20 + rng() * 80;
      const x = (rng() * 2 - 1) * 120;
      const y = (rng() * 2 - 1) * 120;
      const vx = (rng() * 2 - 1) * 2.5;
      const vy = (rng() * 2 - 1) * 2.5;
      const rad = radForMass(m);
      let ok = true;
      for (let i = 0; i < s.n; i++) {
        const dx = s.x[i] - x, dy = s.y[i] - y;
        const rr = (s.rad[i] + rad) * 1.25;
        if (dx * dx + dy * dy < rr * rr) { ok = false; break; }
      }
      if (ok) s.addBody(m, x, y, vx, vy, rad);
    }
    return s;
  }

  /** Фабрика сценариев: имя + seed → система (детерминированно). */
  function build(name, seedStr, G) {
    const core = g.N1KURA.core;
    const rng = core.makeRng(String(seedStr ?? 'nikura') + '::' + name);
    switch (name) {
      case 'circular': return circular(G);
      case 'binary': return binary(G);
      case 'figure8': return figureEight(G);
      case 'chaos': return chaos(rng, 6);
      default: throw new Error('Неизвестный пресет: ' + name);
    }
  }

  g.N1KURA.sim.presets = { radForMass, circular, binary, figureEight, chaos, build, FIG8 };
})();
