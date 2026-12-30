import { el, $, panel, fmt, fmtT, parseT, esc } from '../util.js';
import { chart } from '../charts.js';
import * as data from '../data.js';
import { dynamicPressure, magnetopause, newell, dragModel, RSUN_KM, travelMinutes } from '../physics.js';

export function render(root) {
  let stopped = false;
  const timers = [];
  const add = (title, wide) => {
    const p = el(`<div class="panel"><h3>${title}</h3><div></div></div>`);
    (wide ? root : grid).append(p);
    return p.lastElementChild;
  };
  let grid;
  const newGrid = () => { grid = el('<div class="grid"></div>'); root.append(grid); };
  const series = (rows, key) => rows.map((r) => ({ x: r.t, y: r[key] == null ? NaN : Number(r[key]) }));
  const single = (title, fn, opts) => panel(add(title), async (n) => {
    const s = await fn(); n.innerHTML = ''; chart(n, { title: opts.sub ?? '', series: s, ...opts });
  });

  newGrid();
  panel(add('NOAA 3-day outlook'), async (n) => {
    const s = await data.scales();
    n.innerHTML = `<table><tr><th>Date</th><th>Radio R1-R2 / R3+</th><th>Radiation S1+</th><th>Geomagnetic</th></tr>${['1', '2', '3'].map((k) => {
      const d = s[k];
      return `<tr><td>${esc(d.DateStamp)}</td><td>${esc(d.R.MinorProb)}% / ${esc(d.R.MajorProb)}%</td><td>${esc(d.S.Prob)}%</td><td>G${esc(d.G.Scale ?? 0)} ${esc(d.G.Text)}</td></tr>`;
    }).join('')}</table>`;
  });
  panel(add('Alerts, watches and warnings'), async (n) => {
    const a = (await data.alerts()).slice(0, 15);
    n.innerHTML = `<div class="scroll">${a.map((x) => `<details><summary>${esc(x.issue_datetime.slice(0, 16))} - ${esc(x.message.match(/(ALERT|WARNING|WATCH|SUMMARY)[^\r\n]*/)?.[0] ?? x.product_id)}</summary><pre>${esc(x.message)}</pre></details>`).join('')}</div>`;
  });

  newGrid();
  single('Solar wind speed', async () => [{ name: 'Speed', data: series(await data.wind(), 'proton_speed') }], { yLabel: 'km/s', csv: 'speed.csv' });
  single('Proton density', async () => [{ name: 'Density', data: series(await data.wind(), 'proton_density') }], { yLabel: 'p/cm³', csv: 'density.csv' });
  single('Proton temperature', async () => [{ name: 'Temperature', data: series(await data.wind(), 'proton_temperature') }], { yLabel: 'K', log: true, csv: 'temperature.csv' });
  single('Interplanetary magnetic field', async () => { const m = await data.mag(); return [{ name: 'Bt', data: series(m, 'bt') }, { name: 'Bz', data: series(m, 'bz_gsm') }]; }, { yLabel: 'nT', lines: [{ y: 0, label: '0' }], csv: 'imf.csv' });

  // Derived quantities: join wind and field on the minute.
  const joined = async () => {
    const [w, m] = await Promise.all([data.wind(), data.mag()]);
    const byMin = new Map(m.map((r) => [Math.round(r.t / 60000), r]));
    return w.map((r) => ({ ...r, m: byMin.get(Math.round(r.t / 60000)) }))
      .filter((r) => r.m && r.proton_speed > 0 && r.proton_density > 0);
  };
  single('Magnetopause standoff (Shue 1998)', async () => [{ name: 'r0', data: (await joined()).map((r) => ({ x: r.t, y: magnetopause(r.m.bz_gsm, dynamicPressure(r.proton_density, r.proton_speed)).r0 })) }],
    { yLabel: 'Earth radii', lines: [{ y: 6.6, label: 'geostationary orbit' }] });
  single('Solar wind to magnetosphere coupling (Newell)', async () => [{ name: 'Coupling', data: (await joined()).map((r) => ({ x: r.t, y: newell(r.proton_speed, r.m.by_gsm, r.m.bz_gsm) })) }], { yLabel: 'relative units' });

  single('Planetary Kp: observed and forecast', async () => [{ name: 'Kp', data: (await data.kp()).map((r) => ({ x: r.t, y: r.kp, color: r.type === 'predicted' ? '#5a6680' : r.kp >= 5 ? '#d95926' : '#3987e5' })) }],
    { bars: true, min: 0, max: 9, sub: 'grey = forecast, orange = storm (Kp 5+)', lines: [{ y: 5, label: 'G1' }] });
  single('Dst index (Kyoto)', async () => [{ name: 'Dst', data: series(await data.dst(), 'dst') }], { yLabel: 'nT', lines: [{ y: -50, label: 'moderate storm' }] });
  single('GOES protons', async () => {
    const r = await data.goes('integral-protons', 3);
    return ['>=10 MeV', '>=50 MeV', '>=100 MeV'].map((e) => ({ name: e, data: series(r.filter((x) => x.energy === e), 'flux') }));
  }, { yLabel: 'pfu', log: true, lines: [{ y: 10, label: 'S1' }], csv: 'protons.csv' });
  single('GOES electrons >=2 MeV', async () => {
    const r = await data.goes('integral-electrons', 3);
    return [{ name: '>=2 MeV', data: series(r.filter((x) => x.energy === '>=2 MeV'), 'flux') }];
  }, { yLabel: 'pfu', log: true, csv: 'electrons.csv' });
  single('GOES magnetometer', async () => [{ name: 'Hp', data: series(await data.goes('magnetometers', 3), 'Hp') }], { yLabel: 'nT', csv: 'magnetometer.csv' });

  newGrid();
  panel(add('Coronal mass ejections, last 14 days (NASA DONKI)'), async (n) => {
    const rows = (await data.cmes()).filter((c) => c.speed > 0).reverse();
    n.innerHTML = rows.length ? `<div class="muted">Arrival column: drag-model estimate IF the CME were aimed at Earth (ambient wind 400 km/s).</div>
      <div class="scroll"><table><tr><th>At 21.5 Rs</th><th>km/s</th><th>Lon/Lat</th><th>Half-angle</th><th>1 AU estimate</th><th></th></tr>${rows.map((c) => {
        const t = parseT(c.time21_5);
        const d = dragModel({ v0: c.speed, r0: 21.5 * RSUN_KM });
        const earthward = c.longitude != null && Math.abs(c.longitude) <= (c.halfAngle ?? 0);
        return `<tr><td>${fmtT(t)}</td><td>${fmt(c.speed, 0)}</td><td>${esc(c.longitude ?? '-')}/${esc(c.latitude ?? '-')}</td><td>${esc(c.halfAngle ?? '-')}</td><td>${fmtT(+t + d.hours * 3600000)}</td><td>${earthward ? 'may reach Earth' : ''}</td></tr>`;
      }).join('')}</table></div>` : 'No CMEs listed for this period.';
  });
  panel(add('L1 to Earth warning time'), async (n) => {
    const w = (await data.wind()).at(-1);
    n.innerHTML = `<b style="font-size:28px">${fmt(travelMinutes(w.proton_speed), 0)} minutes</b><div class="muted">Wind now at L1 (${fmt(w.proton_speed, 0)} km/s) reaches Earth in about this long.</div>`;
  });

  newGrid();
  panel(add('Aurora now (OVATION model)'), async (n) => {
    const o = await data.ovation();
    n.innerHTML = `<div class="row"><button class="on">North</button><button>South</button></div><canvas width="600" height="600" style="width:100%"></canvas><div class="muted">Forecast time ${esc(o['Forecast Time'])}. Rings every 10° latitude; longitude 0° at bottom. Brighter = higher probability.</div>`;
    const c = n.querySelector('canvas'), g = c.getContext('2d');
    const plot = (north) => {
      g.fillStyle = '#04070f'; g.fillRect(0, 0, 600, 600);
      const R = 290, scale = R / 60;
      for (const [lon, lat, v] of o.coordinates) {
        const colat = 90 - (north ? lat : -lat);
        if (v < 2 || colat > 60) continue;
        const a = (lon * Math.PI) / 180;
        const x = 300 + colat * scale * Math.sin(a), y = 300 + colat * scale * Math.cos(a) * (north ? 1 : -1);
        g.fillStyle = `rgba(${v > 50 ? '255,120,60' : '60,230,130'},${Math.min(1, v / 40)})`;
        g.fillRect(x - 3, y - 3, 6, 6);
      }
      g.strokeStyle = '#2a3654'; g.fillStyle = '#93a0bb';
      for (let l = 80; l >= 30; l -= 10) { g.beginPath(); g.arc(300, 300, (90 - l) * scale, 0, 7); g.stroke(); g.fillText(`${l}°`, 303, 300 - (90 - l) * scale - 2); }
    };
    const [nb, sb] = n.querySelectorAll('button');
    nb.onclick = () => { plot(true); nb.className = 'on'; sb.className = ''; };
    sb.onclick = () => { plot(false); sb.className = 'on'; nb.className = ''; };
    plot(true);
  });
  const still = (title, path, note) => {
    add(title).innerHTML = `<a href="${data.SWPC}${path}" target="_blank" rel="noopener"><img src="${data.SWPC}${path}" alt="${title}" loading="lazy" style="width:100%"></a><div class="muted">${note}</div>`;
  };
  const movie = (title, choices) => {
    const n = add(title);
    n.innerHTML = `<div class="row"><select>${choices.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><button>Load &amp; play</button><span class="muted"></span></div><img alt="${title}" style="width:100%">`;
    let timer;
    timers.push(() => clearInterval(timer));
    n.querySelector('button').onclick = async () => {
      const info = n.querySelector('span'), img = n.querySelector('img');
      clearInterval(timer);
      info.textContent = 'Loading...';
      try {
        const urls = (await data.animation(n.querySelector('select').value)).slice(-48);
        await Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = u; })));
        if (stopped) return;
        let k = 0;
        clearInterval(timer);
        timer = setInterval(() => { img.src = urls[k]; info.textContent = `${k + 1}/${urls.length}`; k = (k + 1) % urls.length; }, 160);
      } catch (e) { info.textContent = `Could not load: ${e.message}`; }
    };
  };
  movie('Model and coronagraph loops', [['enlil', 'WSA-Enlil CME model'], ['lasco-c3', 'LASCO C3'], ['lasco-c2', 'LASCO C2'], ['ovation_north_24h', 'Aurora north, 24 h'], ['ovation_south_24h', 'Aurora south, 24 h']]);
  still('D-region absorption (HF radio)', '/images/d-rap/global.png', 'Where flares and proton events are absorbing HF radio.');
  still('Solar synoptic map', '/images/synoptic-map.jpg', 'Forecaster analysis of coronal holes, filaments and regions.');
  still('Space weather overview', '/images/swx-overview-large.gif', 'X-ray, proton and Kp summary.');

  return () => { stopped = true; timers.forEach((f) => f()); };
}
