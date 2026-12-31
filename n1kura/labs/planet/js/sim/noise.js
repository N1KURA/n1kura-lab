/* N1KURA LAB — PLANET FORGE — sim/noise.js
 * Seeded 3D value-noise + fBm: рельеф планеты детерминирован по seed.
 * Решётка хешируется FNV от координат + seed — без Math.random.
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  /** Хеш решётки: FNV-1a от округлённых координат + seed-число → [0,1). */
  function latticeHash(ix, iy, iz, seed) {
    let h = 2166136261 >>> 0;
    const put = (v) => {
      let x = (v | 0) >>> 0;
      for (let b = 0; b < 4; b++) {
        h ^= x & 0xff;
        h = Math.imul(h, 16777619) >>> 0;
        x >>>= 8;
      }
    };
    put(ix); put(iy); put(iz); put(seed);
    return (h >>> 0) / 4294967296;
  }

  /** Трис interpolated value noise в 3D. */
  function valueNoise3(x, y, z, seed) {
    const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
    const tx = x - x0, ty = y - y0, tz = z - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const sz = tz * tz * (3 - 2 * tz);
    const c000 = latticeHash(x0, y0, z0, seed);
    const c100 = latticeHash(x0 + 1, y0, z0, seed);
    const c010 = latticeHash(x0, y0 + 1, z0, seed);
    const c110 = latticeHash(x0 + 1, y0 + 1, z0, seed);
    const c001 = latticeHash(x0, y0, z0 + 1, seed);
    const c101 = latticeHash(x0 + 1, y0, z0 + 1, seed);
    const c011 = latticeHash(x0, y0 + 1, z0 + 1, seed);
    const c111 = latticeHash(x0 + 1, y0 + 1, z0 + 1, seed);
    const a = c000 + (c100 - c000) * sx;
    const b = c010 + (c110 - c010) * sx;
    const c = c001 + (c101 - c001) * sx;
    const d = c011 + (c111 - c011) * sx;
    const e = a + (b - a) * sy;
    const f = c + (d - c) * sy;
    return e + (f - e) * sz;
  }

  /** Фрактальный шум (4 октавы), результат в [-1, 1]. */
  function fbm3(x, y, z, seed, octaves) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    const oct = octaves || 4;
    for (let k = 0; k < oct; k++) {
      sum += (valueNoise3(x * freq, y * freq, z * freq, seed + k * 1013) - 0.5) * 2 * amp;
      norm += amp;
      amp *= 0.55;
      freq *= 2.1;
    }
    return sum / norm;
  }

  /** Скалярное произведение векторов (для направленного рельефа). */
  function dot3(ax, ay, az, bx, by, bz) { return ax * bx + ay * by + az * bz; }

  g.N1KURA.sim.noise = { latticeHash, valueNoise3, fbm3, dot3 };
})();
