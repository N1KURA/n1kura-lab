/* N1KURA LAB — GRAVITY LAB — main.js
 * Сборка лаборатории: конфигурация, цикл симуляции (фиксированный шаг),
 * ввод (создание тел «рогаткой», панорама, зум, пинч), пресеты, экспорт
 * и контрольные точки (Observatory v0.1).
 *
 * Правило честности: вся физика — в sim/, вся отрисовка — в render/,
 * здесь только связывание. Ни одна цифра панели не «декоративная». */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { sim, core, render, ui } = K;

  const ALGO_VERSION = '1.0.0-mvp';
  const CKPT_KEY = 'n1kura.gravity.ckpt';
  const VF = 0.03;      // «рогатка»: единиц скорости на единицу растяжения
  const MAX_BODIES = 400;

  const cfg = {
    G: 1, dt: 0.01, eps: 2,
    integrator: 'verlet',
    timeScale: 1,
    trails: true, vectors: false, bary: true,
    createMode: false,
    newMass: 50,
    recordEvery: 20
  };

  const state = {
    running: true,
    sys: null,
    preset: 'circular',
    seed: 'nikura-001',
    recorder: null,
    E0: 0,
    startedAt: new Date().toISOString(),
    lastMerges: [],
    drag: null,
    pan: null,
    pointers: new Map(),
    pinch: null,
    stats: { fps: 0, sps: 0 }
  };

  const canvas = document.getElementById('view');
  const hint = document.getElementById('hint');
  const renderer = new render.Renderer(canvas);

  // ---------- операции ----------
  function fitView(sys) {
    if (!sys || !sys.n) { renderer.cam.x = 0; renderer.cam.y = 0; renderer.cam.zoom = 3; return; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < sys.n; i++) {
      x0 = Math.min(x0, sys.x[i]); x1 = Math.max(x1, sys.x[i]);
      y0 = Math.min(y0, sys.y[i]); y1 = Math.max(y1, sys.y[i]);
    }
    const cm = sys.centerOfMass();
    renderer.cam.x = cm.x; renderer.cam.y = cm.y;
    const span = Math.max(x1 - x0, y1 - y0, 60) * 1.35;
    renderer.cam.zoom = Math.max(0.05, Math.min(200, Math.min(renderer.w, renderer.h) / span));
  }

  function reset(preset, seed) {
    state.preset = preset || state.preset;
    state.seed = seed || state.seed;
    state.sys = sim.presets.build(state.preset, state.seed, cfg.G);
    state.recorder = new core.MetricsRecorder(['E', 'bodies', 'p']);
    state.E0 = state.sys.energy(cfg.G, cfg.eps);
    state.startedAt = new Date().toISOString();
    state.lastMerges = [];
    renderer.clearTrails();
    fitView(state.sys);
    uiApi.setSeedInput(state.seed);
  }

  function sampleMetrics() {
    const sys = state.sys;
    state.recorder.sample(sys.time, {
      E: sys.energy(cfg.G, cfg.eps),
      bodies: sys.n,
      p: sys.momentum().mag
    });
  }

  function togglePause() {
    state.running = !state.running;
  }

  function stepOnce() {
    state.running = false;
    state.sys.step(cfg.integrator, cfg.dt, cfg.G, cfg.eps);
    const ev = state.sys.mergeCollisions();
    handleMerges(ev);
    if (state.sys.steps % cfg.recordEvery === 0) sampleMetrics();
    renderer.pushTrails(state.sys);
  }

  function setCfg(patch) {
    const geoChange = ('G' in patch && patch.G !== cfg.G) || ('eps' in patch && patch.eps !== cfg.eps);
    Object.assign(cfg, patch);
    if (geoChange && state.sys) {
      // изменилось определение энергии — база ΔE сбрасывается честно
      state.E0 = state.sys.energy(cfg.G, cfg.eps);
    }
    if ('createMode' in patch) {
      hint.textContent = patch.createMode
        ? 'Режим «Создать»: нажмите и растяните вектор скорости, отпустите — тело запустится (масса из слайдера)'
        : 'Перетаскивание — панорама · колесо/пинч — зум · переключите «Создать», чтобы запускать тела';
    }
  }

  function handleMerges(ev) {
    if (!ev.length) return;
    // неупругое слияние меняет энергию — база ΔE сбрасывается (отмечено в панели)
    state.E0 = state.sys.energy(cfg.G, cfg.eps);
    for (const e of ev) {
      state.lastMerges.push(e);
      uiApi.logMerge(e);
    }
    if (state.lastMerges.length > 200) state.lastMerges.splice(0, state.lastMerges.length - 200);
  }

  // ---------- Observatory v0.1: экспорт и контрольные точки ----------
  function download(text, name, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function exportRun() {
    const run = {
      lab: 'gravity',
      algoVersion: ALGO_VERSION,
      seed: state.seed,
      preset: state.preset,
      startedAt: state.startedAt,
      exportedAt: new Date().toISOString(),
      config: Object.assign({}, cfg),
      metrics: state.recorder.toJSON(),
      merges: state.lastMerges.slice(),
      finalState: state.sys.toJSON()
    };
    download(JSON.stringify(run), `n1kura-gravity-run-${Date.now()}.json`, 'application/json');
    uiApi.toast('Экспорт JSON выполнен');
  }

  function exportCSV() {
    download(state.recorder.toCSV(), `n1kura-gravity-metrics-${Date.now()}.csv`, 'text/csv');
    uiApi.toast('Экспорт CSV выполнен');
  }

  function saveCkpt() {
    try {
      const data = {
        v: 1, algoVersion: ALGO_VERSION, seed: state.seed, preset: state.preset,
        cfg: Object.assign({}, cfg),
        sys: state.sys.toJSON(),
        metrics: state.recorder.toJSON(),
        savedAt: new Date().toISOString()
      };
      localStorage.setItem(CKPT_KEY, JSON.stringify(data));
      uiApi.toast('Состояние сохранено');
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function loadCkpt() {
    try {
      const raw = localStorage.getItem(CKPT_KEY);
      if (!raw) { uiApi.toast('Сохранённых состояний нет'); return; }
      const data = JSON.parse(raw);
      if (data.v !== 1 || !data.sys || data.sys.format !== 'n1kura-nbody-1') {
        throw new Error('неверный формат контрольной точки');
      }
      Object.assign(cfg, data.cfg || {});
      state.sys = sim.NBodySystem.fromJSON(data.sys);
      state.recorder = core.MetricsRecorder.fromJSON(data.metrics || {});
      state.preset = data.preset || state.preset;
      state.seed = data.seed || state.seed;
      state.E0 = state.sys.energy(cfg.G, cfg.eps);
      state.startedAt = data.savedAt || new Date().toISOString();
      state.lastMerges = [];
      renderer.clearTrails();
      fitView(state.sys);
      uiApi.syncCfg(cfg);
      uiApi.setSeedInput(state.seed);
      uiApi.toast('Состояние восстановлено (t=' + state.sys.time.toFixed(1) + ')');
    } catch (e) {
      uiApi.toast('Ошибка восстановления: ' + e.message);
    }
  }

  // ---------- ввод ----------
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    state.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (state.pointers.size === 2) {
      const pts = Array.from(state.pointers.values());
      state.pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), zoom: renderer.cam.zoom };
      state.drag = null; state.pan = null;
      return;
    }
    const wpt = renderer.s2w(e.offsetX, e.offsetY);
    if (cfg.createMode) {
      state.drag = { x0: wpt.x, y0: wpt.y, x1: wpt.x, y1: wpt.y, mass: cfg.newMass };
    } else {
      state.pan = { sx: e.offsetX, sy: e.offsetY, cx: renderer.cam.x, cy: renderer.cam.y };
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (state.pointers.has(e.pointerId)) state.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (state.pinch && state.pointers.size === 2) {
      const pts = Array.from(state.pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (d > 1) renderer.cam.zoom = Math.max(0.05, Math.min(200, state.pinch.zoom * (d / state.pinch.d)));
      return;
    }
    if (state.drag) {
      const wpt = renderer.s2w(e.offsetX, e.offsetY);
      state.drag.x1 = wpt.x; state.drag.y1 = wpt.y;
    } else if (state.pan) {
      renderer.cam.x = state.pan.cx - (e.offsetX - state.pan.sx) / renderer.cam.zoom;
      renderer.cam.y = state.pan.cy - (e.offsetY - state.pan.sy) / renderer.cam.zoom;
    }
  });

  function endPointer(e) {
    state.pointers.delete(e.pointerId);
    if (state.pointers.size < 2) state.pinch = null;
    if (state.drag) {
      const d = state.drag;
      state.drag = null;
      const vx = (d.x0 - d.x1) * VF, vy = (d.y0 - d.y1) * VF;
      if (state.sys.n >= MAX_BODIES) {
        uiApi.toast('Достигнут лимит тел (' + MAX_BODIES + ') — добавление отклонено');
        return;
      }
      const mass = Number(d.mass) || 1;
      try {
        state.sys.addBody(mass, d.x0, d.y0, vx, vy, sim.presets.radForMass(mass));
        state.E0 = state.sys.energy(cfg.G, cfg.eps); // система изменилась пользователем
      } catch (err) {
        uiApi.toast('Тело не добавлено: ' + err.message);
      }
    }
    state.pan = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const before = renderer.s2w(e.offsetX, e.offsetY);
    const z = renderer.cam.zoom * Math.exp(-e.deltaY * 0.0012);
    renderer.cam.zoom = Math.max(0.05, Math.min(200, z));
    const after = renderer.s2w(e.offsetX, e.offsetY);
    renderer.cam.x += before.x - after.x;
    renderer.cam.y += before.y - after.y;
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.code === 'KeyR') reset();
  });

  window.addEventListener('resize', () => renderer.resize());

  window.addEventListener('error', (e) => {
    try { uiApi.toast('Ошибка: ' + (e.message || 'неизвестная')); } catch (_) {}
  });

  // ---------- цикл ----------
  let acc = 0;
  let lastT = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  let frames = 0, fpsT = lastT, stepsWindow = 0, spsT = lastT;

  function frame(now) {
    const dtReal = Math.min(100, now - lastT) / 1000;
    lastT = now;
    frames++;
    if (now - fpsT > 500) {
      state.stats.fps = Math.round((frames * 1000) / (now - fpsT));
      frames = 0; fpsT = now;
    }

    if (state.running) {
      acc += dtReal * 1000 * cfg.timeScale;
      const dtMs = cfg.dt * 1000;
      let steps = Math.floor(acc / dtMs);
      if (steps > 2400) { steps = 2400; acc = 0; } // предохранитель
      else acc -= steps * dtMs;
      for (let k = 0; k < steps; k++) {
        state.sys.step(cfg.integrator, cfg.dt, cfg.G, cfg.eps);
        handleMerges(state.sys.mergeCollisions());
        if (state.sys.steps % cfg.recordEvery === 0) sampleMetrics();
        stepsWindow++;
      }
      if (steps > 0) renderer.pushTrails(state.sys);
    }
    if (now - spsT > 500) {
      state.stats.sps = Math.round((stepsWindow * 1000) / (now - spsT));
      stepsWindow = 0; spsT = now;
    }

    renderer.draw(state.sys, {
      trails: cfg.trails, vectors: cfg.vectors, bary: cfg.bary,
      preview: state.drag
    });

    const E = state.sys.energy(cfg.G, cfg.eps);
    const dE = state.E0 !== 0 ? Math.abs((E - state.E0) / state.E0) : 0;
    uiApi.update(state, cfg, {
      n: state.sys.n,
      time: state.sys.time,
      E, dE,
      p: state.sys.momentum().mag,
      sps: state.stats.sps,
      fps: state.stats.fps
    }, now);

    requestAnimationFrame(frame);
  }

  // ---------- запуск ----------
  const uiApi = ui.init({
    reset,
    togglePause,
    stepOnce,
    setCfg,
    exportRun,
    exportCSV,
    saveCkpt,
    loadCkpt,
    selftest: () => sim.selftest.run()
  });

  function start() {
    renderer.resize();
    reset();
    uiApi.toast('GRAVITY LAB готова: ' + state.sys.n + ' тел, seed «' + state.seed + '»');
    requestAnimationFrame(frame);
  }

  start();
})();
