/* N1KURA LAB — PLANET FORGE — ui/ui.js
 * Панель: пресеты, физические параметры, атмосфера, отчёт пригодности. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.ui = g.N1KURA.ui || {};

  const $ = (id) => document.getElementById(id);

  function init(hooks) {
    const refs = {
      panel: $('panel'), panelToggle: $('panelToggle'),
      seedInput: $('seedInput'), seedApply: $('seedApply'),
      btnPause: $('btnPause'), btnReset: $('btnReset'),
      pEarth: $('pEarth'), pMars: $('pMars'), pVenus: $('pVenus'), pRandom: $('pRandom'),
      massRange: $('massRange'), massOut: $('massOut'),
      radiusRange: $('radiusRange'), radiusOut: $('radiusOut'),
      lumRange: $('lumRange'), lumOut: $('lumOut'),
      distRange: $('distRange'), distOut: $('distOut'),
      starRange: $('starRange'), starOut: $('starOut'),
      albedoRange: $('albedoRange'), albedoOut: $('albedoOut'),
      pressureRange: $('pressureRange'), pressureOut: $('pressureOut'),
      n2Range: $('n2Range'), o2Range: $('o2Range'), co2Range: $('co2Range'),
      h2oRange: $('h2oRange'), ch4Range: $('ch4Range'), atmSum: $('atmSum'),
      waterRange: $('waterRange'), waterOut: $('waterOut'),
      seaRange: $('seaRange'), seaOut: $('seaOut'),
      tiltRange: $('tiltRange'), tiltOut: $('tiltOut'),
      dayRange: $('dayRange'), dayOut: $('dayOut'),
      cbSpin: $('cbSpin'), cbRings: $('cbRings'), cbAtmo: $('cbAtmo'),
      btnAsteroid: $('btnAsteroid'),
      statG: $('statG'), statTeq: $('statTeq'), statTs: $('statTs'),
      statTequator: $('statTequator'), statTpole: $('statTpole'),
      statYear: $('statYear'), statDay: $('statDay'),
      statOcean: $('statOcean'), statLand: $('statLand'), statIce: $('statIce'),
      reportList: $('reportList'), reportVerdict: $('reportVerdict'),
      toast: $('toast')
    };

    refs.seedApply.addEventListener('click', () => hooks.reset(refs.seedInput.value.trim() || 'mind-forge-001'));
    refs.seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') hooks.reset(refs.seedInput.value.trim() || 'mind-forge-001');
    });
    refs.btnPause.addEventListener('click', () => hooks.togglePause());
    refs.btnReset.addEventListener('click', () => hooks.reset());
    refs.pEarth.addEventListener('click', () => hooks.applyPreset('earth'));
    refs.pMars.addEventListener('click', () => hooks.applyPreset('mars'));
    refs.pVenus.addEventListener('click', () => hooks.applyPreset('venus'));
    refs.pRandom.addEventListener('click', () => hooks.applyPreset('random'));
    refs.btnAsteroid.addEventListener('click', () => hooks.asteroid());

    // лог-слайдер суток: 6..6000 ч
    const dayToSlider = (v) => Math.round(1000 * (Math.log(v) - Math.log(6)) / (Math.log(6000) - Math.log(6)));
    const sliderToDay = (t) => Math.exp(Math.log(6) + (t / 1000) * (Math.log(6000) - Math.log(6)));
    refs.dayRange._sliderToDay = sliderToDay;
    refs.dayRange._dayToSlider = dayToSlider;

    const bind = (input, out, mul, key) => {
      input.addEventListener('input', () => {
        const v = Number(input.value) / mul;
        out.textContent = v.toFixed(mul === 1 ? 2 : 2);
        hooks.setCfg({ [key]: v });
      });
    };
    bind(refs.massRange, refs.massOut, 10, 'mass');
    bind(refs.radiusRange, refs.radiusOut, 10, 'radius');
    bind(refs.lumRange, refs.lumOut, 100, 'lum');
    bind(refs.distRange, refs.distOut, 100, 'dist');
    bind(refs.starRange, refs.starOut, 100, 'starMass');
    bind(refs.albedoRange, refs.albedoOut, 100, 'albedo');
    bind(refs.pressureRange, refs.pressureOut, 10, 'pressure');
    bind(refs.n2Range, null, 100, 'atmN2');
    bind(refs.o2Range, null, 100, 'atmO2');
    bind(refs.co2Range, refs.co2Range, 100, 'atmCO2');
    bind(refs.h2oRange, null, 100, 'atmH2O');
    bind(refs.ch4Range, null, 100, 'atmCH4');
    bind(refs.waterRange, refs.waterOut, 100, 'water');
    bind(refs.seaRange, refs.seaOut, 100, 'seaLevel');
    refs.tiltRange.addEventListener('input', () => {
      refs.tiltOut.textContent = refs.tiltRange.value + '°';
      hooks.setCfg({ tilt: Number(refs.tiltRange.value) });
    });
    refs.dayRange.addEventListener('input', () => {
      const v = sliderToDay(Number(refs.dayRange.value));
      refs.dayOut.textContent = v < 100 ? v.toFixed(1) + ' ч' : (v / 24).toFixed(1) + ' сут';
      hooks.setCfg({ rotation: Math.round(v * 10) / 10 });
    });
    refs.cbSpin.addEventListener('change', () => hooks.setCfg({ spin: refs.cbSpin.checked }));
    refs.cbRings.addEventListener('change', () => hooks.setCfg({ rings: refs.cbRings.checked }));
    refs.cbAtmo.addEventListener('change', () => hooks.setCfg({ showAtmo: refs.cbAtmo.checked }));

    function update(state, cfg, stats, now) {
      if (now - update._last > 300) {
        update._last = now;
        refs.statG.textContent = stats.g.toFixed(2);
        refs.statTeq.textContent = stats.Teq.toFixed(1);
        refs.statTs.textContent = stats.Ts.toFixed(1);
        refs.statTequator.textContent = stats.Tequator.toFixed(1);
        refs.statTpole.textContent = stats.Tpole.toFixed(1);
        refs.statYear.textContent = stats.year.toFixed(0);
        refs.statDay.textContent = stats.day < 100 ? stats.day.toFixed(1) : (stats.day / 24).toFixed(1) + ' сут';
        refs.statOcean.textContent = (stats.fractions.ocean * 100).toFixed(1) + '%';
        refs.statLand.textContent = (stats.fractions.land * 100).toFixed(1) + '%';
        refs.statIce.textContent = (stats.fractions.ice * 100).toFixed(1) + '%';
        if (state.fractionsChanged) {
          // отчёт пригодности перерисовывается при смене параметров (см. main)
        }
      }
    }
    update._last = 0;

    function showReport(report) {
      refs.reportVerdict.textContent = report.verdict;
      refs.reportVerdict.style.color = report.allPass ? '#3ef0a8' : '#ffd166';
      refs.reportList.innerHTML = '';
      for (const item of report.items) {
        const li = document.createElement('li');
        li.className = item.pass ? 'pass' : 'fail';
        li.innerHTML = `<b>${item.pass ? '✓' : '✗'}</b> ${item.name}<span class="tdetail">${item.value}</span>`;
        refs.reportList.appendChild(li);
      }
    }

    function toast(msg) {
      refs.toast.textContent = msg;
      refs.toast.classList.add('show');
      clearTimeout(toast._t);
      toast._t = setTimeout(() => refs.toast.classList.remove('show'), 2800);
    }

    function syncCfg(cfg) {
      refs.seedInput.value = cfg.seed;
      refs.massRange.value = Math.round(cfg.mass * 10); refs.massOut.textContent = cfg.mass.toFixed(2);
      refs.radiusRange.value = Math.round(cfg.radius * 10); refs.radiusOut.textContent = cfg.radius.toFixed(2);
      refs.lumRange.value = Math.round(cfg.lum * 100); refs.lumOut.textContent = cfg.lum.toFixed(2);
      refs.distRange.value = Math.round(cfg.dist * 100); refs.distOut.textContent = cfg.dist.toFixed(2);
      refs.starRange.value = Math.round(cfg.starMass * 100); refs.starOut.textContent = cfg.starMass.toFixed(2);
      refs.albedoRange.value = Math.round(cfg.albedo * 100); refs.albedoOut.textContent = cfg.albedo.toFixed(2);
      refs.pressureRange.value = Math.round(cfg.pressure * 10); refs.pressureOut.textContent = cfg.pressure.toFixed(2);
      refs.n2Range.value = Math.round((cfg.atm.n2 || 0) * 100);
      refs.o2Range.value = Math.round((cfg.atm.o2 || 0) * 100);
      refs.co2Range.value = Math.round((cfg.atm.co2 || 0) * 100);
      refs.h2oRange.value = Math.round((cfg.atm.h2o || 0) * 100);
      refs.ch4Range.value = Math.round((cfg.atm.ch4 || 0) * 100);
      const sum = (cfg.atm.n2 || 0) + (cfg.atm.o2 || 0) + (cfg.atm.co2 || 0) + (cfg.atm.h2o || 0) + (cfg.atm.ch4 || 0);
      refs.atmSum.textContent = 'Σ долей = ' + sum.toFixed(2);
      refs.waterRange.value = Math.round(cfg.water * 100); refs.waterOut.textContent = cfg.water.toFixed(2);
      refs.seaRange.value = Math.round(cfg.seaLevel * 100); refs.seaOut.textContent = cfg.seaLevel.toFixed(2);
      refs.tiltRange.value = Math.round(cfg.tilt); refs.tiltOut.textContent = cfg.tilt.toFixed(1) + '°';
      const dv = cfg.rotation;
      refs.dayRange.value = dayToSlider(Math.max(6, Math.min(6000, dv)));
      refs.dayOut.textContent = dv < 100 ? dv.toFixed(1) + ' ч' : (dv / 24).toFixed(1) + ' сут';
      refs.cbSpin.checked = cfg.spin !== false;
      refs.cbRings.checked = !!cfg.rings;
      refs.cbAtmo.checked = cfg.showAtmo !== false;
    }

    function setSeedInput(seed) { refs.seedInput.value = seed; }

    return { update, showReport, toast, syncCfg, setSeedInput, refs };
  }

  g.N1KURA.ui.init = init;
})();
