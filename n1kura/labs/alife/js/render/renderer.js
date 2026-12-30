/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — render/renderer.js
 * Отрисовка: биомасса растений (зелёная интенсивность, оттенок плодородия),
 * организмы — точки: травоядные циан, хищники розово-красные, размер — ген размера. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.render = g.N1KURA.render || {};

  class LifeRenderer {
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

    draw(world, pop) {
      const d = this.img.data;
      const P = world.plant, F = world.fertility, n = P.length;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        const p = P[i], f = F[i];
        // почва: чем беднее плодородие, тем более серо-коричневая; растения — зелень
        const soil = 26 + (1 - Math.min(1, f)) * 26;
        d[o] = soil + 6 * p;
        d[o + 1] = 14 + 120 * Math.min(1, p);
        d[o + 2] = 20 + 16 * p;
        d[o + 3] = 255;
      }
      this.ctx.putImageData(this.img, 0, 0);

      // организмы
      for (let i = 0; i < pop.organisms.length; i++) {
        const o = pop.organisms[i];
        const carn = o.traits.aggression > 0.5;
        const r = Math.max(1, Math.min(3, Math.round(o.traits.size * 1.2)));
        this.ctx.fillStyle = carn ? (o.E > o.traits.reproEnergy * 0.6 ? '#ff5470' : '#c2366b') : '#3ee6ff';
        this.ctx.fillRect(o.x - r / 2, o.y - r / 2, r, r);
      }
    }
  }

  g.N1KURA.render.LifeRenderer = LifeRenderer;
})();
