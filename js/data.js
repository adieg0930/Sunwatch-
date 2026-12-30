import { getJSON, parseT } from './util.js';

export const SWPC = 'https://services.swpc.noaa.gov';
const j = (path, age) => getJSON(SWPC + path, age);
const byTime = (a, b) => a.t - b.t;
const stamp = (rows, key = 'time_tag') => rows.map((r) => ({ ...r, t: parseT(r[key]) })).filter((r) => !isNaN(r.t)).sort(byTime);
const range = (days) => (days <= 0.25 ? '6-hour' : days <= 1 ? '1-day' : days <= 3 ? '3-day' : '7-day');

export async function goes(kind, days) {
  return stamp(await j(`/json/goes/primary/${kind}-${range(days)}.json`));
}
export async function flares() {
  return stamp(await j('/json/goes/primary/xray-flares-7-day.json'), 'max_time').filter((f) => f.max_class);
}
// Latest observed day of NOAA active regions.
export async function regions() {
  const all = await j('/json/solar_regions.json', 600000);
  const latest = all.map((r) => r.observed_date).sort().at(-1);
  return all.filter((r) => r.observed_date === latest);
}
// SOLAR-1 / ACE / IMAP real-time solar wind (newest first upstream). Keep the active source.
async function rtsw(file) {
  const rows = await j(`/json/rtsw/${file}.json`);
  return stamp(rows.filter((r) => r.active));
}
export const wind = () => rtsw('rtsw_wind_1m');
export const mag = () => rtsw('rtsw_mag_1m');
export async function kp() {
  const rows = await j('/products/noaa-planetary-k-index-forecast.json', 300000);
  return stamp(rows).map((r) => ({ t: r.t, kp: Number(r.kp ?? r.Kp), type: r.observed }));
}
export async function dst() {
  return stamp(await j('/products/kyoto-dst.json', 600000)).map((r) => ({ t: r.t, dst: Number(r.dst) }));
}
export async function f107() {
  return stamp(await j('/products/10cm-flux-30-day.json', 3600000)).map((r) => ({ t: r.t, flux: Number(r.flux) }));
}
export async function cycle() {
  const [obs, pred] = await Promise.all([
    j('/json/solar-cycle/observed-solar-cycle-indices.json', 3600000),
    j('/json/solar-cycle/predicted-solar-cycle.json', 3600000),
  ]);
  const month = (r) => parseT(r['time-tag'] + '-15T00:00');
  return {
    observed: obs.map((r) => ({ ...r, t: month(r) })),
    predicted: pred.map((r) => ({ ...r, t: month(r) })),
  };
}
export const scales = () => j('/products/noaa-scales.json', 300000);
export const alerts = () => j('/products/alerts.json', 300000);
export const ovation = () => j('/json/ovation_aurora_latest.json', 300000);
export async function animation(name) {
  const rows = await j(`/products/animations/${name}.json`, 300000);
  return rows.map((r) => SWPC + r.url);
}
// NASA DONKI coronal mass ejection analyses.
export async function cmes(days = 14) {
  const day = (d) => d.toISOString().slice(0, 10);
  const q = `startDate=${day(new Date(Date.now() - days * 86400000))}&endDate=${day(new Date())}&mostAccurateOnly=true`;
  try {
    return await getJSON(`https://kauai.ccmc.gsfc.nasa.gov/DONKI/WS/get/CMEAnalysis?${q}`, 600000);
  } catch {
    return getJSON(`https://api.nasa.gov/DONKI/CMEAnalysis?${q}&api_key=DEMO_KEY`, 600000);
  }
}
