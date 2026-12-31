/* N1KURA LAB — PLANET FORGE — main.js
 * Сборка лаборатории: параметры → физика → генерация поверхности → THREE-сцена.
 * Планета — генератор, не временной ряд: Observatory-прогоны не применимы,
 * конфигурация и характеристики сохраняются экспортом JSON. */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { sim, core, render, ui } = K;

  const ALGO_VERSION = '1.0.0-mvp';
  const SEGMENTS = 96, ROWS = 48;

  const cfg = {
    seed: 'forge-001',
    name: 'Земля',
    mass: 1, radius: 1, lum: 1, dist: 1, starMass: 1,
    albedo: 0.3, pressure: 1,
    atm: { n2: 0.77, o2: 0.21, co2: 0.0004, h2o: 0.01, ch4: 0 },
    water: 0.7, seaLevel: 0.05, tilt: 23.4, rotation: 24,
    rings: false, moon: false,
    dust: 0,
    spin: true, showAtmo: true
  };

  const state = {
    running: true,
    computed: null,
    lastBuildAt: 0,
    rebuildTimer: null,
    asteroidFrame: 0,
    stats: { fps: 0, sps: 0 }
  };

  const canvas = document.getElementById('view');
  const renderer = new render.PlanetRenderer(canvas);

  // ---------- пересчёт и перестройка ----------
  function rebuildNow() {
    state.computed = sim.physics.compute(cfg);
    const gen = sim.surface.generate(SEGMENTS, ROWS, cfg.seed + '::' + cfg.name, {
      TlocalFn: (lat) => sim.physics.localT(state.computed.Ts, lat),
      seaLevel: cfg.seaLevel, water: cfg.water, iceThresholdK: 250
    });
    gen.indices = sim.surface.buildIndices(SEGMENTS, ROWS);
    renderer.setPlanet(gen, cfg);
    const report = sim.physics.habitabilityReport(cfg, state.computed);
    uiApi.showReport(report);
    uiApi.syncCfg(cfg);
    uiApi.setSeedInput(cfg.seed);
  }

  function scheduleRebuild() {
    clearTimeout(state.rebuildTimer);
    state.rebuildTimer = setTimeout(rebuildNow, 160); // дебаунс слайдеров
  }

  function reset(seed) {
    if (seed) cfg.seed = seed;
    cfg.name = 'Настройка (' + cfg.seed + ')';
    cfg.dust = 0;
    rebuildNow();
  }

  function applyPreset(key) {
    if (key === 'random') {
      Object.assign(cfg, sim.planets.randomPlanet(cfg.seed + '-' + Math.floor(Date.now() / 1000)));
    } else {
      const p = sim.planets.PRESETS[key];
      if (!p) return;
      Object.assign(cfg, JSON.parse(JSON.stringify(p)));
    }
    cfg.dust = 0;
    rebuildNow();
    uiApi.toast('Пресет: ' + cfg.name);
  }

  function setCfg(patch) {
    if ('speed' in patch) return;
    if ('spin' in patch) { cfg.spin = patch.spin; return; }
    if ('showAtmo' in patch) { cfg.showAtmo = patch.showAtmo; if (renderer.atmoMesh) renderer.atmoMesh.visible = patch.showAtmo; return; }
    if ('rings' in patch) { cfg.rings = patch.rings; scheduleRebuild(); return; }
    if ('atmN2' in patch) cfg.atm.n2 = patch.atmN2;
    if ('atmO2' in patch) cfg.atm.o2 = patch.atmO2;
    if ('atmCO2' in patch) cfg.atm.co2 = patch.atmCO2;
    if ('atmH2O' in patch) cfg.atm.h2o = patch.atmH2O;
    if ('atmCH4' in patch) cfg.atm.ch4 = patch.atmCH4;
    const geoKeys = ['mass', 'radius', 'lum', 'dist', 'starMass', 'albedo', 'pressure',
                     'water', 'seaLevel', 'tilt', 'rotation'];
    let geoChanged = false;
    for (const k of geoKeys) if (k in patch) { cfg[k] = patch[k]; geoChanged = true; }
    if (geoChanged || patch.atmN2 !== undefined || patch.atmO2 !== undefined ||
        patch.atmCO2 !== undefined || patch.atmH2O !== undefined || patch.atmCH4 !== undefined) {
      cfg.name = 'Настройка';
      state.fractionsChanged = true;
      scheduleRebuild();
    }
  }

  function setClimate(v) { cfg.climate = v; }

  function asteroid() {
    cfg.dust = 0.15; // альбедо +0.15: «ядерная зима» после удара
    state.asteroidFrame = 2400; // пыль оседает ~2400 кадров
    rebuildNow();
    uiApi.toast('☄ Удар: пыль в атмосфере (альбедо +0.15) — температура падает, пыль оседает ~30 с');
  }

  function togglePause() {
    state.running = !state.running;
  }

  function stepOnce() { state.running = false; }

  // ---------- Observatory: экспорт конфигурации (генератор, не временной ряд) ----------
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
      lab: 'planet', algoVersion: ALGO_VERSION, seed: cfg.seed,
      exportedAt: new Date().toISOString(),
      config: JSON.parse(JSON.stringify(cfg)),
      computed: {
        g: state.computed.g, Teq: state.computed.Teq, Ts: state.computed.Ts,
        year: state.computed.year, day: state.computed.day,
        Tpole: state.computed.Tpole, zones: state.computed.zones
      },
      report: sim.physics.habitabilityReport(cfg, state.computed)
    };
    download(JSON.stringify(run), `n1kura-planet-${cfg.seed}-${Date.now()}.json`, 'application/json');
    uiApi.toast('Экспорт JSON выполнен');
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
    renderer.resize();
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

  // ---------- орбитальная камера: drag — вращение, колесо — зум ----------
  let dragging = false, lastX = 0, lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    renderer.camTheta -= (e.clientX - lastX) * 0.008;
    renderer.camPhi = Math.max(0.15, Math.min(Math.PI - 0.15, renderer.camPhi - (e.clientY - lastY) * 0.008));
    lastX = e.clientX; lastY = e.clientY;
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(viewZoom * Math.exp(-e.deltaY * 0.001));
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.code === 'KeyR') reset(cfg.seed);
  });

  window.addEventListener('error', (ev) => {
    try { uiApi.toast('Ошибка: ' + (ev.message || 'неизвестная')); } catch (_) {}
  });

  // ---------- цикл ----------
  let frames = 0, fpsT = performance.now();

  function frame(now) {
    frames++;
    if (now - fpsT > 500) {
      state.stats.fps = Math.round(frames * 1000 / (now - fpsT));
      frames = 0; fpsT = now;
    }
    // пыль оседает: альбедо-надбавка затухает
    if (state.asteroidFrame > 0) {
      state.asteroidFrame--;
      if (state.asteroidFrame % 240 === 0) {
        cfg.dust = Math.max(0, cfg.dust * 0.82);
        rebuildNow();
        if (state.asteroidFrame <= 0) uiApi.toast('Пыль осела — климат восстановлен');
      }
    }
    renderer.frame(state.running && cfg.spin !== false);
    const c = state.computed;
    uiApi.update(state, cfg, {
      g: c.g, Teq: c.Teq, Ts: c.Ts, Tequator: c.Tequator, Tpole: c.Tpole,
      year: c.year, day: c.day, fractions: c.zones,
      fps: state.stats.fps
    }, now);
    requestAnimationFrame(frame);
  }

  const uiApi = ui.init({
    reset,
    togglePause,
    stepOnce,
    setCfg,
    setClimate,
    applyPreset,
    asteroid,
    exportRun,
    selftest: () => sim.selftest.run()
  });

  // самотест доступен в панели
  document.getElementById('btnSelftest').addEventListener('click', () => {
    const results = sim.selftest.run();
    const list = document.getElementById('selftestOut');
    list.innerHTML = '';
    for (const r of results) {
      const li = document.createElement('li');
      li.className = r.pass ? 'pass' : 'fail';
      li.innerHTML = `<b>${r.pass ? '✓' : '✗'}</b> ${r.name}<span class="tdetail">${r.detail}</span>`;
      list.appendChild(li);
    }
  });

  applyViewSize();
  reset(cfg.seed);
  uiApi.toast('PLANET FORGE готова: Земля-калибровка, seed «' + cfg.seed + '»');
  requestAnimationFrame(frame);
})();
