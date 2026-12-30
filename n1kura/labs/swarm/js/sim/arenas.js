/* N1KURA LAB — SWARM INTELLIGENCE — sim/arenas.js
 * Арены-эксперименты. Каждая возвращает {world, field, colony, rng, label}.
 * Вся случайность (раскладка еды, старт агентов) — из seeded RNG по seed.
 *
 * «Двойной мост» (Deneubourg et al., 1990): из гнезда к еде ведут ровно две
 * ветви — короткая (прямая, длина 80) и длинная (с обходом, ~224). Колония
 * коллективно «выбирает» короткую за счёт положительной обратной связи
 * феромона; метрика — доля возвратов короткой ветвью в скользящем окне.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const W = 256, H = 256;

  /** Фуражировка: гнездо, 3 кластера еды, препятствия. */
  function buildForage(seedStr, params) {
    const core = g.N1KURA.core;
    const { SwarmWorld, PheromoneField, Colony } = g.N1KURA.sim;
    const world = new SwarmWorld(W, H);
    world.nest = { x: 36, y: 128, r: 12 };
    world.addBorder(2);
    // препятствия (обход препятствий — заявленный эксперимент ТЗ)
    world.addWallRect(128, 60, 134, 118);
    world.addWallRect(128, 138, 134, 196);
    world.addWallRect(196, 110, 202, 146);
    const rng = core.makeRng(String(seedStr) + '::forage');
    world.addFoodCluster(210, 64, 26, 700, rng);
    world.addFoodCluster(214, 192, 26, 700, rng);
    world.addFoodCluster(96, 32, 20, 500, rng);
    const field = new PheromoneField(W, H);
    const colony = new Colony(world, field, params);
    colony.spawnInNest(colony.p.agents, rng);
    return { world, field, colony, rng, label: 'Фуражировка' };
  }

  /** Двойной мост: две ветви между гнездом и едой — короткая (80) и длинная (~224). */
  function buildDoubleBridge(seedStr, params) {
    const core = g.N1KURA.core;
    const { SwarmWorld, PheromoneField, Colony } = g.N1KURA.sim;
    const world = new SwarmWorld(W, H);
    world.nest = { x: 30, y: 128, r: 10 };
    world.addBorder(2);
    // Воронка к двум ветвям. Короткая ветвь: коридор y 120..136, x 110..190.
    // Длинная: вниз у гнезда (x<110), вправо по коридору y 192..208, вверх у еды (x>190).
    world.addWallRect(110, 2, 190, 120);    // заливка сверху (только коридор A)
    world.addWallRect(110, 136, 190, 192);  // остров между ветвями
    world.addWallRect(110, 208, 190, 254);  // заливка снизу (только коридор B)
    const rng = core.makeRng(String(seedStr) + '::bridge');
    world.addFoodCluster(226, 128, 13, 3000, rng);
    const field = new PheromoneField(W, H);
    const colony = new Colony(world, field, params);
    colony.branchZones = {
      short: { x0: 110, x1: 190, y0: 118, y1: 138 }, // коридор короткой ветви
      long: { x0: 110, x1: 190, y0: 190, y1: 210 }   // коридор длинной ветви
    };
    colony.spawnInNest(colony.p.agents, rng);
    return { world, field, colony, rng, label: 'Двойной мост' };
  }

  function build(name, seedStr, params) {
    switch (name) {
      case 'forage': return buildForage(seedStr, params);
      case 'bridge': return buildDoubleBridge(seedStr, params);
      default: throw new Error('Неизвестная арена: ' + name);
    }
  }

  g.N1KURA.sim.arenas = { build, buildForage, buildDoubleBridge, W, H };
})();
