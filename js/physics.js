// Pure functions (no DOM) so they can be unit tested with `node --test`.
export const RSUN_KM = 695700;
export const AU_KM = 149597870.7;
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const mod = (a, n) => ((a % n) + n) % n;

export const julian = (date) => date.getTime() / 86400000 + 2440587.5;

// Meeus, Astronomical Algorithms ch. 29 (physical ephemeris of the Sun).
export function ephemeris(date) {
  const jd = julian(date);
  const T = (jd - 2451545) / 36525;
  const L = 280.46646 + 36000.76983 * T;
  const M = (357.52911 + 35999.05029 * T) * D2R;
  const e = 0.016708634 - 0.000042037 * T;
  const C = (1.914602 - 0.004817 * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const trueLong = L + C;
  const omega = (125.04 - 1934.136 * T) * D2R;
  const app = trueLong - 0.00569 - 0.00478 * Math.sin(omega);
  const I = 7.25 * D2R;
  const K = 73.6667 + (1.3958333 * (jd - 2396758)) / 36525;
  const x = (app - K) * D2R;
  const B0 = Math.asin(Math.sin(x) * Math.sin(I)) * R2D;
  const eta = Math.atan2(-Math.sin(x) * Math.cos(I), -Math.cos(x)) * R2D;
  const theta = ((jd - 2398220) * 360) / 25.38;
  const L0 = mod(eta - theta, 360);
  const eps = (23.4392911 - 0.0130042 * T) * D2R;
  const lam = app * D2R;
  const P = (Math.atan(-Math.cos(lam) * Math.tan(eps)) + Math.atan(-Math.cos((trueLong - K) * D2R) * Math.tan(I))) * R2D;
  const distAU = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(M + C * D2R));
  return { B0, L0, P, distAU, radiusArcsec: 959.63 / distAU, carringtonRotation: Math.floor((jd - 2398140.227) / 27.2752316) };
}

// x east->west = right, y north = up, in units of solar radii.
export function diskToLatLon(x, y, B0) {
  const rho = Math.hypot(x, y);
  if (rho > 1) return null;
  const c = Math.asin(rho);
  const b = B0 * D2R;
  const lat = Math.asin(Math.cos(c) * Math.sin(b) + (rho ? (y * Math.sin(c) * Math.cos(b)) / rho : 0));
  const lon = Math.atan2(x * (rho ? Math.sin(c) / rho : 1), Math.cos(c) * Math.cos(b) - (rho ? (y * Math.sin(c) * Math.sin(b)) / rho : 0));
  return { lat: lat * R2D, lon: lon * R2D };
}

export function latLonToDisk(lat, lon, B0) {
  const p = lat * D2R, l = lon * D2R, b = B0 * D2R;
  return {
    x: Math.cos(p) * Math.sin(l),
    y: Math.sin(p) * Math.cos(b) - Math.cos(p) * Math.cos(l) * Math.sin(b),
    visible: Math.sin(p) * Math.sin(b) + Math.cos(p) * Math.cos(l) * Math.cos(b) > 0,
  };
}

// West-positive longitude of a NOAA region. The feed's numeric field is negative for west.
export function regionLongitude(r) {
  const m = /([EW])(\d{2})$/.exec(r.location ?? '');
  return m ? (m[1] === 'W' ? 1 : -1) * Number(m[2]) : -r.longitude;
}
// Could a CME cone (direction lon/lat, half-angle) include the Sun-Earth line?
export function earthDirected({ longitude, latitude, halfAngle }) {
  if (longitude == null || latitude == null || halfAngle == null) return false;
  return Math.acos(Math.cos(latitude * D2R) * Math.cos(longitude * D2R)) * R2D <= halfAngle;
}

// Synodic differential rotation, degrees per day (Snodgrass & Ulrich 1990).
export function rotationRate(lat) {
  const s2 = Math.sin(lat * D2R) ** 2;
  return 14.713 - 2.396 * s2 - 1.787 * s2 * s2 - 0.9856;
}

export function flareClass(flux) {
  if (!(flux > 0)) return '-';
  const bands = [['X', 1e-4], ['M', 1e-5], ['C', 1e-6], ['B', 1e-7], ['A', 1e-8]];
  const [letter, base] = bands.find(([, b]) => flux >= b * 0.99999) ?? bands.at(-1);
  return letter + (flux / base).toFixed(1);
}
export const classToFlux = (s) => {
  const m = /^\s*([ABCMX])\s*(\d*\.?\d+)?\s*$/i.exec(s);
  if (!m) return NaN;
  return { A: 1e-8, B: 1e-7, C: 1e-6, M: 1e-5, X: 1e-4 }[m[1].toUpperCase()] * Number(m[2] ?? 1);
};
export const radioScale = (flux) => [1e-5, 5e-5, 1e-4, 1e-3, 2e-3].filter((t) => flux >= t * 0.99999).length;

// Drag-based model (Vrsnak et al. 2013). Returns transit hours and arrival speed.
export function dragModel({ v0, w = 400, gamma = 0.2e-7, r0 = 21.5 * RSUN_KM, r1 = AU_KM }) {
  const dv = v0 - w;
  const sign = Math.sign(dv);
  const r = (t) => r0 + (sign / gamma) * Math.log(1 + gamma * Math.abs(dv) * t) + w * t;
  let lo = 0, hi = 30 * 86400;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (r(mid) < r1) lo = mid; else hi = mid;
  }
  return { hours: hi / 3600, speed: w + dv / (1 + gamma * Math.abs(dv) * hi) };
}

export const dynamicPressure = (n, v) => 1.6726e-6 * n * v * v; // nPa
// Shue et al. 1998 magnetopause.
export function magnetopause(bz, pdyn) {
  const r0 = (10.22 + 1.29 * Math.tanh(0.184 * (bz + 8.14))) * pdyn ** (-1 / 6.6);
  const alpha = (0.58 - 0.007 * bz) * (1 + 0.024 * Math.log(pdyn));
  return { r0, alpha };
}
// Newell et al. 2007 coupling function (relative units).
export function newell(v, by, bz) {
  const bt = Math.hypot(by, bz);
  const theta = Math.atan2(by, bz);
  return v ** (4 / 3) * bt ** (2 / 3) * Math.abs(Math.sin(theta / 2)) ** (8 / 3);
}
export const alfvenSpeed = (bt, n) => (21.8 * bt) / Math.sqrt(n);
export function plasmaBeta(bt, n, tempK) {
  return (n * 1e6 * 1.380649e-23 * tempK) / ((bt * 1e-9) ** 2 / (2 * 4e-7 * Math.PI));
}
// Solar longitude (degrees west) magnetically connected to Earth.
export const parkerLongitude = (v) => (14.184 / 86400) * (AU_KM / v);
export const travelMinutes = (v, distKm = 1.5e6) => distKm / v / 60;
// Equatorward edge of the aurora in geomagnetic latitude for a given Kp (approximate).
export function auroraBoundary(kp) {
  const t = [66.5, 64.5, 62.4, 60.4, 58.3, 56.3, 54.2, 52.2, 50.1, 48.1];
  const k = Math.min(9, Math.max(0, kp));
  const i = Math.min(8, Math.floor(k));
  return t[i] + (t[i + 1] - t[i]) * (k - i);
}
// Centred-dipole approximation of geomagnetic latitude (pole near 80.8N 72.8W).
export function magneticLatitude(lat, lon) {
  const p = 80.8 * D2R, pl = -72.8 * D2R;
  return Math.asin(Math.sin(lat * D2R) * Math.sin(p) + Math.cos(lat * D2R) * Math.cos(p) * Math.cos(lon * D2R - pl)) * R2D;
}
