/* N1KURA LAB — PLANET FORGE — sim/planets.js
 * Пресеты планет с реальными параметрами (усреднённые): Земля, Марс, Венера
 * + генератор случайной планеты по seed (rng ядра).
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const PRESETS = {
    earth: {
      name: 'Земля', seed: 'earth',
      mass: 1, radius: 1, lum: 1, dist: 1, starMass: 1,
      albedo: 0.3, pressure: 1,
      atm: { n2: 0.77, o2: 0.21, co2: 0.0004, h2o: 0.01, ch4: 0 },
      water: 0.7, seaLevel: 0.05, tilt: 23.4, rotation: 24, rings: false, moon: true
    },
    mars: {
      name: 'Марс', seed: 'mars',
      mass: 0.107, radius: 0.532, lum: 1, dist: 1.524, starMass: 1,
      albedo: 0.25, pressure: 0.006,
      atm: { n2: 0.027, o2: 0.001, co2: 0.95, h2o: 0.0002, ch4: 0 },
      water: 0.02, seaLevel: -0.6, tilt: 25.2, rotation: 24.6, rings: false, moon: false
    },
    venus: {
      name: 'Венера', seed: 'venus',
      mass: 0.815, radius: 0.949, lum: 1, dist: 0.723, starMass: 1,
      albedo: 0.7, pressure: 92,
      atm: { n2: 0.03, o2: 0.0, co2: 0.96, h2o: 0.0002, ch4: 0 },
      water: 0.0, seaLevel: -0.9, tilt: 2.6, rotation: 5832, rings: false, moon: false
    }
  };

  /** Случайная планета (seeded): теллурический диапазон масс/радиусов. */
  function randomPlanet(seedStr) {
    const rng = g.N1KURA.core.makeRng(String(seedStr) + '::planet');
    const mass = Math.round((0.1 + Math.pow(rng(), 2) * 4) * 100) / 100;      // 0.1..4.1 M⊕
    const radius = Math.round((0.5 + Math.pow(rng(), 0.7) * 1.3) * 100) / 100; // 0.5..1.8 R⊕
    const lum = Math.round((0.4 + rng() * 1.8) * 100) / 100;                  // 0.4..2.2 L☉
    const dist = Math.round((0.4 + rng() * 1.8) * 100) / 100;                 // 0.4..2.2 а.е.
    const albedo = Math.round((0.08 + rng() * 0.45) * 100) / 100;
    const pressure = Math.round(Math.pow(rng(), 2) * 3 * 1000) / 1000;        // 0..3 бар
    const atm = {
      n2: Math.round(rng() * 100) / 100,
      o2: Math.round(rng() * 60) / 100,
      co2: Math.round(rng() * 80) / 100,
      h2o: Math.round(rng() * 6) / 100,
      ch4: Math.round(rng() * 2) / 100
    };
    const water = Math.round(rng() * 90) / 100;
    return {
      name: 'Случайная (' + String(seedStr) + ')', seed: String(seedStr),
      mass, radius, lum, dist, starMass: 1, albedo, pressure, atm,
      water, seaLevel: Math.round((water - 0.5) * 0.8 * 100) / 100,
      tilt: Math.round(rng() * 36 * 10) / 10,
      rotation: Math.round((8 + rng() * 40) * 10) / 10,
      rings: rng() < 0.35, moon: rng() < 0.5
    };
  }

  g.N1KURA.sim.planets = { PRESETS, randomPlanet };
})();
