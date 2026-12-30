/* N1KURA LAB — GRAVITY LAB — ui/ui.js
 * Привязка панели управления, монитора, графика (Chart.js), самотеста,
 * экспорта и журнала событий. Логика остаётся в main.js/sim — здесь только DOM. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.ui = g.N1KURA.ui || {};

  const $ = (id) => document.getElementById(id);

  function init(hooks) {
    // hooks: { reset(preset?, seed?), togglePause(), stepOnce(), setCfg(patch),
    //          exportRun(), exportCSV(), saveCkpt(), loadCkpt(), selftest() }
    const refs = {
      panel: $('panel'), panelToggle: $('panelToggle'),
      statRun: $('statRun'), statFps: $('statFps'),
      seedInput: $('seedInput'), seedApply: $('seedApply'),
      btnPause: $('btnPause'), btnStep: $('btnStep'), btnReset: $('btnReset'),
      integSel: $('integSel'),
      dtRange: $('dtRange'), dtOut: $('dtOut'),
      gRange: $('gRange'), gOut: $('gOut'),
      epsRange: $('epsRange'), epsOut: $('epsOut'),
      tsRange: $('tsRange'), tsOut: $('tsOut'),
      createMode: $('createMode'),
      massRange: $('massRange'), massOut: $('massOut'),
      cbTrails: $('cbTrails'), cbVectors: $('cbVectors'), cbBary: $('cbBary'),
      statBodies: $('statBodies'), statTime: $('statTime'), statE: $('statE'),
      statDE: $('statDE'), statP: $('statP'), statSps: $('statSps'),
      btnSelftest: $('btnSelftest'), selftestOut: $('selftestOut'),
      btnSave: $('btnSave'), btnLoad: $('btnLoad'),
      btnJson: $('btnJson'), btnCsv: $('btnCsv'),
      eventLog: $('eventLog'), chartCv: $('chart'), chartWrap: $('chartWrap'),
      toast: $('toast')
    };

    // пресеты
    document.querySelectorAll('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => hooks.reset(b.dataset.preset, null));
    });
    refs.seedApply.addEventListener('click', () => {
      hooks.reset(null, refs.seedInput.value.trim() || 'nikura-001');
    });
    refs.seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') hooks.reset(null, refs.seedInput.value.trim() || 'nikura-001');
    });

    // управление
    refs.btnPause.addEventListener('click', () => hooks.togglePause());
    refs.btnStep.addEventListener('click', () => hooks.stepOnce());
    refs.btnReset.addEventListener('click', () => hooks.reset());

    refs.integSel.addEventListener('change', () => hooks.setCfg({ integrator: refs.integSel.value }));

    const bindRange = (input, out, toValue, toText, patch) => {
      const apply = () => {
        const v = toValue(Number(input.value));
        out.textContent = toText(v);
        hooks.setCfg(patch(v));
      };
      input.addEventListener('input', apply);
    };
    bindRange(refs.dtRange, refs.dtOut, (v) => v / 1000, (v) => v.toFixed(3), (v) => ({ dt: v }));
    bindRange(refs.gRange, refs.gOut, (v) => v / 100, (v) => v.toFixed(2), (v) => ({ G: v }));
    bindRange(refs.epsRange, refs.epsOut, (v) => v / 10, (v) => v.toFixed(1), (v) => ({ eps: v }));
    bindRange(refs.tsRange, refs.tsOut, (v) => v / 100, (v) => v.toFixed(2) + '×', (v) => ({ timeScale: v }));
    // масса: логарифмическая шкала 1..10^4
    bindRange(refs.massRange, refs.massOut,
      (v) => Math.round(Math.pow(10, v / 100)),
      (v) => (v >= 1000 ? v.toExponential(1) : String(v)),
      (v) => ({ newMass: v }));

    refs.createMode.addEventListener('change', () => hooks.setCfg({ createMode: refs.createMode.checked }));
    refs.cbTrails.addEventListener('change', () => hooks.setCfg({ trails: refs.cbTrails.checked }));
    refs.cbVectors.addEventListener('change', () => hooks.setCfg({ vectors: refs.cbVectors.checked }));
    refs.cbBary.addEventListener('change', () => hooks.setCfg({ bary: refs.cbBary.checked }));

    // Observatory v0.1
    refs.btnSelftest.addEventListener('click', () => {
      const res = hooks.selftest();
      showSelftest(res);
    });
    refs.btnSave.addEventListener('click', () => hooks.saveCkpt());
    refs.btnLoad.addEventListener('click', () => hooks.loadCkpt());
    refs.btnJson.addEventListener('click', () => hooks.exportRun());
    refs.btnCsv.addEventListener('click', () => hooks.exportCSV());

    refs.panelToggle.addEventListener('click', () => refs.panel.classList.toggle('open'));

    // график (Chart.js; при отсутствии библиотеки панель скрывается)
    let chart = null;
    if (typeof g.Chart !== 'undefined') {
      Chart.defaults.color = '#7f95aa';
      Chart.defaults.borderColor = 'rgba(127,149,170,0.15)';
      chart = new Chart(refs.chartCv.getContext('2d'), {
        type: 'line',
        data: {
          datasets: [
            { label: 'E (энергия)', data: [], borderColor: '#3ee6ff', borderWidth: 1.4, pointRadius: 0, yAxisID: 'yE', tension: 0 },
            { label: 'N (тел)', data: [], borderColor: '#ff6b9d', borderWidth: 1.4, pointRadius: 0, yAxisID: 'yN', tension: 0, stepped: true },
            { label: '|p|', data: [], borderColor: '#ffd166', borderWidth: 1.2, pointRadius: 0, yAxisID: 'yN', tension: 0 }
          ]
        },
        options: {
          animation: false, responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'nearest', intersect: false },
          plugins: { legend: { labels: { boxWidth: 10, font: { size: 10 } } } },
          scales: {
            x: { type: 'linear', ticks: { maxTicksLimit: 6, font: { size: 9 } } },
            yE: { position: 'left', ticks: { maxTicksLimit: 5, font: { size: 9 } } },
            yN: { position: 'right', grid: { display: false }, ticks: { maxTicksLimit: 5, font: { size: 9 } } }
          }
        }
      });
    } else {
      refs.chartWrap.style.display = 'none';
    }

    function updateChart(recorder) {
      if (!chart) return;
      const n = recorder.count();
      if (!n) { chart.data.datasets.forEach((d) => { d.data = []; }); chart.update('none'); return; }
      const stride = Math.max(1, Math.ceil(n / 240));
      const times = recorder.times;
      const series = recorder.series;
      const pack = (arr) => {
        const pts = [];
        for (let i = 0; i < n; i += stride) pts.push({ x: times[i], y: arr[i] });
        const lastI = n - 1;
        if ((lastI % stride) !== 0) pts.push({ x: times[lastI], y: arr[lastI] });
        return pts;
      };
      chart.data.datasets[0].data = pack(series.E || []);
      chart.data.datasets[1].data = pack(series.bodies || []);
      chart.data.datasets[2].data = pack(series.p || []);
      chart.update('none');
    }

    let lastUiUpdate = 0, lastChartUpdate = 0;

    function update(state, cfg, stats, now) {
      if (now - lastUiUpdate > 250) {
        lastUiUpdate = now;
        refs.statBodies.textContent = stats.n;
        refs.statTime.textContent = stats.time.toFixed(1);
        refs.statE.textContent = stats.E.toExponential(3);
        refs.statDE.textContent = stats.dE.toExponential(2);
        refs.statP.textContent = stats.p.toFixed(3);
        refs.statSps.textContent = stats.sps;
        refs.statFps.textContent = stats.fps + ' FPS';
        if (state.running !== update._running) {
          update._running = state.running;
          refs.btnPause.textContent = state.running ? '⏸ Пауза' : '▶ Пуск';
          refs.statRun.textContent = state.running ? '● РАБОТАЕТ' : '❙❙ ПАУЗА';
          refs.statRun.style.color = state.running ? '#3ee6ff' : '#ffd166';
        }
      }
      if (now - lastChartUpdate > 1000 && state.recorder) {
        lastChartUpdate = now;
        updateChart(state.recorder);
      }
    }

    function logMerge(ev) {
      const div = document.createElement('div');
      div.className = 'evline';
      div.textContent = `⊕ t=${ev.time.toFixed(1)}: тела #${ev.a}+#${ev.b} → m=${ev.mass.toFixed(1)}`;
      refs.eventLog.prepend(div);
      while (refs.eventLog.children.length > 6) refs.eventLog.removeChild(refs.eventLog.lastChild);
    }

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

    function syncCfg(cfg) {
      refs.integSel.value = cfg.integrator;
      refs.dtRange.value = Math.round(cfg.dt * 1000); refs.dtOut.textContent = cfg.dt.toFixed(3);
      refs.gRange.value = Math.round(cfg.G * 100); refs.gOut.textContent = cfg.G.toFixed(2);
      refs.epsRange.value = Math.round(cfg.eps * 10); refs.epsOut.textContent = cfg.eps.toFixed(1);
      refs.tsRange.value = Math.round(cfg.timeScale * 100); refs.tsOut.textContent = cfg.timeScale.toFixed(2) + '×';
      refs.createMode.checked = cfg.createMode;
      refs.cbTrails.checked = cfg.trails;
      refs.cbVectors.checked = cfg.vectors;
      refs.cbBary.checked = cfg.bary;
    }

    function setSeedInput(seed) { refs.seedInput.value = seed; }

    return { update, logMerge, showSelftest, toast, syncCfg, setSeedInput, chartApi: { updateChart } };
  }

  g.N1KURA.ui.init = init;
})();
