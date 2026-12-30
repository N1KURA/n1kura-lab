/* N1KURA LAB — GENESIS ENGINE — render/renderer.js
 * Отрисовка поля через ImageData: канвас размером с сетку, растягивается
 * CSS (image-rendering: pixelated). Палитры — предрасчитанные LUT.
 * Только визуализация состояния симуляции. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.render = g.N1KURA.render || {};

  const DEAD = [6, 11, 20, 255];

  /** LUT 256×RGB по опорным точкам [t, r, g, b]. */
  function buildLUT(stops) {
    const lut = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      let a = stops[0], b = stops[stops.length - 1];
      for (let k = 0; k < stops.length - 1; k++) {
        if (i >= stops[k][0] && i <= stops[k + 1][0]) { a = stops[k]; b = stops[k + 1]; break; }
      }
      const span = Math.max(1, b[0] - a[0]);
      const t = Math.min(1, Math.max(0, (i - a[0]) / span));
      lut[i * 3] = a[1] + (b[1] - a[1]) * t;
      lut[i * 3 + 1] = a[2] + (b[2] - a[2]) * t;
      lut[i * 3 + 2] = a[3] + (b[3] - a[3]) * t;
    }
    return lut;
  }

  // Палитра «Жизни»: возраст живой клетки — от яркой вспышки к глубокому синему
  const LIFE_LUT = buildLUT([
    [0, 240, 255, 255], [3, 62, 230, 255], [10, 34, 140, 205],
    [30, 28, 95, 160], [80, 30, 52, 110], [255, 26, 36, 80]
  ]);

  // Палитра Грея–Скотта: концентрация v — от тёмного к циану, белому и жёлтому
  const GS_LUT = buildLUT([
    [0, 7, 11, 22], [30, 20, 60, 120], [77, 45, 160, 215],
    [128, 140, 220, 240], [178, 240, 245, 220], [255, 255, 225, 130]
  ]);

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = 0; this.h = 0;
      this.img = null;
    }

    setSize(w, h) {
      this.w = w; this.h = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this.img = this.ctx.createImageData(w, h);
    }

    drawLife(sim) {
      const d = this.img.data;
      const cur = sim.cur, age = sim.age, n = cur.length;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (cur[i]) {
          const t = age[i] * 3;
          d[o] = LIFE_LUT[t];
          d[o + 1] = LIFE_LUT[t + 1];
          d[o + 2] = LIFE_LUT[t + 2];
          d[o + 3] = 255;
        } else {
          d[o] = DEAD[0]; d[o + 1] = DEAD[1]; d[o + 2] = DEAD[2]; d[o + 3] = 255;
        }
      }
      this.ctx.putImageData(this.img, 0, 0);
    }

    drawGS(sim) {
      const d = this.img.data;
      const v = sim.v, n = v.length;
      for (let i = 0; i < n; i++) {
        let idx = (v[i] * 255) | 0;
        if (idx < 0) idx = 0; else if (idx > 255) idx = 255;
        const t = idx * 3, o = i * 4;
        d[o] = GS_LUT[t];
        d[o + 1] = GS_LUT[t + 1];
        d[o + 2] = GS_LUT[t + 2];
        d[o + 3] = 255;
      }
      this.ctx.putImageData(this.img, 0, 0);
    }

    draw(sim, mode) {
      if (mode === 'gs') this.drawGS(sim); else this.drawLife(sim);
    }
  }

  g.N1KURA.render.Renderer = Renderer;
})();
