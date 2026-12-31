/* N1KURA LAB — OBSERVATORY — main.js
 * Центральная платформа: реестр прогонов всех лабораторий, сравнение,
 * серии по seed'ам, импорт/экспорт, журнал наблюдений. */
(function () {
  'use strict';
  const K = (typeof window !== 'undefined' ? window : globalThis).N1KURA;
  const { core, series } = K;

  const runStore = new core.RunStore('n1kura.runs.v1', 40);
  const notes = new K.lab.NotesJournal();

  const LAB_INFO = {
    gravity: { name: 'GRAVITY LAB', tests: 11 },
    genesis: { name: 'GENESIS ENGINE', tests: 13 },
    swarm: { name: 'SWARM INTELLIGENCE', tests: 10 },
    alife: { name: 'ARTIFICIAL LIFE 2.0', tests: 10 },
    mind: { name: 'EMERGENT MIND', tests: 10 },
    planet: { name: 'PLANET FORGE (генератор)', tests: 10, note: 'прогоны не применимы — JSON-экспорт в лаборатории' },
    observatory: { name: 'OBSERVATORY (эта платформа)', tests: null }
  };

  // ---------- дашборд ----------
  function renderDashboard() {
    const all = runStore.listRuns();
    const wrap = document.getElementById('dashCards');
    wrap.innerHTML = '';
    for (const labId in LAB_INFO) {
      const info = LAB_INFO[labId];
      const runs = all.filter((r) => r.lab === labId);
      const last = runs.length ? runs[runs.length - 1].savedAt.slice(0, 10) : '—';
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<h4>${info.name}</h4>
        <p>прогонов: <b>${runs.length}</b> · последняя активность: <b>${last}</b></p>
        <p class="dim">тестов: ${info.tests ?? '—'}${info.note ? ' · ' + info.note : ''}</p>`;
      wrap.appendChild(card);
    }
  }

  // ---------- реестр прогонов ----------
  let filterLab = '';
  function renderRuns() {
    const all = runStore.listRuns().filter((r) => !filterLab || r.lab === filterLab);
    const tbody = document.getElementById('runsBody');
    const empty = document.getElementById('runsEmpty');
    tbody.innerHTML = '';
    empty.style.display = all.length ? 'none' : 'block';
    for (const r of all.slice().reverse()) {
      const tr = document.createElement('tr');
      const pts = (r.metrics && r.metrics.times) ? r.metrics.times.length : 0;
      const keys = Object.keys(r.metrics.series || {}).join(', ');
      tr.innerHTML = `<td>${r.lab}</td><td>${r.mode || '—'}</td><td><b>${r.seed}</b></td>
        <td>${r.algoVersion || '—'}</td><td>${r.savedAt.slice(0, 16).replace('T', ' ')}</td>
        <td>${pts} т. (${keys})</td>
        <td><button class="del" data-id="${r.id}" title="Удалить">×</button></td>`;
      tr.querySelector('.del').addEventListener('click', () => {
        runStore.deleteRun(r.id);
        refreshAll();
      });
      tbody.appendChild(tr);
    }
    document.getElementById('runsCount').textContent = all.length;
  }

  document.querySelectorAll('#labFilter button').forEach((b) => {
    b.addEventListener('click', () => {
      filterLab = b.dataset.lab || '';
      document.querySelectorAll('#labFilter button').forEach((x) => x.classList.toggle('active', x === b));
      renderRuns();
    });
  });

  // ---------- импорт прогонов ----------
  document.getElementById('importFile').addEventListener('change', async (e) => {
    let ok = 0, bad = 0;
    for (const file of e.target.files) {
      try {
        const data = JSON.parse(await file.text());
        if (!data.lab || !data.seed || !data.metrics) throw new Error('нет lab/seed/metrics');
        const rec = runStore.saveRun({
          lab: data.lab, algoVersion: data.algoVersion, mode: data.mode || '',
          seed: data.seed, config: data.config || {}, metrics: data.metrics
        });
        if (rec) ok++; else bad++;
      } catch (err) {
        bad++;
        console.warn('импорт: ' + file.name + ' — ' + err.message);
      }
    }
    e.target.value = '';
    refreshAll();
    document.getElementById('toast').textContent = `Импорт: принято ${ok}, отклонено ${bad}`;
    document.getElementById('toast').classList.add('show');
    setTimeout(() => document.getElementById('toast').classList.remove('show'), 2600);
  });

  // ---------- экспорт ----------
  document.getElementById('btnExportJson').addEventListener('click', () => {
    const all = runStore.listRuns();
    const blob = new Blob([JSON.stringify(all)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'n1kura-runs-' + Date.now() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  document.getElementById('btnExportCsv').addEventListener('click', () => {
    const csv = core.RunStore.runsToCSV(runStore.listRuns());
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'n1kura-runs-' + Date.now() + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  // ---------- сравнение ----------
  let cmpChart = null;
  document.getElementById('btnCompare').addEventListener('click', () => {
    const ids = Array.from(document.querySelectorAll('#cmpRuns input:checked')).map((c) => c.dataset.id);
    const metric = document.getElementById('cmpMetric').value;
    const out = document.getElementById('cmpOut');
    try {
      const res = runStore.compare(ids, metric);
      document.getElementById('cmpNote').textContent = res.note || '';
      document.getElementById('cmpTable').innerHTML =
        `<tr><th>Прогон</th><th>Финал</th><th>Среднее*</th></tr>
         <tr><td colspan="3" class="dim">σ = ${res.sigma.toFixed(3)} · разброс = ${res.spread === null ? '—' : (res.spread * 100).toFixed(1)}%</td></tr>` +
        res.stats.map((s) => `<tr><td>${s.label}</td><td>${Number.isFinite(s.final) ? s.final.toFixed(3) : '—'}</td><td>${Number.isFinite(s.mean) ? s.mean.toFixed(3) : '—'}</td></tr>`).join('');
      out.style.display = 'block';
      if (cmpChart) cmpChart.destroy();
      const COLORS = ['#3ee6ff', '#ff6b9d', '#ffd166', '#3ef0a8'];
      cmpChart = new Chart(document.getElementById('cmpChart').getContext('2d'), {
        type: 'line',
        data: { datasets: res.curves.map((c, i) => ({
          label: c.label, data: c.values.map((y, j) => ({ x: res.times[j], y })),
          borderColor: COLORS[i % COLORS.length], borderWidth: 1.5, pointRadius: 0, spanGaps: true
        })) },
        options: { animation: false, responsive: true, maintainAspectRatio: false,
          scales: { x: { type: 'linear', ticks: { maxTicksLimit: 6 } }, y: { ticks: { maxTicksLimit: 5 } } } }
      });
    } catch (e) {
      document.getElementById('cmpNote').textContent = 'Ошибка: ' + e.message;
      out.style.display = 'block';
    }
  });

  function renderCompareSelect() {
    const runs = runStore.listRuns();
    const wrap = document.getElementById('cmpRuns');
    wrap.innerHTML = '';
    for (const r of runs.slice().reverse()) {
      const label = document.createElement('label');
      label.className = 'runrow';
      label.innerHTML = `<input type="checkbox" data-id="${r.id}">
        <span class="runlabel">${r.lab}${r.mode ? '/' + r.mode : ''} · ${r.seed} · ${(r.metrics.times || []).length} т.</span>`;
      wrap.appendChild(label);
    }
    // метрики = объединение имён серий выбранных лабораторий
    const metricSel = document.getElementById('cmpMetric');
    const keys = new Set();
    for (const r of runs) for (const k in (r.metrics.series || {})) keys.add(k);
    const current = metricSel.value;
    metricSel.innerHTML = '';
    for (const k of keys) {
      const opt = document.createElement('option');
      opt.value = k; opt.textContent = k;
      metricSel.appendChild(opt);
    }
    if (keys.has(current)) metricSel.value = current;
  }

  // ---------- серии ----------
  const seriesSel = document.getElementById('seriesSel');
  for (const key in series.PROTOCOLS) {
    const opt = document.createElement('option');
    opt.value = key; opt.textContent = series.PROTOCOLS[key].label;
    seriesSel.appendChild(opt);
  }
  seriesSel.addEventListener('change', () => {
    document.getElementById('seriesSteps').value = series.PROTOCOLS[seriesSel.value].defaultSteps;
  });
  document.getElementById('seriesSteps').value = series.PROTOCOLS['swarm-bridge'].defaultSteps;

  let seriesReport = null;
  document.getElementById('btnSeries').addEventListener('click', async () => {
    const btn = document.getElementById('btnSeries');
    const bar = document.getElementById('seriesProgress');
    btn.disabled = true;
    bar.style.display = 'block';
    try {
      seriesReport = await series.runSeries({
        protocol: seriesSel.value,
        runs: Number(document.getElementById('seriesRuns').value) || 10,
        steps: Number(document.getElementById('seriesSteps').value) || 6000,
        onProgress: (done, total) => {
          bar.value = Math.round((done / total) * 100);
        }
      });
      document.getElementById('seriesSummary').textContent =
        `${seriesReport.label}: запусков ${seriesReport.runs} × ${seriesReport.steps} шагов · ` +
        Object.keys(seriesReport.summary).map((k) =>
          `${k}: mean=${Number(seriesReport.summary[k].mean).toFixed(3)} σ=${Number(seriesReport.summary[k].sigma).toFixed(3)}`).join(' · ') +
        (seriesReport.extra && seriesReport.extra.gainMean !== undefined
          ? ` · выигрыш сигналов ×${seriesReport.extra.gainMean.toFixed(2)}` : '');
      document.getElementById('seriesTable').innerHTML =
        '<tr><th>seed</th><th>' + Object.keys(seriesReport.results[0]).filter((k) => k !== 'seed').join('</th><th>') + '</th></tr>' +
        seriesReport.results.map((r) => '<tr><td>' + r.seed + (r.variant ? ' (' + r.variant + ')' : '') + '</td><td>' +
          Object.keys(r).filter((k) => k !== 'seed').map((k) => r[k]).join('</td><td>') + '</td></tr>').join('');
      document.getElementById('seriesOut').style.display = 'block';
    } finally {
      btn.disabled = false;
      setTimeout(() => { bar.style.display = 'none'; bar.value = 0; }, 500);
    }
  });
  document.getElementById('btnSeriesJson').addEventListener('click', () => {
    if (!seriesReport) return;
    const blob = new Blob([JSON.stringify(seriesReport)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'n1kura-series-' + seriesReport.protocol + '-' + Date.now() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  // ---------- журнал наблюдений ----------
  function renderNotes() {
    const list = notes.list();
    const wrap = document.getElementById('notesList');
    wrap.innerHTML = '';
    for (const n of list.slice().reverse()) {
      const li = document.createElement('li');
      li.className = 'note';
      li.innerHTML = `<span class="notetag">[${n.tag}]</span> ${n.text}
        <button class="del" data-id="${n.id}">×</button>
        <span class="notets">${n.ts.slice(0, 16).replace('T', ' ')}</span>`;
      li.querySelector('.del').addEventListener('click', () => {
        notes.remove(n.id);
        renderNotes();
      });
      wrap.appendChild(li);
    }
    document.getElementById('notesEmpty').style.display = list.length ? 'none' : 'block';
  }
  document.getElementById('btnNoteAdd').addEventListener('click', () => {
    const tag = document.getElementById('noteTag').value.trim() || 'общее';
    const text = document.getElementById('noteText').value.trim();
    try {
      notes.add(tag, text);
      document.getElementById('noteText').value = '';
      renderNotes();
    } catch (e) {
      document.getElementById('notesEmpty').textContent = e.message;
    }
  });

  // ---------- обновление всего ----------
  function refreshAll() {
    renderDashboard();
    renderRuns();
    renderCompareSelect();
  }

  refreshAll();
  renderNotes();
})();
