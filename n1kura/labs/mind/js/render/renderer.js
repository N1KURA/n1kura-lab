/* N1KURA LAB — EMERGENT MIND — render/renderer.js
 * Отрисовка: патчи (зелёные круги по запасу), вспышки (жёлтые, пульс),
 * агенты (циан; сигналящие — жёлтые с кольцом), линии сигнальной сети.
 * Только визуализация состояния. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.render = g.N1KURA.render || {};

  class MindRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = 0; this.h = 0;
    }

    setSize(w, h) {
      this.w = w; this.h = h;
      this.canvas.width = w;
      this.canvas.height = h;
    }

    draw(world, swarm, opts) {
      const ctx = this.ctx;
      ctx.fillStyle = '#04070f';
      ctx.fillRect(0, 0, this.w, this.h);

      // патчи
      for (const p of world.patches) {
        const frac = Math.min(1, p.fruit / Math.max(1, p.cap));
        ctx.fillStyle = `rgba(62,240,168,${(0.10 + 0.30 * frac).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.2832);
        ctx.fill();
        ctx.strokeStyle = 'rgba(62,240,168,0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // вспышки (пульс по времени жизни)
      const pulse = 1 + 0.08 * Math.sin(world.steps * 0.15);
      for (const b of world.blooms) {
        const frac = Math.min(1, b.fruit / 30);
        const fade = Math.min(1, (world.bloomTtl - (world.steps - b.born)) / 120);
        ctx.fillStyle = `rgba(255,209,102,${(0.12 + 0.35 * frac * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * pulse, 0, 6.2832);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,209,102,${(0.5 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // линии сигнальной сети (кто кого слышал на прошлом шаге)
      if (opts.net) {
        ctx.strokeStyle = 'rgba(62,230,255,0.13)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (const [from, to] of swarm.lastEdges) {
          const a = swarm.agents[from], b = swarm.agents[to];
          if (!a || !b) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }

      // агенты
      for (const a of swarm.agents) {
        const signalling = a.signalT > 0;
        ctx.fillStyle = signalling ? '#ffd166' : '#3ee6ff';
        ctx.fillRect(a.x - 1.5, a.y - 1.5, 3, 3);
        if (signalling && opts.net) {
          ctx.strokeStyle = 'rgba(255,209,102,0.6)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(a.x, a.y, 7 + 3 * Math.sin(world.steps * 0.3 + a.id), 0, 6.2832);
          ctx.stroke();
        }
      }
    }
  }

  g.N1KURA.render.MindRenderer = MindRenderer;
})();
