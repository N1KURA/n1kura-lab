/* N1KURA LAB — core/spatial.js
 * Пространственный хеш (равномерная сетка): быстрые запросы «кто рядом»
 * для агентных симуляций (ALife и далее). Без DOM: браузер и Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.core = g.N1KURA.core || {};

  class SpatialHash {
    constructor(w, h, cell) {
      this.w = w; this.h = h;
      this.cell = cell;
      this.cols = Math.max(1, Math.ceil(w / cell));
      this.rows = Math.max(1, Math.ceil(h / cell));
      this.buckets = new Array(this.cols * this.rows);
      for (let i = 0; i < this.buckets.length; i++) this.buckets[i] = [];
    }

    clear() {
      for (let i = 0; i < this.buckets.length; i++) this.buckets[i].length = 0;
    }

    _idx(x, y) {
      let cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell);
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return -1;
      if (cx < 0) cx = 0; else if (cx >= this.cols) cx = this.cols - 1;
      if (cy < 0) cy = 0; else if (cy >= this.rows) cy = this.rows - 1;
      return cy * this.cols + cx;
    }

    insert(x, y, id) {
      const i = this._idx(x, y);
      if (i >= 0) this.buckets[i].push(id);
    }

    /** Обход всех объектов в клетках, пересекающих круг (x, y, r). Без фильтра по дистанции! */
    query(x, y, r, cb) {
      const c0 = Math.max(0, Math.floor((x - r) / this.cell));
      const c1 = Math.min(this.cols - 1, Math.floor((x + r) / this.cell));
      const r0 = Math.max(0, Math.floor((y - r) / this.cell));
      const r1 = Math.min(this.rows - 1, Math.floor((y + r) / this.cell));
      for (let cy = r0; cy <= r1; cy++) {
        for (let cx = c0; cx <= c1; cx++) {
          const b = this.buckets[cy * this.cols + cx];
          for (let k = 0; k < b.length; k++) cb(b[k]);
        }
      }
    }
  }

  g.N1KURA.core.SpatialHash = SpatialHash;
})();
