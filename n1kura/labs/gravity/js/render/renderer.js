/* N1KURA LAB — GRAVITY LAB — render/renderer.js
 * Отрисовка Canvas 2D: звёздный фон, сетка, трейлы, тела, векторы,
 * барицентр, «рогатка» создания тел, масштабная линейка.
 * Только визуализация — все данные берутся из состояния симуляции. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.render = g.N1KURA.render || {};

  const BG0 = '#040810', BG1 = '#02050b';
  const GRID = 'rgba(62,230,255,0.06)';
  const TRAIL = 'rgba(62,230,255,';

  /** Цвет тела по массе: циан (лёгкие) → красный (тяжёлые). */
  function hueForMass(m) {
    const l = Math.log10(Math.max(1, m));
    return Math.max(0, 195 - 63 * Math.min(3, l));
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cam = { x: 0, y: 0, zoom: 3 }; // зум: пикселей на единицу мира
      this.trails = new Map();            // id → [[x, y], ...]
      this.trailMax = 300;
      this.w = 0; this.h = 0; this.dpr = 1;
      this.stars = [];
    }

    resize() {
      const c = this.canvas;
      this.dpr = Math.max(1, Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
      this.w = c.clientWidth || 800;
      this.h = c.clientHeight || 600;
      c.width = Math.max(1, Math.round(this.w * this.dpr));
      c.height = Math.max(1, Math.round(this.h * this.dpr));
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this._makeStars();
    }

    _makeStars() {
      const rng = g.N1KURA.core.makeRng('n1kura-stars-v1');
      this.stars = [];
      const count = Math.round((this.w * this.h) / 9000);
      for (let i = 0; i < count; i++) {
        this.stars.push({ x: rng() * this.w, y: rng() * this.h, r: 0.4 + rng() * 1.3, a: 0.12 + rng() * 0.45 });
      }
    }

    wx(x) { return (x - this.cam.x) * this.cam.zoom + this.w / 2; }
    wy(y) { return (y - this.cam.y) * this.cam.zoom + this.h / 2; }
    s2w(px, py) {
      return { x: (px - this.w / 2) / this.cam.zoom + this.cam.x,
               y: (py - this.h / 2) / this.cam.zoom + this.cam.y };
    }

    /** Добавить текущие позиции в трейлы (вызывать раз в кадр после шагов). */
    pushTrails(sys) {
      const present = new Set();
      for (let i = 0; i < sys.n; i++) {
        const id = sys.ids[i];
        present.add(id);
        let tr = this.trails.get(id);
        if (!tr) { tr = []; this.trails.set(id, tr); }
        const last = tr[tr.length - 1];
        if (!last || Math.hypot(sys.x[i] - last[0], sys.y[i] - last[1]) > 1.5 / this.cam.zoom) {
          tr.push([sys.x[i], sys.y[i]]);
          if (tr.length > this.trailMax) tr.shift();
        }
      }
      for (const id of Array.from(this.trails.keys())) {
        if (!present.has(id)) this.trails.delete(id);
      }
    }

    clearTrails() { this.trails.clear(); }

    draw(sys, opts) {
      const ctx = this.ctx, w = this.w, h = this.h;
      const zoom = this.cam.zoom;

      // фон
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, BG0); grad.addColorStop(1, BG1);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // звёзды
      ctx.fillStyle = '#cfe6ff';
      for (const s of this.stars) {
        ctx.globalAlpha = s.a;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // сетка (шаг 50 ед. мира)
      const spacing = 50 * zoom;
      if (spacing > 18 && spacing < 600) {
        ctx.strokeStyle = GRID;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const ox = ((w / 2 - this.cam.x * zoom) % spacing + spacing) % spacing;
        for (let px = ox; px < w; px += spacing) { ctx.moveTo(px, 0); ctx.lineTo(px, h); }
        const oy = ((h / 2 - this.cam.y * zoom) % spacing + spacing) % spacing;
        for (let py = oy; py < h; py += spacing) { ctx.moveTo(0, py); ctx.lineTo(w, py); }
        ctx.stroke();
      }

      // трейлы (три сегмента с нарастающей прозрачностью)
      if (opts.trails) {
        ctx.lineWidth = 1.2;
        for (const tr of this.trails.values()) {
          const n = tr.length;
          if (n < 2) continue;
          const seg = (a, b, alpha) => {
            ctx.strokeStyle = TRAIL + alpha + ')';
            ctx.beginPath();
            for (let i = a; i <= b; i++) {
              const X = this.wx(tr[i][0]), Y = this.wy(tr[i][1]);
              if (i === a) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
            }
            ctx.stroke();
          };
          seg(0, Math.floor(n / 3), 0.07);
          seg(Math.floor(n / 3), Math.floor((2 * n) / 3), 0.16);
          seg(Math.floor((2 * n) / 3), n - 1, 0.32);
        }
      }

      // тела
      const glow = sys.n <= 80;
      for (let i = 0; i < sys.n; i++) {
        const px = this.wx(sys.x[i]), py = this.wy(sys.y[i]);
        const r = Math.max(2.5, sys.rad[i] * zoom);
        const hue = hueForMass(sys.m[i]);
        if (glow) { ctx.shadowColor = `hsla(${hue},100%,60%,0.85)`; ctx.shadowBlur = 14; }
        const g2 = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.15, px, py, r);
        g2.addColorStop(0, `hsl(${hue},100%,78%)`);
        g2.addColorStop(0.55, `hsl(${hue},95%,58%)`);
        g2.addColorStop(1, `hsl(${hue},90%,32%)`);
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, 6.2832);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // векторы скорости
      if (opts.vectors) {
        ctx.strokeStyle = 'rgba(255,107,157,0.9)';
        ctx.fillStyle = 'rgba(255,107,157,0.9)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < sys.n; i++) {
          const px = this.wx(sys.x[i]), py = this.wy(sys.y[i]);
          const ex = px + sys.vx[i] * 2 * zoom, ey = py + sys.vy[i] * 2 * zoom;
          if (Math.hypot(ex - px, ey - py) < 7) continue;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          const ang = Math.atan2(ey - py, ex - px);
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - 7 * Math.cos(ang - 0.4), ey - 7 * Math.sin(ang - 0.4));
          ctx.lineTo(ex - 7 * Math.cos(ang + 0.4), ey - 7 * Math.sin(ang + 0.4));
          ctx.closePath();
          ctx.fill();
        }
      }

      // барицентр
      if (opts.bary && sys.n > 1) {
        const cm = sys.centerOfMass();
        const px = this.wx(cm.x), py = this.wy(cm.y);
        ctx.strokeStyle = 'rgba(255,209,102,0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px - 6, py); ctx.lineTo(px + 6, py);
        ctx.moveTo(px, py - 6); ctx.lineTo(px, py + 6);
        ctx.stroke();
      }

      // «рогатка»: превью создания тела
      if (opts.preview) {
        const p = opts.preview;
        const ax = this.wx(p.x0), ay = this.wy(p.y0);
        const bx = this.wx(p.x1), by = this.wy(p.y1);
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(143,167,189,0.8)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx, by); ctx.lineTo(ax, ay);
        ctx.stroke();
        ctx.setLineDash([]);
        // вектор скорости (направление от указателя к точке запуска)
        const vs = 0.03;
        const vx = (p.x0 - p.x1) * vs, vy = (p.y0 - p.y1) * vs;
        const ex = this.wx(p.x0 + vx / vs), ey = this.wy(p.y0 + vy / vs);
        ctx.strokeStyle = 'rgba(62,230,255,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ax, ay); ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(62,230,255,0.7)';
        ctx.beginPath();
        ctx.arc(ax, ay, 8, 0, 6.2832);
        ctx.stroke();
        ctx.fillStyle = 'rgba(62,230,255,0.95)';
        ctx.font = '12px ui-monospace, monospace';
        ctx.fillText(`m=${p.mass}  v=${Math.hypot(vx, vy).toFixed(2)}`, ax + 12, ay - 10);
      }

      // масштабная линейка
      const candidates = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
      let L = candidates[candidates.length - 1];
      for (const c of candidates) { if (c * zoom >= 60 && c * zoom <= 180) { L = c; break; } }
      const lenPx = L * zoom;
      ctx.strokeStyle = 'rgba(143,167,189,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(18, h - 24); ctx.lineTo(18 + lenPx, h - 24);
      ctx.moveTo(18, h - 29); ctx.lineTo(18, h - 19);
      ctx.moveTo(18 + lenPx, h - 29); ctx.lineTo(18 + lenPx, h - 19);
      ctx.stroke();
      ctx.fillStyle = 'rgba(143,167,189,0.9)';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(`${L} ед.`, 22 + lenPx, h - 20);
    }
  }

  g.N1KURA.render.Renderer = Renderer;
})();
