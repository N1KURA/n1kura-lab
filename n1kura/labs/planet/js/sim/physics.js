/* N1KURA LAB — PLANET FORGE — sim/physics.js
 * Чистые физические функции планетной модели. Все допущения явные.
 *
 * Единицы входа: масса [M⊕], радиус [R⊕], светимость звезды [L☉],
 * дистанция [а.е.], давление [бар], доли атмосферы [0..1].
 *
 * Формулы и константы (SI):
 *   g    = G·M / R²
 *   T_eq = [ L·(1−A) / (16π·σ·d²) ]^(1/4)          (равновесная, быстрый ротатор)
 *   T_s  = T_eq · (1 + τ)^(1/4)                     (слэб-модель парника, допущение:
 *        серая атмосфера без спектра; τ = P·Σ(w_i·x_i), калибровка по Земле)
 *   T_year (Кеплер, 3-й закон): T = 2π·√(d³/(G·M★)) → в сутках Земли
 *   T_local(φ) = T_s − 40·sin²φ                     (эмпирическое широтное приближение
 *        среднегодовых температур: экватор ≈ T_s, полюса ≈ T_s − 40 К; реальная Земля:
 *        экватор ~+26 °C, полюса ~−25 °C — согласуется)
 *   Жидкая вода: 273 K ≤ T_s ≤ 373 K и P ≥ 0.006 бар (тройная точка)
 * Ограничения модели (документированы в UI): без циркуляции атмосферы, облаков,
 * парниковых спектров, океанических течений; слэб-модель завышает парник при P≫1.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const SI = {
    G: 6.674e-11,            // м³/(кг·с²)
    M_EARTH: 5.9722e24,      // кг
    R_EARTH: 6.371e6,        // м
    SIGMA: 5.670374419e-8,   // Вт/(м²·К⁴) — постоянная Стефана–Больцмана
    L_SUN: 3.828e26,         // Вт
    AU: 1.496e11,            // м
    DAY_S: 86400             // с
  };

  /** Вес парникового эффекта по газам (калибровка: Земля при P=1 бар → T_s ≈ 288 К). */
  const GH_WEIGHTS = { n2: 0.65, o2: 0.45, co2: 6, h2o: 5, ch4: 15 };

  /** Гравитация на поверхности, м/с². */
  function surfaceGravity(mEarth, rEarth) {
    const M = mEarth * SI.M_EARTH;
    const R = rEarth * SI.R_EARTH;
    return SI.G * M / (R * R);
  }

  /** Равновесная температура (быстрый ротатор), К. */
  function equilibriumT(lumSun, distAU, albedo) {
    const L = lumSun * SI.L_SUN;
    const d = distAU * SI.AU;
    const A = Math.max(0, Math.min(0.95, albedo));
    return Math.pow(L * (1 - A) / (16 * Math.PI * SI.SIGMA * d * d), 0.25);
  }

  /** Оптическая толщина (прокси слэб-модели) по давлению и составу. */
  function opticalDepth(pressureBar, atm) {
    if (!(pressureBar > 0)) return 0;
    let tau = 0;
    for (const gas in GH_WEIGHTS) {
      tau += (atm[gas] || 0) * GH_WEIGHTS[gas];
    }
    return pressureBar * tau;
  }

  /** Температура поверхности, К (слэб-модель). */
  function surfaceT(lumSun, distAU, albedo, pressureBar, atm) {
    const teq = equilibriumT(lumSun, distAU, albedo);
    const tau = opticalDepth(pressureBar, atm);
    return teq * Math.pow(1 + tau, 0.25);
  }

  /** Год в сутках Земли (3-й закон Кеплера). */
  function yearDays(distAU, starMassSun) {
    // (T/T⊕)² = (d/d⊕)³ / (M★/M☉) для звёзд одной главной последовательности
    return 365.25 * Math.sqrt(Math.pow(distAU, 3) / Math.max(1e-6, starMassSun));
  }

  /** Продолжительность суток, часов (период вращения задаётся напрямую). */
  function dayHours(rotationHours) {
    return Math.max(1, rotationHours);
  }

  /** Локальная среднегодовая температура по широте (градусы), К.
   *  Эмпирика: T(φ) = T_s − 40·sin²φ — согласуется со среднегодовыми Земли. */
  function localT(Ts, latDeg) {
    const s = Math.sin(latDeg * Math.PI / 180);
    return Ts - 40 * s * s;
  }

  /** Климатические зоны для рендера: доля льда/океана/суши по широтам и воде. */
  function zoneFractions(waterFrac, Ts, opts) {
    // Грубая оценка по широтным поясам (10 полос по 18°):
    // ледяная полоса, если T_local < ледяного порога; океан в полосе = waterFrac·не-лёд.
    const iceThreshold = (opts && opts.iceThreshold) || 250;
    let ice = 0, ocean = 0, land = 0;
    for (let k = 0; k < 10; k++) {
      const lat = -90 + 18 * (k + 0.5);
      const t = localT(Ts, Math.abs(lat));
      if (t < iceThreshold) { ice += 0.1; continue; }
      ocean += 0.1 * waterFrac;
      land += 0.1 * (1 - waterFrac);
    }
    const sum = ice + ocean + land;
    return { ice: ice / sum, ocean: ocean / sum, land: land / sum };
  }

  /** Отчёт о пригодности: список критериев с фактическими значениями. */
  function habitabilityReport(p, computed) {
    const items = [];
    items.push({
      name: 'Жидкая вода на поверхности',
      pass: computed.Ts >= 273 && computed.Ts <= 373 && (p.water || 0) > 0.01 && p.pressure >= 0.006,
      value: `T_s = ${computed.Ts.toFixed(1)} K, P = ${p.pressure.toFixed(3)} бар, вода = ${(p.water * 100).toFixed(0)}%`
    });
    items.push({
      name: 'Гравитация удерживает атмосферу (g ≥ 1.5 м/с²)',
      pass: computed.g >= 1.5,
      value: `g = ${computed.g.toFixed(2)} м/с²`
    });
    items.push({
      name: 'Температура в пределах жизни (T_s > 240 K)',
      pass: computed.Ts > 240,
      value: `T_s = ${computed.Ts.toFixed(1)} K`
    });
    items.push({
      name: 'Полярные шапки (T полюсов < 273 K)',
      pass: computed.Tpole < 273 && computed.Tpole > 60,
      value: `T полюса = ${computed.Tpole.toFixed(1)} K`
    });
    items.push({
      name: 'Разумная длительность года и суток',
      pass: computed.year > 10 && computed.year < 5000 && computed.day >= 6,
      value: `год = ${computed.year.toFixed(0)} сут, сутки = ${computed.day.toFixed(1)} ч`
    });
    const allPass = items.every((i) => i.pass);
    return { items, allPass, verdict: allPass ? 'Условия пригодности выполнены' : 'Условия пригодности не выполнены полностью' };
  }

  /** Полный расчёт характеристик по параметрам. */
  function compute(p) {
    const g = surfaceGravity(p.mass, p.radius);
    const Teq = equilibriumT(p.lum, p.dist, p.albedo + (p.dust || 0));
    const Ts = surfaceT(p.lum, p.dist, p.albedo + (p.dust || 0), p.pressure, p.atm || {});
    const year = yearDays(p.dist, p.starMass);
    const day = dayHours(p.rotation);
    const Tpole = localT(Ts, 90);
    const Tequator = localT(Ts, 0);
    const zones = zoneFractions(p.water, Ts);
    return { g, Teq, Ts, year, day, Tpole, Tequator, zones, dust: p.dust || 0 };
  }

  g.N1KURA.sim.physics = {
    SI, GH_WEIGHTS, surfaceGravity, equilibriumT, opticalDepth, surfaceT,
    yearDays, dayHours, localT, zoneFractions, habitabilityReport, compute
  };
})();
