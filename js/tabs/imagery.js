import { el, $, fmt, fmtT, parseT, esc, getJSON } from '../util.js';
import { SOURCES, byId, imageURL } from '../sources.js';
import { ephemeris, diskToLatLon, latLonToDisk, rotationRate, regionLongitude, RSUN_KM } from '../physics.js';
import * as data from '../data.js';

const state = { a: 11, b: 19, mode: 'single', offsetH: 6, date: null, grid: false, ar: false };

export function render(root) {
  let playTimer, runId = 0;
  const floor = (d) => new Date(Math.floor(d / 600000) * 600000);
  state.date ??= floor(Date.now() - 3600000);
  const options = (sel) => Object.entries(SOURCES.reduce((m, s) => ((m[s.group] ??= []).push(s), m), {})).map(([g, list]) =>
    `<optgroup label="${g}">${list.map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${s.name}</option>`).join('')}</optgroup>`).join('');

  root.innerHTML = `
  <div class="panel">
    <div class="row"><select id="a">${options(state.a)}</select>
      ${['single', 'swipe', 'blink', 'difference', 'wall'].map((m) => `<button data-mode="${m}">${m}</button>`).join('')}</div>
    <div class="row" id="brow"><span class="muted">Second image</span><select id="b">${options(state.b)}</select>
      <span class="muted">hours earlier</span><input id="off" type="number" step="0.25" style="width:80px" value="${state.offsetH}"></div>
    <div class="row">
      <button data-step="-24">-1 d</button><button data-step="-1">-1 h</button>
      <input id="date" type="datetime-local"><span class="muted">UTC</span>
      <button data-step="1">+1 h</button><button data-step="24">+1 d</button><button id="now">Latest</button></div>
    <div class="row">
      <label><input type="checkbox" id="grid"> Coordinate grid</label>
      <label><input type="checkbox" id="ar"> Active regions</label>
      <label class="muted">Zoom <input type="range" id="zoom" min="1" max="6" step="0.25" value="1"></label>
      <label class="muted">Brightness <input type="range" id="bri" min="50" max="220" value="100"></label>
      <label class="muted">Contrast <input type="range" id="con" min="50" max="220" value="100"></label></div>
  </div>
  <div class="panel">
    <div class="viewer"><div class="stage"><img class="a" alt=""><img class="b" alt=""><canvas width="1024" height="1024"></canvas></div></div>
    <div class="wall" hidden></div>
    <div class="row" id="swiperow" style="margin-top:8px"><input type="range" id="swipe" min="0" max="100" value="50" style="flex:1"></div>
    <div id="caption" class="muted"></div>
    <div id="readout" class="muted">Tap the image for coordinates. Tap twice to measure a distance.</div>
    <div class="row"><a class="btn" id="full" target="_blank" rel="noopener">Open full image</a></div>
  </div>
  <div class="panel"><h3>Time-lapse</h3>
    <div class="row">
      <select id="step"><option value="0.25">15 min</option><option value="0.5">30 min</option><option value="1" selected>1 hour</option><option value="3">3 hours</option><option value="6">6 hours</option><option value="24">1 day</option></select>
      <select id="frames"><option>8</option><option selected>12</option><option>24</option><option>48</option></select>
      <label class="muted">Speed <input type="range" id="fps" min="2" max="20" value="7"></label>
      <button id="play">Load &amp; play</button><button id="stop">Stop</button></div>
    <div class="muted" id="playinfo"></div></div>`;

  const imgA = $('img.a', root), imgB = $('img.b', root), canvas = $('canvas', root), g = canvas.getContext('2d');
  const viewer = $('.viewer', root), stage = $('.stage', root), wall = $('.wall', root);
  let points = [], regions = [], zoom = 1, pan = { x: 0, y: 0 }, blinkTimer;
  data.regions().then((r) => { regions = r; overlay(); }).catch(() => {});

  const dateB = () => new Date(+state.date - state.offsetH * 3600000);
  function stop() { runId++; clearInterval(playTimer); }

  function update() {
    stop();
    const src = byId(state.a), other = byId(state.b);
    const mode = state.mode;
    root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('#date', root).value = state.date.toISOString().slice(0, 16);
    $('#brow', root).hidden = mode === 'single' || mode === 'wall';
    $('#swiperow', root).hidden = mode !== 'swipe';
    viewer.hidden = mode === 'wall';
    wall.hidden = mode !== 'wall';
    viewer.classList.toggle('diff', mode === 'difference');
    clearInterval(blinkTimer);
    points = [];
    if (mode === 'wall') {
      wall.replaceChildren(...SOURCES.filter((s) => s.group !== 'Archives').map((s) => {
        const f = el(`<figure><img loading="lazy" src="${imageURL(s, state.date, 512)}" alt="${s.name}"><figcaption class="muted">${s.name}</figcaption></figure>`);
        f.querySelector('img').onclick = () => { state.a = s.id; state.mode = 'single'; $('#a', root).value = s.id; update(); };
        return f;
      }));
      $('#caption', root).textContent = `${fmtT(state.date)} UTC (nearest available frame per instrument)`;
      return;
    }
    const caption = $('#caption', root);
    caption.textContent = 'Loading from Helioviewer...';
    imgA.src = imageURL(src, state.date);
    imgA.onload = () => { caption.textContent = `${src.name}, ${fmtT(state.date)} UTC requested. ${src.note}`; showActual(src, state.date); };
    imgA.onerror = () => { caption.textContent = 'No image returned for this source and time.'; };
    imgB.hidden = mode === 'single';
    if (mode !== 'single') imgB.src = imageURL(other, dateB());
    imgB.style.clipPath = mode === 'swipe' ? `inset(0 0 0 ${$('#swipe', root).value}%)` : '';
    imgB.style.opacity = 1;
    if (mode === 'blink') { let on = true; blinkTimer = setInterval(() => { imgB.style.opacity = (on = !on) ? 1 : 0; }, 600); }
    $('#full', root).href = imageURL(src, state.date, 2048);
    overlay();
  }

  async function showActual(src, date) {
    try {
      const r = await getJSON(`https://api.helioviewer.org/v2/getClosestImage/?date=${date.toISOString().slice(0, 19)}Z&sourceId=${src.id}`);
      if (r.date && src.id === state.a) $('#caption', root).textContent = `${src.name}, observed ${r.date} UTC. ${src.note}`;
    } catch { /* optional information */ }
  }

  // Pixel coordinates on the 1024 canvas for a disk position in solar radii.
  const geometry = () => {
    const e = ephemeris(state.date), src = byId(state.a);
    return { e, src, R: e.radiusArcsec / src.scale };
  };

  function overlay() {
    g.clearRect(0, 0, 1024, 1024);
    const { e, src, R } = geometry();
    const earth = src.view === 'earth';
    const P = (p) => [512 + p.x * R, 512 - p.y * R];
    g.lineWidth = 1.5; g.font = '28px system-ui';
    if (state.grid && earth) {
      g.strokeStyle = '#ffffff66';
      const path = (fn) => {
        g.beginPath(); let pen = false;
        for (let t = -90; t <= 90; t += 3) {
          const p = fn(t);
          if (!p.visible) { pen = false; continue; }
          if (pen) g.lineTo(...P(p)); else g.moveTo(...P(p));
          pen = true;
        }
        g.stroke();
      };
      for (let lat = -60; lat <= 60; lat += 15) path((t) => latLonToDisk(lat, t, e.B0));
      for (let lon = -75; lon <= 75; lon += 15) path((t) => latLonToDisk(t, lon, e.B0));
      g.beginPath(); g.arc(512, 512, R, 0, 7); g.stroke();
    }
    if (state.ar && earth) {
      for (const r of regions) {
        // NOAA locations are positive to the west; rotate from the report time.
        const days = (state.date - parseT(r.observed_date.slice(0, 10) + 'T00:00') - 86400000) / 86400000;
        if (Math.abs(days) > 5) continue;
        const p = latLonToDisk(r.latitude, regionLongitude(r) + rotationRate(r.latitude) * days, e.B0);
        if (!p.visible) continue;
        const [x, y] = P(p);
        g.strokeStyle = g.fillStyle = '#ffe066';
        g.beginPath(); g.arc(x, y, 22, 0, 7); g.stroke();
        g.fillText(`AR ${r.region}`, x + 24, y - 6);
      }
    }
    if (points.length) {
      g.strokeStyle = g.fillStyle = '#6ee7ff';
      for (const [x, y] of points) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); }
      if (points.length === 2) { g.beginPath(); g.moveTo(...points[0]); g.lineTo(...points[1]); g.stroke(); }
    }
    if (earth) { // Earth to scale
      const er = (6371 / RSUN_KM) * R;
      g.fillStyle = '#4ea8ff'; g.beginPath(); g.arc(40, 984, er, 0, 7); g.fill();
      g.fillText('Earth to scale', 40 + er + 8, 990);
    }
  }

  function applyView() {
    const w = viewer.clientWidth;
    pan.x = Math.min(0, Math.max(w * (1 - zoom), pan.x));
    pan.y = Math.min(0, Math.max(w * (1 - zoom), pan.y));
    stage.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${zoom})`;
    viewer.style.touchAction = zoom > 1 ? 'none' : 'pan-y';
  }
  let drag = null;
  viewer.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false }; viewer.setPointerCapture(e.pointerId); };
  viewer.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) { pan = { x: drag.px + dx, y: drag.py + dy }; applyView(); }
  };
  viewer.onpointercancel = () => { drag = null; };
  viewer.onpointerup = (ev) => {
    const tap = drag && !drag.moved; drag = null;
    if (!tap) return;
    const box = stage.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * 1024, y = ((ev.clientY - box.top) / box.height) * 1024;
    points = points.length === 1 ? [points[0], [x, y]] : [[x, y]];
    const { e, src, R } = geometry();
    const dx = (x - 512) / R, dy = (512 - y) / R, r = Math.hypot(dx, dy);
    let text = `${fmt(r, 2)} solar radii from disk center`;
    const ll = src.view === 'earth' && diskToLatLon(dx, dy, e.B0);
    if (ll) text = `Lat ${fmt(ll.lat)}°, Lon ${fmt(ll.lon)}° (W+), Carrington ${fmt((ll.lon + e.L0 + 360) % 360)}°`;
    else if (src.view === 'earth') text += `, ${fmt(((r - 1) * RSUN_KM) / 1000, 0)} thousand km above the limb (plane of sky)`;
    if (points.length === 2) {
      const km = (Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]) / R) * RSUN_KM;
      text += ` | distance ${Math.round(km).toLocaleString()} km = ${fmt(km / 12742)} Earth diameters (projected)`;
    }
    $('#readout', root).textContent = text;
    overlay();
  };

  root.onchange = (e) => {
    const { id, value, checked } = e.target;
    if (id === 'a' || id === 'b') state[id] = Number(value);
    else if (id === 'off') state.offsetH = Number(value);
    else if (id === 'date') { if (value) state.date = new Date(value + 'Z'); }
    else if (id === 'grid' || id === 'ar') { state[id] = checked; overlay(); return; }
    else return;
    update();
  };
  root.oninput = (e) => {
    if (e.target.id === 'zoom') { zoom = Number(e.target.value); applyView(); }
    if (e.target.id === 'swipe') imgB.style.clipPath = `inset(0 0 0 ${e.target.value}%)`;
    if (e.target.id === 'bri' || e.target.id === 'con') {
      const f = `brightness(${$('#bri', root).value}%) contrast(${$('#con', root).value}%)`;
      stage.style.filter = wall.style.filter = f;
    }
  };
  root.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) { state.mode = b.dataset.mode; update(); }
    if (b.dataset.step) { state.date = new Date(+state.date + b.dataset.step * 3600000); update(); }
    if (b.id === 'now') { state.date = floor(Date.now() - 3600000); update(); }
    if (b.id === 'stop') { stop(); $('#playinfo', root).textContent = 'Stopped.'; }
    if (b.id === 'play') {
      if (state.mode === 'wall') state.mode = 'single';
      update();
      const run = runId, info = $('#playinfo', root), src = byId(state.a);
      const step = Number($('#step', root).value), n = Number($('#frames', root).value);
      const end = +state.date;
      const frames = [];
      // Sequential loading is slower but polite to the Helioviewer servers.
      for (let i = n - 1; i >= 0 && run === runId; i--) {
        const date = new Date(end - i * step * 3600000);
        const url = imageURL(src, date);
        const ok = await new Promise((res) => { const im = new Image(); im.onload = () => res(true); im.onerror = () => res(false); im.src = url; });
        if (ok) frames.push({ url, date });
        info.textContent = `Loaded ${n - i}/${n}`;
      }
      if (run !== runId || !frames.length) return;
      imgA.onload = null;
      let k = 0;
      const tick = () => {
        if (run !== runId) return;
        imgA.src = frames[k].url; info.textContent = `${src.name} ${fmtT(frames[k].date)} UTC`;
        k = (k + 1) % frames.length;
        playTimer = setTimeout(tick, 1000 / Number($('#fps', root).value));
      };
      tick();
    }
  };
  $('#grid', root).checked = state.grid;
  $('#ar', root).checked = state.ar;
  update();
  return () => { stop(); clearTimeout(playTimer); clearInterval(blinkTimer); };
}
