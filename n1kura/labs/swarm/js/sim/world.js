/* N1KURA LAB — SWARM INTELLIGENCE — sim/world.js
 * Мир: стены (Uint8), еда (Uint16 — единиц на клетку), гнездо.
 * Стены непроницаемы (проверяется самотестом), еда расходуется необратимо.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  class SwarmWorld {
    constructor(w, h) {
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16) {
        throw new Error('SwarmWorld: сетка минимум 16×16');
      }
      this.w = w; this.h = h;
      this.walls = new Uint8Array(w * h);
      this.food = new Uint16Array(w * h);
      this.nest = { x: 30, y: 128, r: 10 };
      this.foodTotal = 0; // сколько единиц еды сейчас в мире
    }

    clear() {
      this.walls.fill(0);
      this.food.fill(0);
      this.foodTotal = 0;
    }

    /** Залить прямоугольник стен: rect {x0, y0, x1, y1} включительно. */
    addWallRect(x0, y0, x1, y1) {
      x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
      x1 = Math.min(this.w - 1, Math.floor(x1)); y1 = Math.min(this.h - 1, Math.floor(y1));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) this.walls[y * this.w + x] = 1;
      }
      return this;
    }

    /** Рамка по периметру толщиной t. */
    addBorder(t) {
      t = Math.max(1, t | 0);
      this.addWallRect(0, 0, this.w - 1, t - 1);
      this.addWallRect(0, this.h - t, this.w - 1, this.h - 1);
      this.addWallRect(0, 0, t - 1, this.h - 1);
      this.addWallRect(this.w - t, 0, this.w - 1, this.h - 1);
      return this;
    }

    isWall(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return true; // защита от NaN
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return true;
      return this.walls[yi * this.w + xi] === 1;
    }

    /** Кластер еды: n единиц в круге радиуса r вокруг (cx, cy), только на свободных клетках. */
    addFoodCluster(cx, cy, r, n, rng) {
      let placed = 0, attempts = 0;
      while (placed < n && attempts++ < n * 30) { // предохранитель бесконечного цикла
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * r;
        const x = Math.floor(cx + Math.cos(a) * d);
        const y = Math.floor(cy + Math.sin(a) * d);
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        const i = y * this.w + x;
        if (this.walls[i]) continue;
        this.food[i]++;
        this.foodTotal++;
        placed++;
      }
      return placed;
    }

    /** Взять единицу еды в клетке. true — успех. */
    takeFood(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false; // защита от NaN
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return false;
      const i = yi * this.w + xi;
      if (this.food[i] <= 0) return false;
      this.food[i]--;
      this.foodTotal--;
      return true;
    }

    inNest(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false; // защита от NaN
      const dx = x - this.nest.x, dy = y - this.nest.y;
      return dx * dx + dy * dy <= this.nest.r * this.nest.r;
    }
  }

  g.N1KURA.sim.SwarmWorld = SwarmWorld;
})();
