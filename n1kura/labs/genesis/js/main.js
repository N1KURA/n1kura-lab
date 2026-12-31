/* N1KURA LAB — GENESIS ENGINE — main.js
 * Сборка лаборатории: два движка (Life / Gray-Scott), кисть, цикл
 * с фиксированной каденцией записи метрик, Observatory v0.2 (прогоны,
 * сравнение), контрольные точки, экспорт. */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { sim, core, render, ui } = K;
  const G = core.grid;

  const ALGO_VERSION = '1.0.0-mvp';
  const CKPT_KEY = 'n1kura.genesis.ckpt';
  const MAX_STEPS_FRAME = { life: 16, gs: 10 };

  const cfg = {
    mode: 'life',
    seed: 'nikura-001',
    res: 256,
    speedLife: 4,
    speedGs: 2,
    lifePreset: 'soup',
    gsPreset: 'coral',
    gs: { Du: 0.2097, Dv: 0.105, f: 0.0545, k: 0.062, dt: 1 },
    brushSize: 3,
    brushValue: 1,
    recordEvery: 10
  };

  const state = {
    running: true,
    sim: null,
    recorder: null,
    startedAt: new Date().toISOString(),
    stats: { fps: 0, sps: 0 },
    stepsWindow: 0
  };

  const canvas = document.getElementById('view');
  const renderer = new render.Renderer(canvas);
  const runStore = new core.RunStore('n1kura.runs.v1', 40);

  // ---------- построение симуляции ----------
  function buildSim() {
    const rng = core.makeRng(String(cfg.seed) + '::' + cfg.mode);
    let s;
    if (cfg.mode === 'life') {
      s = new sim.LifeSim(cfg.res, cfg.res);
      applyLifePreset(s, cfg.lifePreset, rng);
    } else {
      s = new sim.GrayScottSim(cfg.res, cfg.res, cfg.gs);
      s.seedRandom(rng, 6);
    }
    return s;
  }

  function applyLifePreset(s, key, rng) {
    if (key === 'soup') {
      s.randomize(rng, 0.28);
    } else {
      s.clear();
      const cells = sim.patterns[key];
      if (!cells) throw new Error('Неизвестный паттерн: ' + key);
      const c = Math.floor(cfg.res / 2) - 6;
      s.stamp(cells.cells || cells, c, c);
    }
  }

  function reset(seed) {
    if (seed) cfg.seed = seed;
    state.sim = buildSim();
    state.recorder = new core.MetricsRecorder(['density', 'activity']);
    state.startedAt = new Date().toISOString();
    renderer.setSize(cfg.res, cfg.res);
    applyViewSize();
    uiApi.setSeedInput(cfg.seed);
  }

  function setMode(mode) {
    if (mode !== 'life' && mode !== 'gs') return;
    cfg.mode = mode;
    reset();
    uiApi.setModeUI(mode);
    uiApi.syncCfg(cfg);
    uiApi.toast(mode === 'life' ? 'Движок: Game of Life' : 'Движок: Gray-Scott');
  }

  function applyLifePresetByName(key) {
    cfg.mode = 'life';
    cfg.lifePreset = key;
    reset();
    uiApi.setModeUI('life');
    uiApi.toast('Паттерн: ' + key);
  }

  function applyGsPresetByName(key) {
    const p = sim.GrayScottSim.PRESETS[key];
    if (!p) return;
    cfg.mode = 'gs';
    cfg.gsPreset = key;
    Object.assign(cfg.gs, p);
    reset();
    uiApi.setModeUI('gs');
    uiApi.syncCfg(cfg);
    uiApi.toast('Gray-Scott: ' + key + ` (f=${p.f}, k=${p.k})`);
  }

  function setCfg(patch) {
    if ('speed' in patch) {
      // слайдер скорости действует на активный движок
      if (cfg.mode === 'life') cfg.speedLife = Math.max(1, Math.min(16, patch.speed));
      else cfg.speedGs = Math.max(1, Math.min(16, patch.speed));
      return;
    }
    if (patch.gs) {
      Object.assign(cfg.gs, patch.gs);
      if (state.sim && cfg.mode === 'gs') {
        try { state.sim.setParams(patch.gs); } catch (e) { uiApi.toast(e.message); }
      }
      return;
    }
    if ('res' in patch) {
      cfg.res = Math.max(64, Math.min(512, patch.res | 0));
      reset();
      return;
    }
    Object.assign(cfg, patch);
  }

  function sampleMetrics() {
    const s = state.sim;
    if (cfg.mode === 'life') {
      state.recorder.sample(s.gen, { density: s.density(), activity: s.activity() });
    } else {
      state.recorder.sample(s.steps, { density: s.activeFraction(0.3), activity: s.changed });
    }
  }

  function togglePause() { state.running = !state.running; }

  function stepOnce() {
    state.running = false;
    state.sim.step();
    if (state.sim.steps % cfg.recordEvery === 0 || cfg.mode === 'life') sampleMetrics();
  }

  function clearField() {
    state.sim.clear();
    state.recorder.clear();
    uiApi.toast('Поле очищено — рисуйте кистью');
  }

  // ---------- Observatory v0.2 ----------
  function saveRun() {
    try {
      const rec = runStore.saveRun({
        lab: 'genesis',
        algoVersion: ALGO_VERSION,
        mode: cfg.mode,
        seed: cfg.seed,
        config: { res: cfg.res, gs: Object.assign({}, cfg.gs),
                  lifePreset: cfg.lifePreset, recordEvery: cfg.recordEvery },
        metrics: state.recorder.toJSON()
      });
      uiApi.toast(rec ? 'Прогон сохранён (' + state.recorder.count() + ' точек)' : 'Хранилище переполнено');
      uiApi.renderRuns(runStore.listRuns('genesis'));
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function deleteRun(id) {
    runStore.deleteRun(id);
    uiApi.renderRuns(runStore.listRuns('genesis'));
  }

  function compare(ids, metric) {
    try {
      const result = runStore.compare(ids, metric);
      uiApi.showCompare(result);
    } catch (e) {
      uiApi.toast('Сравнение: ' + e.message);
    }
  }

  function refreshRuns() {
    uiApi.renderRuns(runStore.listRuns('genesis'));
  }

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
      lab: 'genesis', algoVersion: ALGO_VERSION, mode: cfg.mode, seed: cfg.seed,
      startedAt: state.startedAt, exportedAt: new Date().toISOString(),
      config: { res: cfg.res, gs: Object.assign({}, cfg.gs), lifePreset: cfg.lifePreset },
      metrics: state.recorder.toJSON(),
      finalState: state.sim.serialize()
    };
    download(JSON.stringify(run), `n1kura-genesis-run-${Date.now()}.json`, 'application/json');
    uiApi.toast('Экспорт JSON выполнен');
  }

  function exportCSV() {
    download(state.recorder.toCSV(), `n1kura-genesis-metrics-${Date.now()}.csv`, 'text/csv');
    uiApi.toast('Экспорт CSV выполнен');
  }

  function saveCkpt() {
    try {
      localStorage.setItem(CKPT_KEY, JSON.stringify({
        v: 1, algoVersion: ALGO_VERSION, cfg: JSON.parse(JSON.stringify(cfg)),
        sim: state.sim.serialize(), savedAt: new Date().toISOString()
      }));
      uiApi.toast('Состояние сохранено' + (cfg.mode === 'gs' ? ' (GS — приближённо, квантование 8 бит)' : ''));
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function loadCkpt() {
    try {
      const raw = localStorage.getItem(CKPT_KEY);
      if (!raw) { uiApi.toast('Сохранённых состояний нет'); return; }
      const data = JSON.parse(raw);
      if (data.v !== 1 || !data.sim || !data.sim.format) throw new Error('неверный формат');
      Object.assign(cfg, data.cfg || {});
      if (data.sim.format === 'n1kura-life-1') {
        state.sim = sim.LifeSim.deserialize(data.sim);
        cfg.mode = 'life';
      } else if (data.sim.format === 'n1kura-grayscott-1') {
        state.sim = sim.GrayScottSim.deserialize(data.sim);
        cfg.mode = 'gs';
      } else {
        throw new Error('неизвестный формат состояния');
      }
      state.recorder = new core.MetricsRecorder(['density', 'activity']);
      renderer.setSize(state.sim.w, state.sim.h);
      uiApi.setModeUI(cfg.mode);
      uiApi.syncCfg(cfg);
      uiApi.toast('Состояние восстановлено (шаг ' + (state.sim.gen ?? state.sim.steps) + ')');
    } catch (e) {
      uiApi.toast('Ошибка восстановления: ' + e.message);
    }
  }

  // ---------- кисть ----------
  function gridCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const gx = ((e.clientX - rect.left) / rect.width) * state.sim.w;
    const gy = ((e.clientY - rect.top) / rect.height) * state.sim.h;
    return { gx: Math.floor(gx), gy: Math.floor(gy) };
  }

  function paint(e) {
    const { gx, gy } = gridCoords(e);
    if (gx < 0 || gy < 0 || gx >= state.sim.w || gy >= state.sim.h) return;
    state.sim.brush(gx, gy, cfg.brushSize, cfg.brushValue);
  }

  let painting = false;
  canvas.addEventListener('pointerdown', (e) => {
    painting = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    paint(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (painting) paint(e); });
  const stopPaint = () => { painting = false; };
  canvas.addEventListener('pointerup', stopPaint);
  canvas.addEventListener('pointercancel', stopPaint);

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.code === 'KeyR') reset();
    if (e.code === 'KeyC') clearField();
  });

  window.addEventListener('resize', () => { /* канвас масштабируется через CSS */ });

  window.addEventListener('error', (ev) => {
    try { uiApi.toast('Ошибка: ' + (ev.message || 'неизвестная')); } catch (_) {}
  });

  // ---------- цикл ----------
  let frames = 0, fpsT = performance.now(), spsT = fpsT;

  function frame(now) {
    frames++;
    if (now - fpsT > 500) {
      state.stats.fps = Math.round(frames * 1000 / (now - fpsT));
      frames = 0; fpsT = now;
    }
    const speed = cfg.mode === 'life' ? cfg.speedLife : cfg.speedGs;
    const cap = MAX_STEPS_FRAME[cfg.mode];
    const steps = state.running ? Math.min(speed, cap) : 0;
    for (let k = 0; k < steps; k++) {
      state.sim.step();
      if (state.sim.clampHits > (frame._lastClamp ?? 0)) {
        uiApi.toast('⚠ Численный предохранитель Gray-Scott сработал — параметры вне области устойчивости (см. «Модель»)');
        frame._lastClamp = state.sim.clampHits;
      }
      if (state.sim.steps % cfg.recordEvery === 0) sampleMetrics();
      state.stepsWindow++;
    }
    if (now - spsT > 500) {
      state.stats.sps = Math.round(state.stepsWindow * 1000 / (now - spsT));
      state.stepsWindow = 0; spsT = now;
    }
    renderer.draw(state.sim, cfg.mode);
    const isLife = cfg.mode === 'life';
    uiApi.update(state, cfg, {
      gen: isLife ? state.sim.gen : state.sim.steps,
      density: isLife ? state.sim.density() : state.sim.activeFraction(0.3),
      activity: isLife ? state.sim.activity() : state.sim.changed,
      clamps: isLife ? NaN : state.sim.clampHits,
      sps: state.stats.sps,
      fps: state.stats.fps
    }, now);
    requestAnimationFrame(frame);
  }

  // ---------- масштаб просмотра: авто-подгон, зум, полный экран ----------
  const wrap = document.getElementById('canvasWrap');
  const zoomRange = document.getElementById('zoomRange');
  const zoomLabel = document.getElementById('zoomLabel');
  let viewZoom = 1;

  /** Канвас растягивается на всю сцену (×зум), пиксели остаются чёткими. */
  function applyViewSize() {
    if (!wrap) return;
    const fit = Math.max(96, Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight) - 16));
    const size = Math.round(fit * viewZoom);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    if (zoomLabel) zoomLabel.textContent = '×' + (Math.round(viewZoom * 100) / 100);
  }

  function setZoom(z) {
    viewZoom = Math.max(0.5, Math.min(4, z));
    if (zoomRange) zoomRange.value = String(Math.round(viewZoom * 100));
    applyViewSize();
  }

  if (zoomRange) zoomRange.addEventListener('input', () => setZoom(Number(zoomRange.value) / 100));
  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomFullBtn = document.getElementById('zoomFullBtn');
  if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => setZoom(viewZoom - 0.25));
  if (zoomInBtn) zoomInBtn.addEventListener('click', () => setZoom(viewZoom + 0.25));
  if (zoomFullBtn) zoomFullBtn.addEventListener('click', () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
    } catch (_) {}
  });
  document.addEventListener('fullscreenchange', () => setTimeout(applyViewSize, 80));
  window.addEventListener('resize', applyViewSize);

  // ---------- запуск ----------
  const uiApi = ui.init({
    setMode,
    applyLifePreset: applyLifePresetByName,
    applyGsPreset: applyGsPresetByName,
    reset,
    togglePause,
    stepOnce,
    clearField,
    setCfg,
    saveRun,
    refreshRuns,
    deleteRun,
    compare,
    exportRun,
    exportCSV,
    saveCkpt,
    loadCkpt,
    selftest: () => sim.selftest.run()
  });

  renderer.setSize(cfg.res, cfg.res);
  reset();
  uiApi.syncCfg(cfg);
  refreshRuns();
  uiApi.toast('GENESIS ENGINE готова: Life 256², seed «' + cfg.seed + '»');
  requestAnimationFrame(frame);
})();
