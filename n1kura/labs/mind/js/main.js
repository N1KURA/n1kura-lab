/* N1KURA LAB — EMERGENT MIND — main.js
 * Сборка лаборатории: абляции, Observatory v0.2, КТ, экспорт, масштаб просмотра. */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { sim, core, render, ui } = K;

  const ALGO_VERSION = '1.0.0-mvp';
  const CKPT_KEY = 'n1kura.mind.ckpt';

  const cfg = {
    seed: 'mind-001',
    speed: 2,
    agents: 200,
    signals: true,
    memSteps: 80,
    reactivity: 0.6,
    alpha: 0.2,
    epsilon: 0.1,
    gamma: 0.95,
    recordEvery: 10
  };

  const state = {
    running: true,
    world: null,
    swarm: null,
    rng: null,
    recorder: null,
    startedAt: new Date().toISOString(),
    stats: { fps: 0, sps: 0 },
    stepsWindow: 0
  };

  const canvas = document.getElementById('view');
  const renderer = new render.MindRenderer(canvas);
  const runStore = new core.RunStore('n1kura.runs.v1', 40);

  function build(seed) {
    const world = new sim.MindWorld(256, 256, seed, 2,
      { capBase: 60, capVar: 20, regen: 0.08 });
    const swarm = new sim.MindSwarm(world, swarmParams(seed));
    swarm.connect();
    return { world, swarm };
  }

  function swarmParams(seed) {
    return { agents: cfg.agents, signals: cfg.signals, memSteps: cfg.memSteps,
             reactivity: cfg.reactivity, alpha: cfg.alpha, epsilon: cfg.epsilon,
             gamma: cfg.gamma, seedStr: String(seed) + '::' + cfg.signals };
  }

  function reset(seed) {
    if (seed) cfg.seed = seed;
    const b = build(cfg.seed);
    state.world = b.world; state.swarm = b.swarm;
    state.rng = core.makeRng(String(cfg.seed) + '::steps');
    state.recorder = new core.MetricsRecorder(['collectRate', 'cooperation']);
    state.startedAt = new Date().toISOString();
    renderer.setSize(256, 256);
    applyViewSize();
    uiApi.setSeedInput(cfg.seed);
  }

  function setCfg(patch) {
    if ('speed' in patch) { cfg.speed = Math.max(1, Math.min(8, patch.speed)); return; }
    if ('agents' in patch) {
      cfg.agents = Math.max(10, Math.min(300, patch.agents | 0));
      state.swarm.setAgents(cfg.agents);
      return;
    }
    Object.assign(cfg, patch);
    if ('alpha' in patch || 'gamma' in patch || 'epsilon' in patch ||
        'reactivity' in patch || 'memSteps' in patch) {
      state.swarm.setParams(patch);
    }
    if ('signals' in patch) state.swarm.setParams({ signals: patch.signals });
  }

  function sampleMetrics() {
    state.recorder.sample(state.swarm.steps, {
      collectRate: state.swarm.collectRate(1000),
      cooperation: state.swarm.cooperation()
    });
  }

  function togglePause() { state.running = !state.running; }

  function stepOnce() {
    state.running = false;
    state.swarm.step(state.rng);
    if (state.swarm.steps % cfg.recordEvery === 0) sampleMetrics();
  }

  function removeSome() {
    const killed = state.swarm.removeFraction(0.3);
    uiApi.toast(`Потеря 30%: убрано ${killed} агентов, осталось ${state.swarm.agents.length}`);
  }

  function resetQ() {
    state.swarm.resetQ();
    uiApi.toast('Знания сброшены: базовый поиск начнётся заново');
  }

  // ---------- Observatory v0.2 ----------
  function saveRun() {
    try {
      const rec = runStore.saveRun({
        lab: 'mind',
        algoVersion: ALGO_VERSION,
        mode: cfg.signals ? 'signals' : 'no-signals',
        seed: cfg.seed,
        config: { agents: cfg.agents, signals: cfg.signals, memSteps: cfg.memSteps,
                  reactivity: cfg.reactivity, alpha: cfg.alpha, epsilon: cfg.epsilon,
                  gamma: cfg.gamma, recordEvery: cfg.recordEvery },
        metrics: state.recorder.toJSON()
      });
      uiApi.toast(rec ? 'Прогон сохранён (' + state.recorder.count() + ' точек)' : 'Хранилище переполнено');
      uiApi.renderRuns(runStore.listRuns('mind'));
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function deleteRun(id) {
    runStore.deleteRun(id);
    uiApi.renderRuns(runStore.listRuns('mind'));
  }

  function compare(ids, metric) {
    try {
      uiApi.showCompare(runStore.compare(ids, metric));
    } catch (e) {
      uiApi.toast('Сравнение: ' + e.message);
    }
  }

  function refreshRuns() {
    uiApi.renderRuns(runStore.listRuns('mind'));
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
      lab: 'mind', algoVersion: ALGO_VERSION, seed: cfg.seed,
      startedAt: state.startedAt, exportedAt: new Date().toISOString(),
      config: { agents: cfg.agents, signals: cfg.signals, memSteps: cfg.memSteps,
                reactivity: cfg.reactivity, alpha: cfg.alpha, epsilon: cfg.epsilon, gamma: cfg.gamma },
      metrics: state.recorder.toJSON(),
      finalState: state.swarm.serialize()
    };
    download(JSON.stringify(run), `n1kura-mind-run-${Date.now()}.json`, 'application/json');
    uiApi.toast('Экспорт JSON выполнен');
  }

  function exportCSV() {
    download(state.recorder.toCSV(), `n1kura-mind-metrics-${Date.now()}.csv`, 'text/csv');
    uiApi.toast('Экспорт CSV выполнен');
  }

  function saveCkpt() {
    try {
      localStorage.setItem(CKPT_KEY, JSON.stringify({
        v: 1, algoVersion: ALGO_VERSION, seed: cfg.seed,
        cfg: JSON.parse(JSON.stringify(cfg)),
        swarm: state.swarm.serialize(),
        savedAt: new Date().toISOString()
      }));
      uiApi.toast('Состояние сохранено (позиции и Q-таблицы точно)');
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function loadCkpt() {
    try {
      const raw = localStorage.getItem(CKPT_KEY);
      if (!raw) { uiApi.toast('Сохранённых состояний нет'); return; }
      const data = JSON.parse(raw);
      if (data.v !== 1 || !data.swarm || data.swarm.format !== 'n1kura-mind-1') {
        throw new Error('неверный формат контрольной точки');
      }
      Object.assign(cfg, data.cfg || {});
      state.swarm = sim.MindSwarm.deserialize(data.swarm, swarmParams(cfg.seed));
      state.world = state.swarm.world;
      state.rng = core.makeRng(String(cfg.seed) + '::ckpt-continue');
      state.recorder = new core.MetricsRecorder(['collectRate', 'cooperation']);
      renderer.setSize(256, 256);
      applyViewSize();
      uiApi.syncCfg(cfg);
      uiApi.setSeedInput(cfg.seed);
      uiApi.toast('Состояние восстановлено (шаг ' + state.swarm.steps + ')');
    } catch (e) {
      uiApi.toast('Ошибка восстановления: ' + e.message);
    }
  }

  // ---------- масштаб просмотра ----------
  const wrap = document.getElementById('canvasWrap');
  const zoomRange = document.getElementById('zoomRange');
  const zoomLabel = document.getElementById('zoomLabel');
  let viewZoom = 1;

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
      state.swarm.step(state.rng);
      if (state.swarm.steps % cfg.recordEvery === 0) sampleMetrics();
      state.stepsWindow++;
    }
    if (now - spsT > 500) {
      state.stats.sps = Math.round(state.stepsWindow * 1000 / (now - spsT));
      state.stepsWindow = 0; spsT = now;
    }
    renderer.draw(state.world, state.swarm, { net: true });
    const sw = state.swarm;
    uiApi.update(state, cfg, {
      n: sw.agents.length,
      collected: state.world.collected,
      rate: sw.collectRate(300),
      individual: sw.individualRate(1000),
      connectivity: sw.connectivity(),
      coop: sw.cooperation(),
      diversity: sw.policyDiversity(state.rng),
      bloomFruit: state.world.totalFruit().toFixed(0),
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

  const uiApi = ui.init({
    reset,
    togglePause,
    stepOnce,
    setCfg,
    removeSome,
    resetQ,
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
  uiApi.toast('EMERGENT MIND готова: ' + state.swarm.agents.length + ' агентов-учеников, seed «' + cfg.seed + '»');
  requestAnimationFrame(frame);
})();
