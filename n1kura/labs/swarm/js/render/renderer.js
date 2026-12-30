/* N1KURA LAB — SWARM INTELLIGENCE — render/renderer.js
 * Отрисовка: феромонные поля (2 канала), стены, еда — в ImageData 256²;
 * гнездо и агенты — поверх на том же канвасе. Только визуализация состояния. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.render = g.N1KURA.render || {};

  // цвета наложений феромонов (аддитивно поверх тёмного фона)
  const FOOD_C = [40, 200, 255];
  const HOME_C = [255, 90, 150];
  const WALL_C = [38, 48, 70];
  const FOOD_DOT = [70, 240, 170];

  class SwarmRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.img = null;
      this.w = 0; this.h = 0;
    }

    setSize(w, h) {
      this.w = w; this.h = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this.img = this.ctx.createImageData(w, h);
    }

    draw(sim, opts) {
      const d = this.img.data;
      const world = sim.world, field = sim.field;
      const n = this.w * this.h;
      const foodScale = opts.foodScale ?? 14;   // яркость каналов (настройка отображения)
      const homeScale = opts.homeScale ?? 14;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        let r = 7, gg = 11, b = 22;
        if (world.walls[i]) {
          r = WALL_C[0]; gg = WALL_C[1]; b = WALL_C[2];
        } else {
          const fv = Math.min(1, field.food[i] / foodScale);
          const hv = Math.min(1, field.home[i] / homeScale);
          r += FOOD_C[0] * fv + HOME_C[0] * hv;
          gg += FOOD_C[1] * fv + HOME_C[1] * hv;
          b += FOOD_C[2] * fv + HOME_C[2] * hv;
          if (world.food[i] > 0) { r = FOOD_DOT[0]; gg = FOOD_DOT[1]; b = FOOD_DOT[2]; }
        }
        d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
      }
      this.ctx.putImageData(this.img, 0, 0);

      // гнездо
      const nest = world.nest;
      this.ctx.strokeStyle = 'rgba(255,209,102,0.9)';
      this.ctx.lineWidth = 1.5;
      this.ctx.beginPath();
      this.ctx.arc(nest.x, nest.y, nest.r, 0, 6.2832);
      this.ctx.stroke();

      // агенты
      const colony = sim.colony;
      for (let i = 0; i < colony.n; i++) {
        this.ctx.fillStyle = colony.carrying[i] ? '#ffd166' : '#3ee6ff';
        this.ctx.fillRect(colony.x[i] - 1, colony.y[i] - 1, 2, 2);
      }
    }
  }

  g.N1KURA.render.SwarmRenderer = SwarmRenderer;
})();
