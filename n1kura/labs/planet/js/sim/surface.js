/* N1KURA LAB — PLANET FORGE — sim/surface.js
 * Генерация поверхности: сетка UV-сферы (сегменты × ряды), рельеф seeded fBm
 * (направленные «хребты» через домен-варпинг упрощённо: один октавный сдвиг),
 * цвета по высоте + широте + климату. Без DOM и без THREE —
 * renderer получает готовые массивы позиций и цветов.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const N = () => g.N1KURA.sim.noise;

  /**
   * Параметры поверхности: {seed, water, seaLevel, iceThresholdK, TlocalFn(lat) → K}
   * TlocalFn — замыкание от физики (localT(Ts, lat)).
   */
  function generate(segments, rows, seed, params) {
    if (!Number.isInteger(segments) || segments < 8 || segments > 256) {
      throw new Error('segments вне [8, 256]: ' + segments);
    }
    const P = params || {};
    const seedN = (() => { // seed-строка → число
      let h = 2166136261 >>> 0;
      const str = String(seed);
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return h % 1000000;
    })();
    const positions = new Float32Array((segments + 1) * (rows + 1) * 3);
    const colors = new Float32Array((segments + 1) * (rows + 1) * 3);
    const elevations = new Float32Array((segments + 1) * (rows + 1));
    const seaLevel = Math.max(-0.9, Math.min(0.9, P.seaLevel ?? 0.0));
    const iceT = P.iceThresholdK ?? 260;
    const water = P.water ?? 0.6;
    let idx = 0, vi = 0;
    const counts = { ocean: 0, land: 0, ice: 0 };

    for (let r = 0; r <= rows; r++) {
      const phi = (r / rows) * Math.PI; // 0..π (сверху вниз)
      const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
      const latDeg = 90 - (r / rows) * 180;
      const tLocal = P.TlocalFn ? P.TlocalFn(latDeg) : 280;
      for (let s = 0; s <= segments; s++) {
        const theta = (s / segments) * Math.PI * 2;
        const nx = sinPhi * Math.cos(theta);
        const ny = cosPhi;
        const nz = sinPhi * Math.sin(theta);
        // рельеф: fBm + направленный сдвиг (хребты)
        let e = N().fbm3(nx * 2.4, ny * 2.4, nz * 2.4, seedN, 4);
        const ridge = N().fbm3(nx * 1.2 + 7.3, ny * 1.2 + 7.3, nz * 1.2 + 7.3, seedN + 555, 2);
        e = e * 0.8 + Math.abs(ridge) * 0.5 - 0.25;
        // полюса прижимаем к льду/суше слегка (устойчивость сетки)
        elevations[vi] = e;
        // высота рендера: океан плоский, суша приподнята
        const isOcean = e < seaLevel;
        const disp = isOcean ? seaLevel : e;
        const R = 1 + (isOcean ? 0 : Math.max(0, disp - seaLevel) * 0.06);
        positions[vi * 3] = nx * R;
        positions[vi * 3 + 1] = ny * R;
        positions[vi * 3 + 2] = nz * R;
        // цвет
        let cr, cg, cb;
        const frozen = tLocal < iceT && (isOcean || e > seaLevel + 0.25);
        if (frozen) {
          counts.ice++;
          cr = 0.88; cg = 0.93; cb = 0.97; // лёд
        } else if (isOcean) {
          counts.ocean++;
          const depth = Math.min(1, (seaLevel - e) / 0.5);
          cr = 0.05 + 0.10 * (1 - depth);
          cg = 0.18 + 0.35 * (1 - depth);
          cb = 0.45 + 0.35 * (1 - depth);
        } else {
          counts.land++;
          const h = Math.min(1, (e - seaLevel) / 0.7);
          if (h < 0.12) { cr = 0.76; cg = 0.70; cb = 0.50; }         // пляж
          else if (h < 0.5) { cr = 0.20; cg = 0.52; cb = 0.22; }     // равнина
          else if (h < 0.8) { cr = 0.45; cg = 0.40; cb = 0.28; }     // горы
          else { cr = 0.93; cg = 0.95; cb = 0.97; }                  // пики
          // широтное высветление пустынь около экватора при жаре
          if (tLocal > 315 && h < 0.4) { cr = 0.78; cg = 0.66; cb = 0.38; }
        }
        colors[vi * 3] = cr; colors[vi * 3 + 1] = cg; colors[vi * 3 + 2] = cb;
        vi++;
      }
    }
    const total = (segments + 1) * (rows + 1);
    return {
      positions, colors, elevations, segments, rows,
      fractions: {
        ocean: counts.ocean / total, land: counts.land / total, ice: counts.ice / total
      }
    };
  }

  /** Индексация треугольников для BufferGeometry (нестандартный порядок UV-сферы). */
  function buildIndices(segments, rows) {
    const idx = [];
    const at = (r, s) => r * (segments + 1) + s;
    for (let r = 0; r < rows; r++) {
      for (let s = 0; s < segments; s++) {
        const a = at(r, s), b = at(r, s + 1), c = at(r + 1, s), d = at(r + 1, s + 1);
        idx.push(a, c, b, b, c, d);
      }
    }
    return idx;
  }

  g.N1KURA.sim.surface = { generate, buildIndices };
})();
