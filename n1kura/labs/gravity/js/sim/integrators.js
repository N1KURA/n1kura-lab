/* N1KURA LAB — GRAVITY LAB — sim/integrators.js
 * Численные интеграторы для системы y' = (v, a(x)); сила зависит только от координат.
 *
 *   euler  — явный Эйлер, 1-й порядок (эталон «наивного» метода)
 *   verlet — velocity Verlet, 2-й порядок, симплектический (хорошо держит энергию)
 *   rk4    — классический Рунге–Кутта 4-го порядка (точный на шаге, несимплектический)
 *
 * Научная задача лаборатории — сравнение этих методов по дрейфу энергии.
 * Каждый интегратор получает (sys, dt, G, eps); время/счётчик шагов ведёт sys.step(). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  /** Явный Эйлер: v ← v + a(x)·dt; x ← x + v·dt (старая v). */
  function euler(sys, dt, G, eps) {
    sys.computeAccel(G, eps);
    const n = sys.n, x = sys.x, y = sys.y, vx = sys.vx, vy = sys.vy, ax = sys.ax, ay = sys.ay;
    for (let i = 0; i < n; i++) {
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      vx[i] += ax[i] * dt;
      vy[i] += ay[i] * dt;
    }
    sys.accValid = false;
  }

  /** Velocity Verlet: x += v·dt + ½a·dt²; a' = a(x'); v += ½(a + a')·dt. */
  function verlet(sys, dt, G, eps) {
    if (!sys.accValid) sys.computeAccel(G, eps);
    const n = sys.n;
    const x = sys.x, y = sys.y, vx = sys.vx, vy = sys.vy, ax = sys.ax, ay = sys.ay;
    const ox = sys._ox, oy = sys._oy;
    const half = 0.5 * dt * dt;
    for (let i = 0; i < n; i++) {
      x[i] += vx[i] * dt + ax[i] * half;
      y[i] += vy[i] * dt + ay[i] * half;
    }
    ox.set(ax.subarray(0, n));
    oy.set(ay.subarray(0, n));
    sys.computeAccel(G, eps);
    for (let i = 0; i < n; i++) {
      vx[i] += 0.5 * dt * (ox[i] + ax[i]);
      vy[i] += 0.5 * dt * (oy[i] + ay[i]);
    }
    sys.accValid = false;
  }

  /** RK4 для системы (x, v). Служебные буферы — в sys._rk (создаются в _ensure). */
  function rk4(sys, dt, G, eps) {
    const S = g.N1KURA.sim.NBodySystem;
    const n = sys.n, m = sys.m;
    const x = sys.x, y = sys.y, vx = sys.vx, vy = sys.vy;
    const B = sys._rk;
    const h2 = dt / 2, h6 = dt / 6;
    const acc = (px, py, ax, ay) => S.accelInto(n, m, px, py, G, eps, ax, ay);

    // k1: производная координат = v, производная скорости = a(x)
    acc(x, y, B.a1x, B.a1y);
    // позиции для k2 и k2x = v + dt/2·a1
    for (let i = 0; i < n; i++) {
      B.px[i] = x[i] + vx[i] * h2;
      B.py[i] = y[i] + vy[i] * h2;
      B.k2x[i] = vx[i] + B.a1x[i] * h2;
      B.k2y[i] = vy[i] + B.a1y[i] * h2;
    }
    acc(B.px, B.py, B.a2x, B.a2y);
    // позиции для k3: x + dt/2·k2x; k3x = v + dt/2·a2
    for (let i = 0; i < n; i++) {
      B.px[i] = x[i] + B.k2x[i] * h2;
      B.py[i] = y[i] + B.k2y[i] * h2;
      B.k3x[i] = vx[i] + B.a2x[i] * h2;
      B.k3y[i] = vy[i] + B.a2y[i] * h2;
    }
    acc(B.px, B.py, B.a3x, B.a3y);
    // позиции для k4: x + dt·k3x; k4x = v + dt·a3
    for (let i = 0; i < n; i++) {
      B.px[i] = x[i] + B.k3x[i] * dt;
      B.py[i] = y[i] + B.k3y[i] * dt;
      B.k4x[i] = vx[i] + B.a3x[i] * dt;
      B.k4y[i] = vy[i] + B.a3y[i] * dt;
    }
    acc(B.px, B.py, B.a4x, B.a4y);
    // обновление
    for (let i = 0; i < n; i++) {
      x[i] += h6 * (vx[i] + 2 * B.k2x[i] + 2 * B.k3x[i] + B.k4x[i]);
      y[i] += h6 * (vy[i] + 2 * B.k2y[i] + 2 * B.k3y[i] + B.k4y[i]);
      vx[i] += h6 * (B.a1x[i] + 2 * B.a2x[i] + 2 * B.a3x[i] + B.a4x[i]);
      vy[i] += h6 * (B.a1y[i] + 2 * B.a2y[i] + 2 * B.a3y[i] + B.a4y[i]);
    }
    sys.accValid = false;
  }

  g.N1KURA.sim.integrators = { euler, verlet, rk4 };
})();
