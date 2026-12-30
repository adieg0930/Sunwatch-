import { el, $, panel, fmt, fmtT, parseT, esc, downloadCSV } from '../util.js';
import { chart } from '../charts.js';
import * as data from '../data.js';
import { flareClass, ephemeris } from '../physics.js';

export function render(root) {
  const draw = () => {
    root.innerHTML = '';
    const cards = el('<div class="cards"></div>');
    root.append(cards);
    const card = (label, fn) => {
      const c = el(`<div class="card"><small>${label}</small><b>-</b><small></small></div>`);
      cards.append(c);
      fn().then(([v, sub]) => { c.children[1].textContent = v; c.children[2].textContent = sub ?? ''; })
        .catch(() => { c.children[2].textContent = 'feed unavailable'; });
    };
    card('X-ray flux (now)', async () => {
      const last = (await data.goes('xrays', 0.25)).filter((r) => r.energy === '0.1-0.8nm').at(-1);
      return [flareClass(last.flux), `${fmtT(last.t)} UTC`];
    });
    card('Largest flare, 7 d', async () => {
      const top = (await data.flares()).reduce((a, b) => (b.max_xrlong > (a?.max_xrlong ?? 0) ? b : a), null);
      return top ? [top.max_class, `${fmtT(parseT(top.max_time))} UTC`] : ['none'];
    });
    card('Flares C / M / X, 7 d', async () => {
      const f = await data.flares();
      return [['C', 'M', 'X'].map((l) => f.filter((r) => r.max_class.startsWith(l)).length).join(' / ')];
    });
    card('Solar wind speed', async () => { const w = (await data.wind()).at(-1); return [`${fmt(w.proton_speed, 0)} km/s`, `${w.source}, ${fmtT(w.t)}`]; });
    card('IMF Bz (GSM)', async () => { const m = (await data.mag()).at(-1); return [`${fmt(m.bz_gsm)} nT`, `Bt ${fmt(m.bt)} nT`]; });
    card('Planetary Kp', async () => { const k = (await data.kp()).filter((r) => r.type !== 'predicted' && r.t <= Date.now()).at(-1); return [fmt(k.kp, 2), `${fmtT(k.t)} UTC`]; });
    card('F10.7 radio flux', async () => { const f = (await data.f107()).at(-1); return [fmt(f.flux, 0), `sfu, ${fmtT(f.t).slice(0, 10)}`]; });
    card('Sunspot number', async () => { const c = (await data.cycle()).observed.at(-1); return [fmt(c.ssn, 0), `monthly mean ${c['time-tag']}`]; });
    card('NOAA scales now', async () => { const s = (await data.scales())['0']; return [`R${s.R.Scale ?? 0} S${s.S.Scale ?? 0} G${s.G.Scale ?? 0}`, 'radio / radiation / geomagnetic']; });
    card('Carrington rotation', async () => { const e = ephemeris(new Date()); return [String(e.carringtonRotation), `L0 ${fmt(e.L0, 0)}°, B0 ${fmt(e.B0)}°`]; });

    const top = el('<div class="grid"><div class="panel"><h3>Live Sun</h3><div class="row"></div><img alt="Latest solar image" style="width:100%"><div class="muted">NOAA SWPC latest frame</div></div><div class="panel"><div class="row ranges"></div><div id="xr"></div></div></div>');
    root.append(top);
    liveSun(top.children[0]);
    let days = 1;
    const ranges = top.querySelector('.ranges');
    for (const [label, d] of [['6 h', 0.25], ['1 day', 1], ['3 days', 3], ['7 days', 7]]) {
      const b = el(`<button class="${d === days ? 'on' : ''}">${label}</button>`);
      b.onclick = () => { days = d; [...ranges.children].forEach((c) => c.classList.toggle('on', c === b)); xray(); };
      ranges.append(b);
    }
    const xray = () => panel($('#xr', top), async (n) => {
      const rows = await data.goes('xrays', days);
      const pick = (e) => rows.filter((r) => r.energy === e).map((r) => ({ x: r.t, y: r.flux }));
      n.innerHTML = '';
      chart(n, { title: 'GOES X-ray flux', yLabel: 'W/m²', log: true, min: 1e-8, max: 1e-4, csv: 'xray.csv',
        series: [{ name: '0.1-0.8 nm', data: pick('0.1-0.8nm') }, { name: '0.05-0.4 nm', data: pick('0.05-0.4nm') }],
        lines: [{ y: 1e-6, label: 'C' }, { y: 1e-5, label: 'M' }, { y: 1e-4, label: 'X' }] });
    });
    xray();

    const tables = el('<div class="grid"><div class="panel"><h3>Active regions</h3><div></div></div><div class="panel"><h3>Recent flares, 7 days</h3><div></div></div></div>');
    root.append(tables);
    panel(tables.children[0].lastElementChild, async (n) => {
      const r = await data.regions();
      const p = (key) => 100 * (1 - r.reduce((a, x) => a * (1 - (x[key] ?? 0) / 100), 1));
      n.innerHTML = `<div class="muted">Observed ${esc(r[0]?.observed_date)}. Chance of at least one flare, assuming regions act independently:
        C ${fmt(p('c_flare_probability'), 0)}%, M ${fmt(p('m_flare_probability'), 0)}%, X ${fmt(p('x_flare_probability'), 0)}%</div>
        <div class="scroll"><table><tr><th>AR</th><th>Location</th><th>Area</th><th>Class</th><th>Mag</th><th>Spots</th><th>C%</th><th>M%</th><th>X%</th></tr>${r.map((x) => `<tr>${
          ['region', 'location', 'area', 'spot_class', 'mag_class', 'number_spots', 'c_flare_probability', 'm_flare_probability', 'x_flare_probability'].map((k) => `<td>${esc(x[k] ?? '-')}</td>`).join('')}</tr>`).join('')}</table></div>`;
    });
    panel(tables.children[1].lastElementChild, async (n) => {
      const f = (await data.flares()).reverse();
      n.innerHTML = `<button>CSV</button><div class="scroll"><table><tr><th>Class</th><th>Peak (UTC)</th><th>Begin</th><th>End</th></tr>${f.map((x) =>
        `<tr><td>${esc(x.max_class)}</td><td>${fmtT(parseT(x.max_time))}</td><td>${fmtT(parseT(x.begin_time)).slice(11)}</td><td>${x.end_time ? fmtT(parseT(x.end_time)).slice(11) : '-'}</td></tr>`).join('')}</table></div>`;
      n.querySelector('button').onclick = () => downloadCSV('flares.csv', f.map(({ begin_time, max_time, end_time, max_class, max_xrlong }) => ({ begin_time, max_time, end_time, max_class, max_xrlong })));
    });

    const cyc = el('<div class="grid"><div class="panel"></div><div class="panel"></div></div>');
    root.append(cyc);
    panel(cyc.children[0], async (n) => {
      const c = await data.cycle();
      const since = (a) => a.filter((r) => r.t > new Date('2019-12-01'));
      n.innerHTML = '';
      chart(n, { title: 'Solar Cycle 25 sunspot number', csv: 'cycle.csv', series: [
        { name: 'Monthly', data: since(c.observed).map((r) => ({ x: r.t, y: r.ssn })) },
        { name: 'Smoothed', data: since(c.observed).map((r) => ({ x: r.t, y: r.smoothed_ssn > 0 ? r.smoothed_ssn : NaN })) },
        { name: 'Predicted', data: c.predicted.map((r) => ({ x: r.t, y: r.predicted_ssn })) },
      ] });
    });
    panel(cyc.children[1], async (n) => {
      const rows = await data.f107();
      n.innerHTML = '';
      chart(n, { title: 'F10.7 flux, 30 days', yLabel: 'sfu', series: [{ name: 'F10.7', data: rows.map((r) => ({ x: r.t, y: r.flux })) }] });
    });
  };
  draw();
  const timer = setInterval(draw, 5 * 60000);
  return () => clearInterval(timer);
}

function liveSun(box) {
  const img = box.querySelector('img'), row = box.querySelector('.row');
  const list = {
    'SUVI 304': 'suvi/primary/304', 'SUVI 195': 'suvi/primary/195', 'SUVI 171': 'suvi/primary/171',
    'SUVI 131': 'suvi/primary/131', 'SUVI 94': 'suvi/primary/094', 'SUVI 284': 'suvi/primary/284',
  };
  for (const [name, path] of Object.entries(list)) {
    const b = el(`<button>${name}</button>`);
    b.onclick = () => {
      [...row.children].forEach((c) => c.classList.toggle('on', c === b));
      img.src = `${data.SWPC}/images/animations/${path}/latest.png?t=${Math.floor(Date.now() / 300000)}`;
    };
    row.append(b);
  }
  row.firstChild.click();
}
