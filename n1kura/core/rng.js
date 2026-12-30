/* N1KURA LAB — core/rng.js
 * Детерминированный генератор случайных чисел и хеш состояния.
 * Основа воспроизводимости (Observatory v0.1): вся случайность лабораторий
 * должна браться только отсюда.
 * Алгоритмы: xmur3 (хеш строки → seed) + sfc32 (PRNG). Проверенные,
 * широко используемые генераторы (C. Doty-Humphrey, public domain).
 * Без DOM: работает и в браузере, и в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.core = g.N1KURA.core || {};

  /** Хеш строки в генератор 32-битных сидов (xmur3). */
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return h >>> 0;
    };
  }

  /** PRNG sfc32: возвращает функцию, дающую числа [0, 1). */
  function sfc32(a, b, c, d) {
    return function () {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      let t = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      d = (d + 1) | 0;
      t = (t + d) | 0;
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
  }

  /** Фабрика: seed-строка → PRNG. Одинаковый seed → одинаковая последовательность. */
  function makeRng(seedStr) {
    const s = xmur3(String(seedStr));
    return sfc32(s(), s(), s(), s());
  }

  /** FNV-1a 32 бит — хеш строки (для контроля детерминизма). */
  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /** Хеш произвольного значения (через JSON). */
  function hashValue(value) {
    return hashString(JSON.stringify(value));
  }

  g.N1KURA.core.makeRng = makeRng;
  g.N1KURA.core.hashString = hashString;
  g.N1KURA.core.hashValue = hashValue;
})();
