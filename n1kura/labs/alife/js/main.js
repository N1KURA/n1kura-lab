/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — main.js
 * Сборка лаборатории: сценарии климата, рычаги отбора (мутация, стоимость
 * движения), монитор генома, Observatory v0.2, контрольные точки, экспорт. */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { sim, core, render, ui } = K;
  const G = core.grid;

  const ALGO_VERSION = '1.0.0-mvp';
  const CKPT_KEY = 'n1kura.alife.ckpt';

  const cfg = {
    seed: 'nikura-001',
    speed: 2,          // шагов за кадр
    sigma: 0.08,
    moveCost: 1.0,
    recordEvery: 10
  };

  const state = {
    running: true,
    world: null,
    pop: null,
    rng: null,
    recorder: null,
    startedAt: new Date().toISOString(),
    stats: { fps: 0, sps: 0 },
    stepsWindow: 0
  };

  const canvas = document.getElementById('view');
  const renderer = new render.LifeRenderer(canvas);
  const runStore = new core.RunStore('n1kura.runs.v1', 40);

  function build(seed) {
    const world = new sim.LifeWorld(256, 256, seed);
    world.climate = 0.55;
    const pop = new sim.Population(world, { sigma: cfg.sigma, moveCost: cfg.moveCost });
    const rng = core.makeRng(String(seed) + '::alife');
    pop.spawnInitial(rng, 120);
    return { world, pop, rng };
  }

  function reset(seed) {
    if (seed) cfg.seed = seed;
    const b = build(cfg.seed);
    state.world = b.world; state.pop = b.pop; state.rng = b.rng;
    state.recorder = new core.MetricsRecorder(['population', 'species', 'meanAggression']);
    state.startedAt = new Date().toISOString();
    renderer.setSize(256, 256);
    applyViewSize();
    uiApi.setSeedInput(cfg.seed);
  }

  function setCfg(patch) {
    if ('speed' in patch) { cfg.speed = Math.max(1, Math.min(8, patch.speed)); return; }
    Object.assign(cfg, patch);
    if ('sigma' in patch || 'moveCost' in patch) {
      state.pop.setParams({ sigma: cfg.sigma, moveCost: cfg.moveCost });
    }
  }

  function setClimate(v) {
    state.world.climatePeriod = 0;
    state.world.setClimate(v);
  }

  function scenario(name) {
    const world = state.world;
    if (name === 'stable') {
      world.climatePeriod = 0;
      world.setClimate(0.55);
      uiApi.toast('Сценарий: стабильный климат (0.55)');
    } else if (name === 'cycles') {
      world.climatePeriod = 3000;
      uiApi.toast('Сценарий: циклы климата — период 3000 шагов');
    } else if (name === 'ice') {
      world.climatePeriod = 0;
      world.setClimate(0.15);
      uiApi.toast('Сценарий: оледенение — климат 0.15. Наблюдайте адаптацию или вымирание');
    } else if (name === 'asteroid') {
      world.devastate(0.05);
      uiApi.toast('☄ Удар: биомасса снижена до 5%. Смотрите на выживание и восстановление');
    }
  }

  function sampleMetrics() {
    const mg = state.pop.meanGenes();
    state.recorder.sample(state.pop.steps, {
      population: state.pop.organisms.length,
      species: state.pop.speciesCount(),
      meanAggression: state.pop.organisms.length ? mg[3] : NaN
    });
  }

  function togglePause() { state.running = !state.running; }

  function stepOnce() {
    state.running = false;
    state.world.step();
    state.pop.step(state.rng);
    if (state.pop.steps % cfg.recordEvery === 0) sampleMetrics();
  }

  // ---------- Observatory v0.2 ----------
  function saveRun() {
    try {
      const rec = runStore.saveRun({
        lab: 'alife',
        algoVersion: ALGO_VERSION,
        mode: '',
        seed: cfg.seed,
        config: { sigma: cfg.sigma, moveCost: cfg.moveCost,
                  climate: state.world.climate, climatePeriod: state.world.climatePeriod,
                  recordEvery: cfg.recordEvery },
        metrics: state.recorder.toJSON()
      });
      uiApi.toast(rec ? 'Прогон сохранён (' + state.recorder.count() + ' точек)' : 'Хранилище переполнено');
      uiApi.renderRuns(runStore.listRuns('alife'));
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function deleteRun(id) {
    runStore.deleteRun(id);
    uiApi.renderRuns(runStore.listRuns('alife'));
  }

  function compare(ids, metric) {
    try {
      uiApi.showCompare(runStore.compare(ids, metric));
    } catch (e) {
      uiApi.toast('Сравнение: ' + e.message);
    }
  }

  function refreshRuns() {
    uiApi.renderRuns(runStore.listRuns('alife'));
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
      lab: 'alife', algoVersion: ALGO_VERSION, seed: cfg.seed,
      startedAt: state.startedAt, exportedAt: new Date().toISOString(),
      config: { sigma: cfg.sigma, moveCost: cfg.moveCost,
                climate: state.world.climate, climatePeriod: state.world.climatePeriod },
      metrics: state.recorder.toJSON(),
      finalState: state.pop.serialize()
    };
    download(JSON.stringify(run), `n1kura-alife-run-${Date.now()}.json`, 'application/json');
    uiApi.toast('Экспорт JSON выполнен');
  }

  function exportCSV() {
    download(state.recorder.toCSV(), `n1kura-alife-metrics-${Date.now()}.csv`, 'text/csv');
    uiApi.toast('Экспорт CSV выполнен');
  }

  function saveCkpt() {
    try {
      localStorage.setItem(CKPT_KEY, JSON.stringify({
        v: 1, algoVersion: ALGO_VERSION, seed: cfg.seed,
        cfg: JSON.parse(JSON.stringify(cfg)),
        climatePeriod: state.world.climatePeriod,
        pop: state.pop.serialize(),
        savedAt: new Date().toISOString()
      }));
      uiApi.toast('Состояние сохранено (позиции точно, растения приближённо)');
    } catch (e) {
      uiApi.toast('Ошибка сохранения: ' + e.message);
    }
  }

  function loadCkpt() {
    try {
      const raw = localStorage.getItem(CKPT_KEY);
      if (!raw) { uiApi.toast('Сохранённых состояний нет'); return; }
      const data = JSON.parse(raw);
      if (data.v !== 1 || !data.pop || data.pop.format !== 'n1kura-alife-1') {
        throw new Error('неверный формат контрольной точки');
      }
      Object.assign(cfg, data.cfg || {});
      state.pop = sim.Population.deserialize(data.pop, { sigma: cfg.sigma, moveCost: cfg.moveCost });
      state.world = state.pop.world;
      state.world.climatePeriod = data.climatePeriod || 0;
      state.rng = core.makeRng(String(cfg.seed) + '::ckpt-continue');
      state.recorder = new core.MetricsRecorder(['population', 'species', 'meanAggression']);
      renderer.setSize(256, 256);
      applyViewSize();
      uiApi.syncCfg(cfg);
      uiApi.setSeedInput(cfg.seed);
      uiApi.toast('Состояние восстановлено (шаг ' + state.pop.steps + ')');
    } catch (e) {
      uiApi.toast('Ошибка восстановления: ' + e.message);
    }
  }

  // ---------- масштаб просмотра (как в Swarm/Genesis) ----------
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
      state.world.step();
      state.pop.step(state.rng);
      if (state.pop.steps % cfg.recordEvery === 0) sampleMetrics();
      state.stepsWindow++;
      if (state.pop.organisms.length === 0) {
        if (!frame._extinctShown) {
          frame._extinctShown = true;
          uiApi.toast('ПОЛНОЕ ВЫМИРАНИЕ на шаге ' + state.pop.steps + ' — нажмите «Сброс» для нового эксперимента');
          state.running = false;
        }
        break;
      }
    }
    if (now - spsT > 500) {
      state.stats.sps = Math.round(state.stepsWindow * 1000 / (now - spsT));
      state.stepsWindow = 0; spsT = now;
    }
    renderer.draw(state.world, state.pop);
    const pop = state.pop;
    uiApi.update(state, cfg, {
      pop: pop.organisms.length,
      species: pop.speciesCount(),
      births: pop.birthsRate(300),
      deaths: pop.deathsRate(300),
      diversity: pop.diversity(state.rng),
      lifespan: pop.meanLifespan(),
      biomass: state.world.biomass(),
      climate: state.world.climate,
      audit: pop.auditResidual(),
      genes: pop.organisms.length ? pop.meanGenes() : [0, 0, 0, 0],
      sps: state.stats.sps,
      fps: state.stats.fps
    }, now);
    requestAnimationFrame(frame);
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.code === 'KeyR') { frame._extinctShown = false; reset(); }
  });

  window.addEventListener('error', (ev) => {
    try { uiApi.toast('Ошибка: ' + (ev.message || 'неизвестная')); } catch (_) {}
  });

  const uiApi = ui.init({
    reset,
    togglePause,
    stepOnce,
    setCfg,
    setClimate,
    scenario,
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
  uiApi.toast('ARTIFICIAL LIFE 2.0 готова: 120 организмов, seed «' + cfg.seed + '»');
  requestAnimationFrame(frame);
})();
