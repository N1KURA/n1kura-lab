/* N1KURA LAB — GENESIS ENGINE — ui/ui.js
 * Панель управления, монитор, график метрик, Observatory v0.2
 * (список прогонов, сравнение кривых, таблица отклонений). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.ui = g.N1KURA.ui || {};

  const $ = (id) => document.getElementById(id);
  const RUN_COLORS = ['#3ee6ff', '#ff6b9d', '#ffd166', '#3ef0a8', '#c792ea', '#ff9f6b'];

  function init(hooks) {
    // hooks: { setMode(mode), applyLifePreset(key), applyGsPreset(key), reset(seed?),
    //          togglePause(), stepOnce(), clearField(), setCfg(patch),
    //          saveRun(), refreshRuns(), deleteRun(id), compare(ids, metric),
    //          exportRun(), exportCSV(), saveCkpt(), loadCkpt(), selftest() }
    const refs = {
      panel: $('panel'), panelToggle: $('panelToggle'),
      statRun: $('statRun'), statFps: $('statFps'),
      modeLife: $('modeLife'), modeGs: $('modeGs'),
      presetsLife: $('presetsLife'), presetsGs: $('presetsGs'),
      seedInput: $('seedInput'), seedApply: $('seedApply'),
      btnPause: $('btnPause'), btnStep: $('btnStep'), btnReset: $('btnReset'), btnClear: $('btnClear'),
      speedRange: $('speedRange'), speedOut: $('speedOut'),
      resSel: $('resSel'),
      gsParams: $('gsParams'),
      fRange: $('fRange'), fOut: $('fOut'),
      kRange: $('kRange'), kOut: $('kOut'),
      duRange: $('duRange'), duOut: $('duOut'),
      dvRange: $('dvRange'), dvOut: $('dvOut'),
      brushSize: $('brushSize'), brushSizeOut: $('brushSizeOut'),
      brushMode: $('brushMode'),
      statGen: $('statGen'), statDensity: $('statDensity'), statActivity: $('statActivity'), statSps: $('statSps'), statClamps: $('statClamps'),
      chartWrap: $('chartWrap'), chartCv: $('chart'),
      btnRunSave: $('btnRunSave'), runsList: $('runsList'), runsEmpty: $('runsEmpty'),
      metricSel: $('metricSel'), btnCompare: $('btnCompare'),
      compareWrap: $('compareWrap'), compareCv: $('compareChart'), compareTable: $('compareTable'), compareNote: $('compareNote'),
      btnSelftest: $('btnSelftest'), selftestOut: $('selftestOut'),
      btnSave: $('btnSave'), btnLoad: $('btnLoad'),
      btnJson: $('btnJson'), btnCsv: $('btnCsv'),
      toast: $('toast')
    };

    // режимы
    refs.modeLife.addEventListener('click', () => hooks.setMode('life'));
    refs.modeGs.addEventListener('click', () => hooks.setMode('gs'));

    // пресеты
    refs.presetsLife.querySelectorAll('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => hooks.applyLifePreset(b.dataset.preset));
    });
    refs.presetsGs.querySelectorAll('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => hooks.applyGsPreset(b.dataset.preset));
    });

    refs.seedApply.addEventListener('click', () => hooks.reset(refs.seedInput.value.trim() || 'nikura-001'));
    refs.seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') hooks.reset(refs.seedInput.value.trim() || 'nikura-001');
    });

    refs.btnPause.addEventListener('click', () => hooks.togglePause());
    refs.btnStep.addEventListener('click', () => hooks.stepOnce());
    refs.btnReset.addEventListener('click', () => hooks.reset());
    refs.btnClear.addEventListener('click', () => hooks.clearField());

    refs.speedRange.addEventListener('input', () => {
      const v = Number(refs.speedRange.value);
      refs.speedOut.textContent = v;
      hooks.setCfg({ speed: v });
    });
    refs.resSel.addEventListener('change', () => hooks.setCfg({ res: Number(refs.resSel.value) }));

    // параметры Грея–Скотта
    const bindGs = (input, out, mul, key) => {
      input.addEventListener('input', () => {
        const v = Number(input.value) / mul;
        out.textContent = v.toFixed(mul === 1000 ? 4 : 3);
        hooks.setCfg({ gs: { [key]: v } });
      });
    };
    bindGs(refs.fRange, refs.fOut, 1000, 'f');
    bindGs(refs.kRange, refs.kOut, 1000, 'k');
    bindGs(refs.duRange, refs.duOut, 1000, 'Du');
    bindGs(refs.dvRange, refs.dvOut, 1000, 'Dv');

    refs.brushSize.addEventListener('input', () => {
      refs.brushSizeOut.textContent = refs.brushSize.value;
      hooks.setCfg({ brushSize: Number(refs.brushSize.value) });
    });
    refs.brushMode.addEventListener('change', () => {
      hooks.setCfg({ brushValue: refs.brushMode.value === 'draw' ? 1 : 0 });
    });

    // Observatory v0.2
    refs.btnRunSave.addEventListener('click', () => hooks.saveRun());
    refs.btnCompare.addEventListener('click', () => {
      const ids = Array.from(refs.runsList.querySelectorAll('input:checked')).map((c) => c.dataset.id);
      hooks.compare(ids, refs.metricSel.value);
    });
    refs.metricSel.addEventListener('change', () => {
      const ids = Array.from(refs.runsList.querySelectorAll('input:checked')).map((c) => c.dataset.id);
      if (ids.length >= 2) hooks.compare(ids, refs.metricSel.value);
    });
    refs.btnSelftest.addEventListener('click', () => showSelftest(hooks.selftest()));
    refs.btnSave.addEventListener('click', () => hooks.saveCkpt());
    refs.btnLoad.addEventListener('click', () => hooks.loadCkpt());
    refs.btnJson.addEventListener('click', () => hooks.exportRun());
    refs.btnCsv.addEventListener('click', () => hooks.exportCSV());

    refs.panelToggle.addEventListener('click', () => refs.panel.classList.toggle('open'));

    // график метрик
    let chart = null;
    if (typeof g.Chart !== 'undefined') {
      Chart.defaults.color = '#7f95aa';
      Chart.defaults.borderColor = 'rgba(127,149,170,0.15)';
      chart = new Chart(refs.chartCv.getContext('2d'), {
        type: 'line',
        data: { datasets: [
          { label: 'Плотность', data: [], borderColor: '#3ee6ff', borderWidth: 1.4, pointRadius: 0 },
          { label: 'Активность', data: [], borderColor: '#ff6b9d', borderWidth: 1.4, pointRadius: 0 }
        ] },
        options: {
          animation: false, responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { boxWidth: 10, font: { size: 10 } } } },
          scales: {
            x: { type: 'linear', ticks: { maxTicksLimit: 6, font: { size: 9 } } },
            y: { min: 0, ticks: { maxTicksLimit: 5, font: { size: 9 } } }
          }
        }
      });
    } else {
      refs.chartWrap.style.display = 'none';
    }

    // график сравнения
    let cmpChart = null;
    function showCompare(result) {
      refs.compareWrap.style.display = 'block';
      refs.compareNote.textContent = result.note || '';
      if (cmpChart) cmpChart.destroy();
      if (typeof g.Chart === 'undefined') return;
      cmpChart = new Chart(refs.compareCv.getContext('2d'), {
        type: 'line',
        data: { datasets: result.curves.map((c, i) => ({
          label: c.label, data: c.values.map((y, j) => ({ x: result.times[j], y })),
          borderColor: RUN_COLORS[i % RUN_COLORS.length], borderWidth: 1.5, pointRadius: 0
        })) },
        options: {
          animation: false, responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { boxWidth: 10, font: { size: 9 } } } },
          scales: {
            x: { type: 'linear', title: { display: true, text: 'поколение/шаг', font: { size: 9 } }, ticks: { maxTicksLimit: 6, font: { size: 9 } } },
            y: { ticks: { maxTicksLimit: 5, font: { size: 9 } } }
          }
        }
      });
      // таблица
      const rows = [`<tr><th>Прогон</th><th>Финал</th><th>Среднее*</th></tr>
        <tr><td colspan="3" class="dim">σ = ${result.sigma.toFixed(5)} · разброс σ/|среднее| = ${result.spread === null ? '—' : (result.spread * 100).toFixed(1)}%</td></tr>`];
      for (const s of result.stats) {
        rows.push(`<tr><td>${s.label}</td><td>${s.final.toFixed(4)}</td><td>${s.mean.toFixed(4)}</td></tr>`);
      }
      refs.compareTable.innerHTML = rows.join('');
    }

    function renderRuns(runs) {
      refs.runsList.innerHTML = '';
      refs.runsEmpty.style.display = runs.length ? 'none' : 'block';
      for (const r of runs) {
        const li = document.createElement('li');
        const date = new Date(r.savedAt);
        const hh = String(date.getHours()).padStart(2, '0');
        const mm = String(date.getMinutes()).padStart(2, '0');
        li.innerHTML = `<label class="runrow"><input type="checkbox" data-id="${r.id}">
          <span class="runlabel">${r.mode || r.lab} · seed <b>${r.seed}</b> · ${hh}:${mm} · ${r.metrics.times.length} точек</span>
          <button class="del" data-id="${r.id}" title="Удалить">×</button></label>`;
        li.querySelector('.del').addEventListener('click', () => hooks.deleteRun(r.id));
        refs.runsList.appendChild(li);
      }
    }

    function update(state, cfg, stats, now) {
      if (now - update._last > 250) {
        update._last = now;
        refs.statGen.textContent = stats.gen;
        refs.statDensity.textContent = stats.density.toFixed(4);
        refs.statActivity.textContent = stats.activity.toFixed(4);
        refs.statSps.textContent = stats.sps;
        refs.statClamps.textContent = Number.isFinite(stats.clamps) ? stats.clamps : '—';
        refs.statFps.textContent = stats.fps + ' FPS';
        if (state.running !== update._running) {
          update._running = state.running;
          refs.btnPause.textContent = state.running ? '⏸ Пауза' : '▶ Пуск';
          refs.statRun.textContent = state.running ? '● РАБОТАЕТ' : '❙❙ ПАУЗА';
          refs.statRun.style.color = state.running ? '#3ee6ff' : '#ffd166';
        }
      }
      if (now - update._lastChart > 1000 && state.recorder) {
        update._lastChart = now;
        if (chart) {
          const n = state.recorder.count();
          const stride = Math.max(1, Math.ceil(n / 240));
          const pack = (arr) => {
            const pts = [];
            for (let i = 0; i < n; i += stride) pts.push({ x: state.recorder.times[i], y: arr[i] });
            if ((n - 1) % stride !== 0) pts.push({ x: state.recorder.times[n - 1], y: arr[n - 1] });
            return pts;
          };
          chart.data.datasets[0].data = pack(state.recorder.series.density || []);
          chart.data.datasets[1].data = pack(state.recorder.series.activity || []);
          chart.update('none');
        }
      }
    }
    update._last = 0;
    update._lastChart = 0;

    function showSelftest(results) {
      refs.selftestOut.innerHTML = '';
      for (const r of results) {
        const li = document.createElement('li');
        li.className = r.pass ? 'pass' : 'fail';
        li.innerHTML = `<b>${r.pass ? '✓' : '✗'}</b> ${r.name}<span class="tdetail">${r.detail}</span>`;
        refs.selftestOut.appendChild(li);
      }
    }

    function toast(msg) {
      refs.toast.textContent = msg;
      refs.toast.classList.add('show');
      clearTimeout(toast._t);
      toast._t = setTimeout(() => refs.toast.classList.remove('show'), 2600);
    }

    function setModeUI(mode) {
      refs.modeLife.classList.toggle('active', mode === 'life');
      refs.modeGs.classList.toggle('active', mode === 'gs');
      refs.presetsLife.style.display = mode === 'life' ? 'flex' : 'none';
      refs.presetsGs.style.display = mode === 'gs' ? 'flex' : 'none';
      refs.gsParams.style.display = mode === 'gs' ? 'block' : 'none';
    }

    function syncCfg(cfg) {
      refs.seedInput.value = cfg.seed;
      refs.speedRange.value = cfg.mode === 'life' ? cfg.speedLife : cfg.speedGs;
      refs.speedOut.textContent = refs.speedRange.value;
      refs.resSel.value = String(cfg.res);
      refs.fRange.value = Math.round(cfg.gs.f * 1000); refs.fOut.textContent = cfg.gs.f.toFixed(4);
      refs.kRange.value = Math.round(cfg.gs.k * 1000); refs.kOut.textContent = cfg.gs.k.toFixed(4);
      refs.duRange.value = Math.round(cfg.gs.Du * 1000); refs.duOut.textContent = cfg.gs.Du.toFixed(4);
      refs.dvRange.value = Math.round(cfg.gs.Dv * 1000); refs.dvOut.textContent = cfg.gs.Dv.toFixed(4);
      refs.brushSize.value = cfg.brushSize; refs.brushSizeOut.textContent = cfg.brushSize;
      refs.brushMode.value = cfg.brushValue ? 'draw' : 'wipe';
      setModeUI(cfg.mode);
    }

    function setSeedInput(seed) { refs.seedInput.value = seed; }

    return { update, showSelftest, toast, renderRuns, showCompare, setModeUI, syncCfg, setSeedInput };
  }

  g.N1KURA.ui.init = init;
})();
