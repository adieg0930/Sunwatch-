import { el, fmt, fmtT } from '../util.js';
import * as P from '../physics.js';

const field = ([name, label, value, type = 'number']) =>
  `<label>${label}<input name="${name}" type="${type}" step="any" value="${value}"></label>`;

const now = () => new Date().toISOString().slice(0, 16);

export const CALCULATORS = [
  ['CME arrival (drag-based model)',
    [['time', 'Time at 21.5 Rs (UTC)', now(), 'datetime-local'], ['v0', 'CME speed, km/s', 900], ['w', 'Ambient wind, km/s', 400], ['g', 'Drag γ, 1e-7 per km', 0.2]],
    (v) => {
      const d = P.dragModel({ v0: +v.v0, w: +v.w, gamma: v.g * 1e-7 });
      return `Transit ${fmt(d.hours)} h, arrives about <b>${fmtT(new Date(v.time + 'Z').getTime() + d.hours * 3600000)} UTC</b> at ${fmt(d.speed, 0)} km/s. Real errors are often ±10 h or more.`;
    }],
  ['Flare class and radio blackout',
    [['flux', 'Class (M2.5) or W/m²', 'M2.5', 'text']],
    (v) => {
      const f = Number(v.flux) || P.classToFlux(v.flux);
      if (!(f > 0)) return 'Enter something like X1.2 or 3e-5';
      return `<b>${P.flareClass(f)}</b> = ${f.toExponential(2)} W/m². Radio blackout: <b>${P.radioScale(f) ? 'R' + P.radioScale(f) : 'below R1'}</b>. Light reaches Earth in 8.3 min.`;
    }],
  ['Magnetopause and solar wind',
    [['n', 'Density, p/cm³', 5], ['v', 'Speed, km/s', 450], ['bt', 'Bt, nT', 8], ['by', 'By, nT', 2], ['bz', 'Bz, nT', -6], ['t', 'Temperature, K', 100000]],
    (v) => {
      const pd = P.dynamicPressure(+v.n, +v.v), mp = P.magnetopause(+v.bz, pd);
      return `Dynamic pressure ${fmt(pd, 2)} nPa<br>Magnetopause at <b>${fmt(mp.r0, 2)} Earth radii</b>${mp.r0 < 6.6 ? ' (inside geostationary orbit!)' : ''}<br>
        Alfvén speed ${fmt(P.alfvenSpeed(+v.bt, +v.n), 0)} km/s, plasma beta ${fmt(P.plasmaBeta(+v.bt, +v.n, +v.t), 2)}<br>Newell coupling ${fmt(P.newell(+v.v, +v.by, +v.bz), 0)}`;
    }],
  ['Aurora visibility',
    [['lat', 'Your latitude (°N)', ''], ['lon', 'Your longitude (°E, west is negative)', ''], ['kp', 'Kp', 7]],
    (v) => {
      if (v.lat === '' || v.lon === '') return 'Enter your location. It stays in your browser.';
      const m = Math.abs(P.magneticLatitude(+v.lat, +v.lon)), edge = P.auroraBoundary(+v.kp), gap = edge - m;
      return `Geomagnetic latitude about ${fmt(m)}°. Aurora edge at Kp ${v.kp} is about ${fmt(edge)}°. <b>${gap <= 0 ? 'Possibly overhead' : gap <= 6 ? 'Possibly low on the poleward horizon' : 'Unlikely'}</b> (needs dark, clear sky).`;
    }],
  ['Sun for any date',
    [['time', 'UTC', now(), 'datetime-local']],
    (v) => {
      const e = P.ephemeris(new Date(v.time + 'Z'));
      return `B0 ${fmt(e.B0, 2)}°, L0 ${fmt(e.L0, 2)}°, P ${fmt(e.P, 2)}°<br>Carrington rotation ${e.carringtonRotation}<br>Distance ${fmt(e.distAU, 5)} AU, angular radius ${fmt(e.radiusArcsec)}″`;
    }],
  ['Where will a region be?',
    [['lat', 'Latitude', 12], ['lon', 'Longitude now (W+)', -40], ['days', 'Days ahead', 3]],
    (v) => {
      const rate = P.rotationRate(+v.lat), lon = +v.lon + rate * +v.days;
      return `Rotates ${fmt(rate, 2)}°/day. In ${v.days} days: <b>${fmt(Math.abs(lon))}° ${lon >= 0 ? 'W' : 'E'}</b>${Math.abs(lon) > 90 ? ' (behind the limb)' : ''}. ` +
        (+v.lon < 0 ? `Central meridian in ${fmt(-v.lon / rate)} days.` : '');
    }],
  ['Solar magnetic connection',
    [['v', 'Wind speed, km/s', 400]],
    (v) => `Earth is magnetically connected near <b>${fmt(P.parkerLongitude(+v.v), 0)}° west</b> on the Sun (Parker spiral). Flares near there deliver energetic particles fastest.`],
];

export function render(root) {
  const grid = el('<div class="grid"></div>');
  root.append(grid);
  for (const [title, fields, compute] of CALCULATORS) {
    const card = el(`<div class="panel"><h3>${title}</h3><form class="calc">${fields.map(field).join('')}</form><div class="out"></div></div>`);
    const form = card.querySelector('form'), out = card.querySelector('.out');
    const run = () => {
      try { out.innerHTML = compute(Object.fromEntries(new FormData(form))); } catch { out.textContent = 'Check the inputs.'; }
    };
    form.oninput = run;
    form.onsubmit = (e) => e.preventDefault();
    run();
    grid.append(card);
  }
}
