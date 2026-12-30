/* N1KURA LAB — core/grid.js
 * Общие утилиты типизированных 2D-полей (переиспользуются лабораториями:
 * Genesis → Swarm → ALife). Без DOM: работает в браузере и в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.core = g.N1KURA.core || {};

  function createField(w, h, Ctor) {
    if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
      throw new Error('createField: некорректный размер ' + w + '×' + h);
    }
    return new (Ctor || Float32Array)(w * h);
  }

  function clear(f) { f.fill(0); return f; }

  /** Случайное заполнение: с вероятностью prob клетка = value. */
  function randomFill(f, rng, prob, value) {
    for (let i = 0; i < f.length; i++) {
      if (rng() < prob) f[i] = (value === undefined) ? 1 : value;
    }
    return f;
  }

  /** Штамп паттерна (cells: [[dx, dy, v?], ...]) в точку (ox, oy), тор. */
  function stamp(field, w, h, cells, ox, oy) {
    for (let k = 0; k < cells.length; k++) {
      const dx = cells[k][0], dy = cells[k][1];
      const v = cells[k].length > 2 ? cells[k][2] : 1;
      const x = ((ox + dx) % w + w) % w;
      const y = ((oy + dy) % h + h) % h;
      field[y * w + x] = v;
    }
    return field;
  }

  function copyInto(dst, src) { dst.set(src); return dst; }

  /** FNV-1a по байтам поля — контроль детерминизма (без больших строк). */
  function hashField(field) {
    const bytes = (field instanceof Uint8Array) ? field
      : new Uint8Array(field.buffer, field.byteOffset, field.byteLength);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /** Base64-сериализация типизированного массива (для контрольных точек). */
  function fieldToBase64(field) {
    const bytes = (field instanceof Uint8Array) ? field
      : new Uint8Array(field.buffer, field.byteOffset, field.byteLength);
    let s = '';
    const CHUNK = 8192;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
    }
    return btoa(s);
  }

  function fieldFromBase64(b64, Ctor) {
    const s = atob(b64);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return new Ctor(bytes.buffer);
  }

  g.N1KURA.core.grid = {
    createField, clear, randomFill, stamp, copyInto,
    hashField, fieldToBase64, fieldFromBase64
  };
})();
