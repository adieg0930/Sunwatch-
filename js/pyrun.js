// Pyodide loader and the bridge between browser images and NumPy.
import { el } from './util.js';
import { byId, imageURL } from './sources.js';
import { ephemeris } from './physics.js';

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let ready, manifest;

export function python(status = () => {}) {
  ready ??= (async () => {
    status('Downloading Python (first run only)...');
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = PYODIDE + 'pyodide.js';
      s.onload = ok; s.onerror = () => fail(new Error('Could not load Pyodide'));
      document.head.append(s);
    });
    const py = await window.loadPyodide({ indexURL: PYODIDE });
    status('Loading NumPy...');
    await py.loadPackage('numpy');
    const res = await fetch('py/solar.py');
    if (!res.ok) throw new Error('py/solar.py is missing');
    py.FS.writeFile('solar.py', await res.text());
    await py.runPythonAsync('import solar, numpy as np');
    return py;
  })();
  ready.catch(() => { ready = undefined; });
  return ready;
}

const loadImage = (url) => new Promise((ok, fail) => {
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => ok(im);
  im.onerror = () => fail(new Error('blocked or unavailable'));
  im.src = url;
});

function pixels(im, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, size, size);
  return g.getImageData(0, 0, size, size).data;
}

const loadManifest = () => (manifest ??= fetch('data/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : { frames: [] })).catch(() => ({ frames: [] })));

export async function mirroredTimes(sourceId) {
  const times = (await loadManifest()).frames.filter((f) => f.source === Number(sourceId)).map((f) => +new Date(f.date));
  return [...new Set(times)].sort((a, b) => a - b).map((t) => new Date(t));
}

// Newest mirrored frame for a source, so default times match what analysis can read.
export async function latestMirrored(sourceId) {
  const times = (await loadManifest()).frames.filter((f) => f.source === Number(sourceId)).map((f) => +new Date(f.date));
  return times.length ? new Date(Math.max(...times)) : null;
}

// Order: copy mirrored by GitHub Actions (same origin), then a direct CORS request.
export async function getFrame(sourceId, date, size = 1024, toleranceH = 3) {
  const src = byId(sourceId);
  const near = (await loadManifest()).frames
    .filter((f) => f.source === Number(sourceId))
    .map((f) => ({ ...f, gap: Math.abs(new Date(f.date) - date) }))
    .sort((a, b) => a.gap - b.gap)[0];
  let url, when = date, origin;
  if (near && near.gap <= toleranceH * 3600000) { url = 'data/' + near.file; when = new Date(near.date); origin = 'mirrored copy'; }
  else { url = imageURL(src, date, size); origin = 'Helioviewer'; }
  let im;
  try { im = await loadImage(url); }
  catch { throw new Error(`${src.name} at ${date.toISOString().slice(0, 16)}Z could not be read for analysis. Use a mirrored time (see About) or upload an image file.`); }
  return frameFrom(im, size, when, src.name, src.scale, origin);
}

export function frameFrom(im, size, date, name, scale, origin) {
  const e = ephemeris(date);
  // Known geometry for mirrored/Helioviewer frames; uploads are fitted in Python.
  const R = scale ? (e.radiusArcsec / scale) * (size / 1024) : null;
  return { rgba: pixels(im, size), size, iso: date.toISOString(), name, origin, R, B0: e.B0, L0: e.L0 };
}

export async function fileFrame(file, size, date) {
  const im = await loadImage(URL.createObjectURL(file));
  return frameFrom(im, size, date, file.name, null, 'your upload');
}

export async function run(code, frames, params, status) {
  const py = await python(status);
  status('Running...');
  const jsFrames = frames.map(({ rgba, ...meta }) => ({ ...meta, rgba: new Uint8Array(rgba.buffer) }));
  py.globals.set('_frames', py.toPy(jsFrames));
  py.globals.set('_params', py.toPy(params));
  py.globals.set('_code', code);
  const out = [];
  py.setStdout({ batched: (s) => out.push(s) });
  const json = await py.runPythonAsync('solar.execute(_code, _frames, _params)');
  const result = JSON.parse(json);
  result.stdout = out.join('\n');
  status('Done.');
  return result;
}

export function showResult(host, r) {
  host.innerHTML = '';
  if (r.stdout) { const p = document.createElement('pre'); p.textContent = r.stdout; host.append(p); }
  for (const img of r.images ?? []) {
    const bytes = Uint8ClampedArray.from(atob(img.data), (c) => c.charCodeAt(0));
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d').putImageData(new ImageData(bytes, img.width, img.height), 0, 0);
    const save = el('<button>Save PNG</button>');
    save.onclick = () => { const a = document.createElement('a'); a.href = c.toDataURL(); a.download = 'result.png'; a.click(); };
    host.append(c, el('<br>'), save);
  }
  if (r.table?.length) {
    const t = el('<div class="scroll"><table></table></div>');
    const keys = Object.keys(r.table[0]);
    for (const row of [keys, ...r.table.map((x) => keys.map((k) => x[k]))]) {
      const tr = t.firstChild.insertRow();
      row.forEach((v) => { tr.insertCell().textContent = v; });
    }
    host.append(t);
  }
  return r.series;
}
