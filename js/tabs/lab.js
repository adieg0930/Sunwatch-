import { el, $, esc } from '../util.js';
import { chart } from '../charts.js';
import { SOURCES } from '../sources.js';
import { run, getFrame, fileFrame, showResult, latestMirrored } from '../pyrun.js';

// [file, label, source id, number of frames, hours between frames, help]
const RECIPES = [
  ['sunspots', 'Sunspot detector', 18, 1, 0, 'Removes limb darkening, labels dark regions, gives latitude, longitude and area.'],
  ['coronal_holes', 'Coronal-hole finder', 11, 1, 0, 'Dark-region mask on AIA 193 with fractional disk coverage.'],
  ['composite', 'False-color composite', 9, 3, 0, 'Image 1, 2, 3 become red, green, blue.'],
  ['difference', 'Running difference', 11, 2, 1, 'What changed between two times: dimmings, waves, eruptions.'],
  ['enhance', 'Fine-structure enhancer', 10, 1, 0, 'Multi-scale unsharp mask for loops.'],
  ['limb_darkening', 'Limb-darkening fit', 18, 1, 0, 'Fits I(μ)/I(1) = 1 - u(1-μ) - v(1-μ)².'],
  ['polar', 'Polar unwrap', 10, 1, 0, 'Unrolls the limb so prominences and loops lie flat.'],
  ['time_distance', 'Time-distance slice', 11, 8, 1, 'Stacks a radial slit over time to show motion.'],
  ['lightcurve', 'Image light curve', 9, 8, 1, 'Disk brightness through a sequence.'],
  ['magnetogram', 'Polarity map', 19, 1, 0, 'Strong positive and negative field areas. Display values, not gauss.'],
  ['custom', 'Your own script', 11, 1, 0, 'frames, images, params and solar are available.'],
];

export function render(root) {
  const now = new Date(Math.floor(Date.now() / 3600000) * 3600000 - 3600000).toISOString().slice(0, 16);
  const opts = SOURCES.filter((s) => s.view === 'earth').map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  root.innerHTML = `
  <div class="panel"><h3>Python lab</h3><div class="muted">CPython and NumPy run in your browser (Pyodide).</div>
    <div class="row" id="recipes">${RECIPES.map((r, i) => `<button data-i="${i}">${r[1]}</button>`).join('')}</div><div id="help" class="muted"></div></div>
  <div class="panel"><h3>Inputs</h3>
    <div class="row"><span class="muted">Last frame (UTC)</span><input id="date" type="datetime-local" value="${now}">
      <select id="size"><option value="512">512 px (fast)</option><option value="1024" selected>1024 px</option></select></div>
    <div id="inputs"></div>
    <div class="row"><span class="muted">Or upload your own images:</span><input id="files" type="file" accept="image/*" multiple></div>
    <div class="row"><label>Threshold <input id="thr" type="number" step="0.01" style="width:90px"></label></div></div>
  <div class="panel"><h3>Script</h3><textarea id="code" spellcheck="false"></textarea>
    <div class="row"><button id="run" class="on">Run</button><span id="status" class="muted"></span></div></div>
  <div class="panel"><h3>Results</h3><div id="out" class="muted">Press Run.</div></div>`;

  let current;
  async function choose(i) {
    current = RECIPES[i];
    const [file, , source, count, gap, help] = current;
    root.querySelectorAll('[data-i]').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
    $('#help', root).textContent = help;
    $('#thr', root).value = { sunspots: 0.88, coronal_holes: 0.45 }[file] ?? '';
    const box = $('#inputs', root);
    box.innerHTML = '';
    const defaults = file === 'composite' ? [12, 11, 10] : Array(count).fill(source);
    // Sequences share one source selector; composites and pairs get one each.
    const n = count > 3 ? 1 : count;
    for (let k = 0; k < n; k++) {
      const row = el(`<div class="row"><select class="src">${opts}</select><span class="muted">${count > 3 ? `x ${count} frames, ${gap} h apart` : `${(count - 1 - k) * gap} h before`}</span></div>`);
      row.querySelector('select').value = defaults[k];
      box.append(row);
    }
    const newest = await latestMirrored(file === 'composite' ? 11 : source);
    if (newest && current[0] === file) $('#date', root).value = newest.toISOString().slice(0, 16);
    const res = await fetch(`py/recipes/${file}.py`);
    if (current[0] === file) $('#code', root).value = res.ok ? await res.text() : '# recipe file missing';
  }

  $('#recipes', root).onclick = (e) => { if (e.target.dataset.i) choose(Number(e.target.dataset.i)); };
  $('#run', root).onclick = async (e) => {
    const status = (s) => { $('#status', root).textContent = s; };
    const out = $('#out', root);
    e.target.disabled = true;
    out.textContent = '';
    try {
      const [, , , count, gap] = current;
      const size = Number($('#size', root).value);
      const end = new Date($('#date', root).value + 'Z');
      const uploads = [...$('#files', root).files].sort((a, b) => a.name.localeCompare(b.name));
      const picks = [...root.querySelectorAll('.src')].map((s) => Number(s.value));
      const frames = [];
      status('Fetching images...');
      if (uploads.length) {
        for (const f of uploads) frames.push(await fileFrame(f, size, end));
      } else {
        for (let k = 0; k < count; k++) {
          const date = new Date(+end - (count - 1 - k) * gap * 3600000);
          frames.push(await getFrame(picks[picks.length === 1 ? 0 : k], date, size, gap ? gap / 2 : 3));
          status(`Fetched ${k + 1}/${count}`);
        }
      }
      if (frames.length < Math.min(count, 2)) throw new Error('This recipe needs at least two images.');
      const thr = parseFloat($('#thr', root).value);
      const result = await run($('#code', root).value, frames, Number.isFinite(thr) ? { threshold: thr } : {}, status);
      out.className = '';
      const series = showResult(out, result);
      out.prepend(el(`<div class="muted">${frames.map((f) => esc(`${f.name} ${f.iso.slice(0, 16)}Z (${f.origin})`)).join('<br>')}</div>`));
      if (series) {
        chart(out, { title: series.title, series: series.series.map((s) => ({ name: s.name, data: s.x.map((x, i) => ({ x: series.time ? new Date(x) : x, y: s.y[i] })) })) });
      }
    } catch (err) {
      status('');
      out.innerHTML = `<pre class="err">${esc(err.message)}</pre>`;
    } finally { e.target.disabled = false; }
  };
  choose(0);
}
