/* N1KURA LAB — OBSERVATORY — notes.js
 * Журнал наблюдений: заметки с тегами, хранение в localStorage.
 * Без DOM: тестируется в Node (с shim localStorage). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.lab = g.N1KURA.lab || {};

  class NotesJournal {
    constructor(key) {
      this.key = key || 'n1kura.observatory.notes';
    }
    _all() {
      try {
        const arr = JSON.parse(localStorage.getItem(this.key) || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    }
    _persist(all) {
      try { localStorage.setItem(this.key, JSON.stringify(all)); return true; }
      catch (e) { return false; }
    }
    list(tag) {
      const all = this._all();
      return tag ? all.filter((n) => n.tag === tag) : all;
    }
    add(tag, text) {
      if (!text || !String(text).trim()) throw new Error('Пустая заметка');
      const all = this._all();
      const note = {
        id: 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
        tag: tag || 'общее', text: String(text).trim(),
        ts: new Date().toISOString()
      };
      all.push(note);
      return this._persist(all) ? note : null;
    }
    remove(id) {
      const all = this._all();
      const next = all.filter((n) => n.id !== id);
      this._persist(next);
      return next.length !== all.length;
    }
    clear() { this._persist([]); }
  }

  g.N1KURA.lab.NotesJournal = NotesJournal;
})();
