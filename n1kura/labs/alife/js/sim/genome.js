/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — sim/genome.js
 * Геном из 6 генов [0..1]: скорость, размер, зрение, агрессия,
 * порог размножения, метаболизм. Мутация — нормальный шум (Box–Muller
 * из seeded RNG), клэмп в [0,1]. Дистанция — взвешенная L2.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const GENES = 6;
  const NAMES = ['speed', 'size', 'sense', 'aggression', 'repro', 'metabolism'];

  /** Гены стартового организма. Хищники — верхняя часть диапазона агрессии. */
  function randomGenes(rng, carnivore) {
    const a = carnivore ? 0.55 + rng() * 0.3 : 0.05 + rng() * 0.3;
    return [0.2 + rng() * 0.6, 0.25 + rng() * 0.5, 0.25 + rng() * 0.6,
            a, 0.25 + rng() * 0.45, 0.3 + rng() * 0.4];
  }

  /** Мутация: g' = clamp(g + N(0, σ)). */
  function mutate(genes, sigma, rng) {
    // Box–Muller из двух равномерных
    const u1 = Math.max(1e-12, rng()), u2 = rng();
    const n = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const out = new Array(GENES);
    for (let k = 0; k < GENES; k++) {
      let v = genes[k] + n * sigma;
      out[k] = v < 0 ? 0 : (v > 1 ? 1 : v);
    }
    return out;
  }

  /** Среднеквадратичная дистанция геномов (0..1). */
  function distance(a, b) {
    let s = 0;
    for (let k = 0; k < GENES; k++) { const d = a[k] - b[k]; s += d * d; }
    return Math.sqrt(s / GENES);
  }

  /** Ген → фенотип (рабочие величины симуляции). */
  function traits(genes) {
    return {
      speed: 0.4 + genes[0] * 1.8,          // px/шаг: 0.4..2.2
      size: 0.6 + genes[1] * 2.4,           // усл. размер: 0.6..3.0
      sense: 6 + genes[2] * 34,             // радиус зрения: 6..40 px
      aggression: genes[3],                 // 0 — травоядное, 1 — хищник
      reproEnergy: 40 + genes[4] * 70,      // порог энергии: 40..110
      metabolism: 0.7 + genes[5] * 0.9      // множитель обмена: 0.7..1.6
    };
  }

  /** Максимальный запас энергии от размера. */
  function energyCap(size) { return 50 * (0.6 + size); }

  g.N1KURA.sim.genome = { GENES, NAMES, randomGenes, mutate, distance, traits, energyCap };
})();
