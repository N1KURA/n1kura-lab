/* N1KURA LAB — SWARM INTELLIGENCE — ui/ui.js
 * Панель: арены, параметры колонии и полей, эксперимент «потеря агентов»,
 * монитор, график, Observatory v0.2 (прогоны и сравнение), самотест, КТ. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.ui = g.N1KURA.ui || {};

  const $ = (id) => document.getElementById(id);
  const RUN_COLORS = ['#3ee6ff', '#ff6b9d', '#ffd166', '#3ef0a8', '#c792ea', '#ff9f6b'];

  function init(hooks) {
    const refs = {
      panel: $('panel'), panelToggle: $('panelToggle'),
      statRun: $('statRun'), statFps: $('statFps'),
      arenaForage: $('arenaForage'), arenaBridge: $('arenaBridge'),
      seedInput: $('seedInput'), seedApply: $('seedApply'),
      btnPause: $('btnPause'), btnStep: $('btnStep'), btnReset: $('btnReset'),
      speedRange: $('speedRange'), speedOut: $('speedOut'),
      agentsRange: $('agentsRange'), agentsOut: $('agentsOut'),
      speedAntRange: $('speedAntRange'), speedAntOut: $('speedAntOut'),
      evapRange: $('evapRange'), evapOut: $('evapOut'),
      depositRange: $('depositRange'), depositOut: $('depositOut'),
      wanderRange: $('wanderRange'), wanderOut: $('wanderOut'),
      sensorRange: $('sensorRange'), sensorOut: $('sensorOut'),
      btnLoss: $('btnLoss'),
      statAgents: $('statAgents'), statCarrying: $('statCarrying'),
      statCollected: $('statCollected'), statRate: $('statRate'),
      statTrip: $('statTrip'), statShare: $('statShare'),
      chartWrap: $('chartWrap'), chartCv: $('chart'),
      btnRunSave: $('btnRunSave'), runsList: $('runsList'), runsEmpty: $('runsEmpty'),
      metricSel: $('metricSel'), btnCompare: $('btnCompare'),
      compareWrap: $('compareWrap'), compareCv: $('compareChart'),
      compareTable: $('compareTable'), compareNote: $('compareNote'),
      btnSelftest: $('btnSelftest'), selftestOut: $('selftestOut'),
      btnSave: $('btnSave'), btnLoad: $('btnLoad'),
      btnJson: $('btnJson'), btnCsv: $('btnCsv'),
      toast: $('toast')
    };

    refs.arenaForage.addEventListener('click', () => hooks.setArena('forage'));
    refs.arenaBridge.addEventListener('click', () => hooks.setArena('bridge'));

    refs.seedApply.addEventListener('click', () => hooks.reset(refs.seedInput.value.trim() || 'nikura-001'));
    refs.seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') hooks.reset(refs.seedInput.value.trim() || 'nikura-001');
    });

    refs.btnPause.addEventListener('click', () => hooks.togglePause());
    refs.btnStep.addEventListener('click', () => hooks.stepOnce());
    refs.btnReset.addEventListener('click', () => hooks.reset());
    refs.btnLoss.addEventListener('click', () => hooks.removeSome());

    const bind = (input, out, toValue, toText, patch) => {
      input.addEventListener('input', () => {
        const v = toValue(Number(input.value));
        out.textContent = toText(v);
        hooks.setCfg(patch(v));
      });
    };
    bind(refs.speedRange, refs.speedOut, (v) => v, (v) => String(v), (v) => ({ speed: v }));
    bind(refs.agentsRange, refs.agentsOut, (v) => v, (v) => String(v), (v) => ({ agents: v }));
    bind(refs.speedAntRange, refs.speedAntOut, (v) => v / 10, (v) => v.toFixed(1), (v) => ({ speedAnt: v }));
    bind(refs.evapRange, refs.evapOut, (v) => v / 1000, (v) => v.toFixed(3), (v) => ({ evap: v }));
    bind(refs.depositRange, refs.depositOut, (v) => v, (v) => String(v), (v) => ({ deposit: v }));
    bind(refs.wanderRange, refs.wanderOut, (v) => v / 100, (v) => v.toFixed(2), (v) => ({ wander: v }));
    bind(refs.sensorRange, refs.sensorOut, (v) => v, (v) => String(v), (v) => ({ sensorDist: v }));

    refs.btnSelftest.addEventListener('click', () => showSelftest(hooks.selftest()));
    refs.btnRunSave.addEventListener('click', () => hooks.saveRun());
    refs.btnCompare.addEventListener('click', () => {
      const ids = Array.from(refs.runsList.querySelectorAll('input:checked')).map((c) => c.dataset.id);
      hooks.compare(ids, refs.metricSel.value);
    });
    refs.metricSel.addEventListener('change', () => {
      const ids = Array.from(refs.runsList.querySelectorAll('input:checked')).map((c) => c.dataset.id);
      if (ids.length >= 2) hooks.compare(ids, refs.metricSel.value);
    });
    refs.btnSave.addEventListener('click', () => hooks.saveCkpt());
    refs.btnLoad.addEventListener('click', () => hooks.loadCkpt());
    refs.btnJson.addEventListener('click', () => hooks.exportRun());
    refs.btnCsv.addEventListener('click', () => hooks.exportCSV());
    refs.panelToggle.addEventListener('click', () => refs.panel.classList.toggle('open'));

    // график: собрано (левая ось) + доля короткой ветви (правая, 0..1)
    let chart = null;
    if (typeof g.Chart !== 'undefined') {
      Chart.defaults.color = '#7f95aa';
      Chart.defaults.borderColor = 'rgba(127,149,170,0.15)';
      chart = new Chart(refs.chartCv.getContext('2d'), {
        type: 'line',
        data: { datasets: [
          { label: 'Собрано', data: [], borderColor: '#3ee6ff', borderWidth: 1.4, pointRadius: 0, yAxisID: 'yC' },
          { label: 'Доля короткой', data: [], borderColor: '#ffd166', borderWidth: 1.4, pointRadius: 0, yAxisID: 'yS', spanGaps: true }
        ] },
        options: {
          animation: false, responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { boxWidth: 10, font: { size: 10 } } } },
          scales: {
            x: { type: 'linear', ticks: { maxTicksLimit: 6, font: { size: 9 } } },
            yC: { position: 'left', ticks: { maxTicksLimit: 5, font: { size: 9 } } },
            yS: { position: 'right', min: 0, max: 1, grid: { display: false }, ticks: { maxTicksLimit: 3, font: { size: 9 } } }
          }
        }
      });
    } else {
      refs.chartWrap.style.display = 'none';
    }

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
          borderColor: RUN_COLORS[i % RUN_COLORS.length], borderWidth: 1.5, pointRadius: 0,
          spanGaps: true
        })) },
        options: {
          animation: false, responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { boxWidth: 10, font: { size: 9 } } } },
          scales: {
            x: { type: 'linear', title: { display: true, text: 'шаг', font: { size: 9 } }, ticks: { maxTicksLimit: 6, font: { size: 9 } } },
            y: { ticks: { maxTicksLimit: 5, font: { size: 9 } } }
          }
        }
      });
      const rows = [`<tr><th>Прогон</th><th>Финал</th><th>Среднее*</th></tr>
        <tr><td colspan="3" class="dim">σ = ${result.sigma.toFixed(3)} · разброс σ/|среднее| = ${result.spread === null ? '—' : (result.spread * 100).toFixed(1)}%</td></tr>`];
      for (const s of result.stats) {
        rows.push(`<tr><td>${s.label}</td><td>${Number.isFinite(s.final) ? s.final.toFixed(2) : '—'}</td><td>${Number.isFinite(s.mean) ? s.mean.toFixed(2) : '—'}</td></tr>`);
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
          <span class="runlabel">${r.mode || r.lab} · seed <b>${r.seed}</b> · ${hh}:${mm} · ${r.metrics.times.length} т.</span>
          <button class="del" data-id="${r.id}" title="Удалить">×</button></label>`;
        li.querySelector('.del').addEventListener('click', () => hooks.deleteRun(r.id));
        refs.runsList.appendChild(li);
      }
    }

    function update(state, cfg, stats, now) {
      if (now - update._last > 250) {
        update._last = now;
        refs.statAgents.textContent = stats.n;
        refs.statCarrying.textContent = stats.carrying.toFixed(2);
        refs.statCollected.textContent = stats.collected;
        refs.statRate.textContent = stats.rate;
        refs.statTrip.textContent = Number.isFinite(stats.trip) ? stats.trip.toFixed(0) : '—';
        refs.statShare.textContent = Number.isFinite(stats.share) ? (stats.share * 100).toFixed(1) + '%' : '—';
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
          const rec = state.recorder;
          const n = rec.count();
          const stride = Math.max(1, Math.ceil(n / 240));
          const pack = (arr) => {
            const pts = [];
            for (let i = 0; i < n; i += stride) {
              if (Number.isFinite(arr[i])) pts.push({ x: rec.times[i], y: arr[i] });
            }
            const li = n - 1;
            if (Number.isFinite(arr[li]) && (li % stride) !== 0) pts.push({ x: rec.times[li], y: arr[li] });
            return pts;
          };
          chart.data.datasets[0].data = pack(rec.series.collected || []);
          chart.data.datasets[1].data = pack(rec.series.shortShare || []);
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

    function syncCfg(cfg) {
      refs.seedInput.value = cfg.seed;
      refs.speedRange.value = cfg.speed; refs.speedOut.textContent = cfg.speed;
      refs.agentsRange.value = cfg.agents; refs.agentsOut.textContent = cfg.agents;
      refs.speedAntRange.value = Math.round(cfg.speedAnt * 10); refs.speedAntOut.textContent = cfg.speedAnt.toFixed(1);
      refs.evapRange.value = Math.round(cfg.evap * 1000); refs.evapOut.textContent = cfg.evap.toFixed(3);
      refs.depositRange.value = cfg.deposit; refs.depositOut.textContent = cfg.deposit;
      refs.wanderRange.value = Math.round(cfg.wander * 100); refs.wanderOut.textContent = cfg.wander.toFixed(2);
      refs.sensorRange.value = cfg.sensorDist; refs.sensorOut.textContent = cfg.sensorDist;
      refs.arenaForage.classList.toggle('active', cfg.arena === 'forage');
      refs.arenaBridge.classList.toggle('active', cfg.arena === 'bridge');
    }

    function setSeedInput(seed) { refs.seedInput.value = seed; }

    return { update, showSelftest, toast, renderRuns, showCompare, syncCfg, setSeedInput };
  }

  g.N1KURA.ui.init = init;
})();
