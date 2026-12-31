/* N1KURA LAB — SWARM INTELLIGENCE — main.js
 * Сборка лаборатории: арены, параметры колонии, эксперимент «потеря агентов»,
 * запись метрик, Observatory v0.2, контрольные точки, экспорт. */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { sim, core, render, ui } = K;
  const G = core.grid;

  const ALGO_VERSION = '1.0.0-mvp';
  const CKPT_KEY = 'n1kura.swarm.ckpt';

  const cfg = {
    arena: 'forage',
    seed: 'nikura-001',
    speed: 2,           // шагов за кадр
    agents: 300,
    speedAnt: 1.6,
    evap: 0.02,
    deposit: 6,
    wander: 0.3,
    sensorDist: 7,
    recordEvery: 10
  };

  const state = {
    running: true,
    sim: null,          // {world, field, colony, rng}
    recorder: null,
    startedAt: new Date().toISOString(),
    stats: { fps: 0, sps: 0 },
    stepsWindow: 0
  };

  const canvas = document.getElementById('view');
  const renderer = new render.SwarmRenderer(canvas);
  const runStore = new core.RunStore('n1kura.runs.v1', 40);

  function colonyParams() {
    return {
      agents: cfg.agents,
      speed: cfg.speedAnt,
      sensorDist: cfg.sensorDist,
      deposit: cfg.deposit,
      wander: cfg.wander
    };
  }

  function build() {
    const bundle = sim.arenas.build(cfg.arena, cfg.seed, colonyParams());
    bundle.field.setParams({ evap: cfg.evap });
    return bundle;
  }

  function reset(seed) {
    if (seed) cfg.seed = seed;
    state.sim = build();
    state.recorder = new core.MetricsRecorder(['collected', 'shortShare']);
    state.startedAt = new Date().toISOString();
    renderer.setSize(sim.arenas.W, sim.arenas.H);
    applyViewSize();
    uiApi.setSeedInput(cfg.seed);
  }

  function setArena(name) {
    if (name !== 'forage' && name !== 'bridge') return;
    cfg.arena = name;
    reset();
    uiApi.syncCfg(cfg);
    uiApi.toast(name === 'bridge'
      ? 'Двойной мост: следите за долей короткой ветви'
      : 'Фуражировка: гнездо, 3 кластера еды, препятствия');
  }

  function setCfg(patch) {
    if ('speed' in patch) { cfg.speed = Math.max(1, Math.min(8, patch.speed)); return; }
    if ('agents' in patch) {
      cfg.agents = Math.max(10, Math.min(800, patch.agents | 0));
      applyAgents();
      return;
    }
    if ('evap' in patch) {
      cfg.evap = patch.evap;
      state.sim.field.setParams({ evap: cfg.evap });
      return;
    }
    Object.assign(cfg, patch);
    state.sim.colony.setParams(colonyParams());
  }

  /** Синхронизация численности со слайдером (детерминированно). */
  function applyAgents() {
    const c = state.sim.colony;
    const diff = cfg.agents - c.n;
    if (diff > 0) c.spawnInNest(diff, state.sim.rng);
    else if (diff < 0) c.removeFraction(-diff / c.n);
  }

  function sampleMetrics() {
    state.recorder.sample(state.sim.colony.steps, {
      collected: state.sim.colony.collected,
      shortShare: state.sim.colony.shortShare()
    });
  }

  function togglePause() { state.running = !state.running; }

  function stepOnce() {
    state.running = false;
    state.sim.colony.step(state.sim.rng);
    if (state.sim.colony.steps % cfg.recordEvery === 0) sampleMetrics();
  }

  function removeSome() {
    const killed = state.sim.colony.removeFraction(0.3);
    uiApi.toast(`Потеря 30%: убрано ${killed} агентов, осталось ${state.sim.colony.n}`);
  }

  // ---------- Observatory v0.2 ----------
  function saveRun() {
    try {
      const rec = runStore.saveRun({
        lab: 'swarm',
        algoVersion: ALGO_VERSION,
        mode: cfg.arena,
        seed: cfg.seed,
        config: { agents: cfg.agents, speedAnt: cfg.speedAnt, evap: cfg.evap,
                  deposit: cfg.deposit, wander: cfg.wander, sensorDist: cfg.sensorDist,
                  recordEvery: cfg.recordEvery },
        metrics: state.recorder.toJSON()
      });
      uiApi.toast(rec ? 'Прогон сохранён (' + state.recorder.count() + ' точек)' : 'Хранилище переполнено');
      uiApi.renderRuns(runStore.listRuns('swarm'));
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function deleteRun(id) {
    runStore.deleteRun(id);
    uiApi.renderRuns(runStore.listRuns('swarm'));
  }

  function compare(ids, metric) {
    try {
      uiApi.showCompare(runStore.compare(ids, metric));
    } catch (e) {
      uiApi.toast('Сравнение: ' + e.message);
    }
  }

  function refreshRuns() {
    uiApi.renderRuns(runStore.listRuns('swarm'));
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
      lab: 'swarm', algoVersion: ALGO_VERSION, mode: cfg.arena, seed: cfg.seed,
      startedAt: state.startedAt, exportedAt: new Date().toISOString(),
      config: { agents: cfg.agents, speedAnt: cfg.speedAnt, evap: cfg.evap,
                deposit: cfg.deposit, wander: cfg.wander, sensorDist: cfg.sensorDist },
      metrics: state.recorder.toJSON(),
      finalState: state.sim.colony.serialize()
    };
    download(JSON.stringify(run), `n1kura-swarm-run-${Date.now()}.json`, 'application/json');
    uiApi.toast('Экспорт JSON выполнен');
  }

  function exportCSV() {
    download(state.recorder.toCSV(), `n1kura-swarm-metrics-${Date.now()}.csv`, 'text/csv');
    uiApi.toast('Экспорт CSV выполнен');
  }

  // ---------- контрольные точки (приближённые поля, точные позиции) ----------
  function saveCkpt() {
    try {
      const foodB64 = G.fieldToBase64(new Uint16Array(state.sim.world.food.buffer,
        state.sim.world.food.byteOffset, state.sim.world.food.byteLength));
      localStorage.setItem(CKPT_KEY, JSON.stringify({
        v: 1, algoVersion: ALGO_VERSION, arena: cfg.arena, seed: cfg.seed,
        cfg: JSON.parse(JSON.stringify(cfg)),
        food: foodB64, foodTotal: state.sim.world.foodTotal,
        colony: state.sim.colony.serialize(),
        savedAt: new Date().toISOString()
      }));
      uiApi.toast('Состояние сохранено (поля приближённо, позиции точно)');
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function loadCkpt() {
    try {
      const raw = localStorage.getItem(CKPT_KEY);
      if (!raw) { uiApi.toast('Сохранённых состояний нет'); return; }
      const data = JSON.parse(raw);
      if (data.v !== 1 || !data.colony || data.colony.format !== 'n1kura-swarm-1') {
        throw new Error('неверный формат контрольной точки');
      }
      Object.assign(cfg, data.cfg || {});
      // арена пересоздаётся детерминированно (стены), еда восстанавливается из КТ
      const bundle = sim.arenas.build(data.arena, data.seed, colonyParams());
      const food = G.fieldFromBase64(data.food, Uint16Array);
      bundle.world.food.set(food);
      // пересчёт foodTotal после подмены сетки
      let total = 0;
      for (let i = 0; i < food.length; i++) total += food[i];
      bundle.world.foodTotal = total;
      bundle.field.setParams({ evap: cfg.evap });
      bundle.colony.branchZones = bundle.colony.branchZones; // зоны задаёт арена
      state.sim = bundle;
      state.sim.colony = sim.Colony.deserialize(data.colony, bundle.world, colonyParams());
      state.recorder = new core.MetricsRecorder(['collected', 'shortShare']);
      renderer.setSize(sim.arenas.W, sim.arenas.H);
      uiApi.syncCfg(cfg);
      uiApi.setSeedInput(cfg.seed);
      uiApi.toast('Состояние восстановлено (шаг ' + state.sim.colony.steps + ')');
    } catch (e) {
      uiApi.toast('Ошибка восстановления: ' + e.message);
    }
  }

  // ---------- цикл ----------
  let frames = 0, fpsT = performance.now(), spsT = fpsT;

  function frame(now) {
    frames++;
    if (now - fpsT > 500) {
      state.stats.fps = Math.round(frames * 1000 / (now - fpsT));
      frames = 0; fpsT = now;
    }
    const steps = state.running ? cfg.speed : 0;
    for (let k = 0; k < steps; k++) {
      state.sim.colony.step(state.sim.rng);
      if (state.sim.colony.steps % cfg.recordEvery === 0) sampleMetrics();
      state.stepsWindow++;
    }
    if (now - spsT > 500) {
      state.stats.sps = Math.round(state.stepsWindow * 1000 / (now - spsT));
      state.stepsWindow = 0; spsT = now;
    }
    renderer.draw(state.sim, {});
    const c = state.sim.colony;
    uiApi.update(state, cfg, {
      n: c.n,
      carrying: c.carryingFrac(),
      collected: c.collected,
      rate: c.collectRate(300),
      trip: c.meanTrip(),
      share: c.shortShare(),
      sps: state.stats.sps,
      fps: state.stats.fps
    }, now);
    requestAnimationFrame(frame);
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.code === 'KeyR') reset();
  });

  window.addEventListener('error', (ev) => {
    try { uiApi.toast('Ошибка: ' + (ev.message || 'неизвестная')); } catch (_) {}
  });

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

  const uiApi = ui.init({
    setArena,
    reset,
    togglePause,
    stepOnce,
    removeSome,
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

  reset();
  uiApi.syncCfg(cfg);
  refreshRuns();
  uiApi.toast('SWARM INTELLIGENCE готова: ' + state.sim.colony.n + ' агентов, seed «' + cfg.seed + '»');
  requestAnimationFrame(frame);
})();
