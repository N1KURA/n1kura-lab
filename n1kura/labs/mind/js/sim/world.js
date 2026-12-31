/* N1KURA LAB — EMERGENT MIND — sim/world.js
 * Среда-задача: пятнистые ресурсы. Патчи (кластеры плодов) в фиксированных
 * (seeded) местах — стабильность мест делает сигналы и память осмысленными.
 * Плоды истощаются при потреблении и логистически восстанавливаются.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  class MindWorld {
    constructor(w, h, seedStr, patchCount, opts) {
      if (!Number.isInteger(w) || w < 64) throw new Error('MindWorld: мир минимум 64×64');
      this.w = w; this.h = h;
      this.seedStr = String(seedStr);
      this.steps = 0;
      const o = opts || {};
      this.regen = o.regen ?? 0.08;   // скорость восстановления плодов
      const rng = g.N1KURA.core.makeRng(String(seedStr) + '::patches');
      const n = Math.max(2, Math.min(16, patchCount ?? 8));
      this.patches = [];
      // патчи распределены с отступом от краёв и без сильных перекрытий
      let attempts = 0;
      while (this.patches.length < n && attempts++ < 500) {
        const x = 30 + rng() * (w - 60);
        const y = 30 + rng() * (h - 60);
        const r = 18 + rng() * 14;
        let ok = true;
        for (const p of this.patches) {
          const dx = p.x - x, dy = p.y - y;
          if (dx * dx + dy * dy < (p.r + r + 20) * (p.r + r + 20)) { ok = false; break; }
        }
        if (ok) this.patches.push({ x, y, r, cap: Math.round((o.capBase ?? 50) + rng() * (o.capVar ?? 40)), fruit: 0 });
      }
      for (const p of this.patches) p.fruit = p.cap;
      this.collected = 0;
      // Вспышки: эфемерные богатые скопления в случайных местах (как цветение).
      // Информацию о них нельзя добыть личным поиском заранее — только сигналами.
      this.bloomEvery = o.bloomEvery ?? 450;
      this.bloomFruit = o.bloomFruit ?? 80;
      this.bloomTtl = o.bloomTtl ?? 350;
      this.bloomR = o.bloomR ?? 16;
      this.bloomValue = o.bloomValue ?? 18; // питательность плода вспышки (патч = 10)
      this.blooms = [];
      this.bloomsSeen = 0;
    }

    /** Ближайший источник плодов (патч или вспышка) в радиусе. */
    nearestFruit(x, y, radius) {
      let best = null, bestD = radius * radius;
      const scan = (p) => {
        if (p.fruit < 1) return;
        const dx = p.x - x, dy = p.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD) { bestD = d2; best = p; }
      };
      for (const p of this.patches) scan(p);
      for (const b of this.blooms) scan(b);
      return best ? { patch: best, dist: Math.sqrt(bestD) } : null;
    }

    /** Попытка съесть плод в точке. true — успех. */
    tryEat(x, y) {
      const tryList = (list, value) => {
        for (const p of list) {
          const dx = p.x - x, dy = p.y - y;
          if (dx * dx + dy * dy <= p.r * p.r && p.fruit >= 1) {
            p.fruit -= 1;
            this.collected++;
            return value;
          }
        }
        return 0;
      };
      const fromBloom = tryList(this.blooms, this.bloomValue);
      if (fromBloom > 0) return fromBloom;
      return tryList(this.patches, 10);
    }

    /** Регенерация плодов + спавн/истечение вспышек. */
    step() {
      this.steps++;
      for (const p of this.patches) {
        if (p.fruit < p.cap) {
          p.fruit = Math.min(p.cap, p.fruit + this.regen + p.fruit * 0.01);
        }
      }
      // вспышки: истечение по времени
      for (let i = this.blooms.length - 1; i >= 0; i--) {
        if (this.steps - this.blooms[i].born > this.bloomTtl || this.blooms[i].fruit < 1) {
          this.blooms.splice(i, 1);
        }
      }
      // спавн вспышки
      if (this.bloomEvery > 0 && this.steps % this.bloomEvery === 0) {
        const rng = g.N1KURA.core.makeRng(this.seedStr + '::bloom' + this.bloomsSeen);
        this.blooms.push({
          x: 20 + rng() * (this.w - 40), y: 20 + rng() * (this.h - 40),
          r: this.bloomR, fruit: this.bloomFruit, born: this.steps
        });
        this.bloomsSeen++;
      }
    }

    totalFruit() {
      let s = 0;
      for (const p of this.patches) s += p.fruit;
      return s;
    }

    hash() {
      const parts = this.patches.map((p) => `${p.fruit.toFixed(1)}`).join('|');
      return `${this.collected}:${parts}`;
    }
  }

  g.N1KURA.sim.MindWorld = MindWorld;
})();
