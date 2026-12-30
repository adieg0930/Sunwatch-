// Small dependency-free canvas chart: one y-axis, line or bar, log option, crosshair tooltip.
import { el, fmtT, downloadCSV, esc } from './util.js';

const INK = '#93a0bb', GRID = '#1f2940';
export const COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500'];

export function chart(host, { title, series, log = false, bars = false, yLabel = '', min, max, lines = [], csv }) {
  const node = el(`<div class="chart">
    <div class="row"><b>${esc(title)}</b><span class="muted">${esc(yLabel)}</span></div>
    <div class="legend"></div><canvas></canvas><div class="tip"></div></div>`);
  host.append(node);
  series = series.map((s, i) => ({ color: COLORS[i], ...s, data: s.data.filter((p) => Number.isFinite(p.y) && (!log || p.y > 0)) }));
  if (series.length > 1) node.querySelector('.legend').innerHTML = series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');
  if (csv) {
    const b = el('<button style="margin-left:auto">CSV</button>');
    b.onclick = () => downloadCSV(csv, series.flatMap((s) => s.data.map((p) => ({ series: s.name, time: p.x, value: p.y }))));
    node.querySelector('.row').append(b);
  }
  const canvas = node.querySelector('canvas');
  const tip = node.querySelector('.tip');
  const all = series.flatMap((s) => s.data);
  if (!all.length) { canvas.replaceWith(el('<div class="muted">No data in this window.</div>')); return; }
  const xs = all.map((p) => +p.x), ys = all.map((p) => p.y);
  const reduce = (a, f) => a.reduce((m, v) => f(m, v));
  const x0 = reduce(xs, Math.min), x1 = reduce(xs, Math.max);
  const tr = (v) => (log ? Math.log10(v) : v);
  let y0 = tr(min ?? reduce(ys, Math.min)), y1 = tr(max ?? reduce(ys, Math.max));
  if (log) { y0 = Math.floor(y0); y1 = Math.ceil(y1); }
  if (bars && min === undefined) y0 = Math.min(0, y0);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const isTime = all[0].x instanceof Date;
  const xLabel = (v) => (isTime ? fmtT(v).slice(5) : +v.toFixed(2));
  const L = 46, R = 8, T = 6, B = 22;
  let W = 0, H = 0, hoverX = null;
  const px = (x) => L + ((x - x0) / (x1 - x0 || 1)) * (W - L - R);
  const py = (y) => T + (1 - (tr(y) - y0) / (y1 - y0)) * (H - T - B);

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W) return;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext('2d');
    g.scale(dpr, dpr);
    g.font = '11px system-ui';
    g.strokeStyle = GRID; g.fillStyle = INK; g.lineWidth = 1;
    const ticks = log ? Array.from({ length: y1 - y0 + 1 }, (_, i) => 10 ** (y0 + i)) : Array.from({ length: 5 }, (_, i) => y0 + ((y1 - y0) * i) / 4);
    for (const v of ticks) {
      const y = py(v);
      g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke();
      g.textAlign = 'right';
      g.fillText(log ? v.toExponential(0) : +v.toFixed(Math.abs(y1 - y0) < 10 ? 1 : 0), L - 4, y + 3);
    }
    const long = x1 - x0 > 3 * 365 * 86400000;
    for (let i = 0; i <= 3; i++) {
      const t = x0 + ((x1 - x0) * i) / 3;
      g.textAlign = i === 0 ? 'left' : i === 3 ? 'right' : 'center';
      g.fillText(isTime && long ? new Date(t).getUTCFullYear() : xLabel(t), px(t), H - 6);
    }
    for (const l of lines) {
      if (tr(l.y) < y0 || tr(l.y) > y1) continue;
      g.setLineDash([4, 4]); g.strokeStyle = INK;
      g.beginPath(); g.moveTo(L, py(l.y)); g.lineTo(W - R, py(l.y)); g.stroke();
      g.setLineDash([]); g.textAlign = 'left'; g.fillText(l.label, L + 3, py(l.y) - 3);
    }
    g.save();
    g.beginPath(); g.rect(L, T, W - L - R, H - T - B); g.clip();
    for (const s of series) {
      if (bars) {
        const w = Math.max(1, (W - L - R) / s.data.length - 2);
        const base = py(log ? 10 ** y0 : Math.max(0, y0));
        for (const p of s.data) {
          g.fillStyle = p.color ?? s.color;
          g.fillRect(px(+p.x) - w / 2, Math.min(py(p.y), base), w, Math.abs(base - py(p.y)));
        }
        continue;
      }
      g.strokeStyle = s.color; g.lineWidth = 1.8; g.beginPath();
      // Downsample long series to about two points per pixel, keeping peaks.
      const step = Math.max(1, Math.floor(s.data.length / (W * 2)));
      for (let i = 0; i < s.data.length; i += step) {
        let p = s.data[i];
        for (let k = i + 1; k < Math.min(i + step, s.data.length); k++) if (s.data[k].y > p.y) p = s.data[k];
        if (i) g.lineTo(px(+p.x), py(p.y)); else g.moveTo(px(+p.x), py(p.y));
      }
      g.stroke();
    }
    g.restore();
    if (hoverX !== null) {
      g.strokeStyle = INK; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px(hoverX), T); g.lineTo(px(hoverX), H - B); g.stroke();
    }
  }

  canvas.onpointermove = canvas.onpointerdown = (e) => {
    const t = x0 + ((e.offsetX - L) / (W - L - R)) * (x1 - x0);
    const near = series.filter((s) => s.data.length).map((s) => ({ s, p: s.data.reduce((a, b) => (Math.abs(b.x - t) < Math.abs(a.x - t) ? b : a)) }));
    hoverX = +near[0].p.x;
    tip.innerHTML = `${isTime ? fmtT(hoverX) + ' UTC' : +hoverX.toFixed(3)}<br>` + near.map(({ s, p }) => `${esc(s.name)}: <b>${log ? p.y.toExponential(2) : +p.y.toFixed(2)}</b>`).join('<br>');
    tip.style.display = 'block';
    tip.style.left = e.offsetX > W / 2 ? '50px' : '';
    tip.style.right = e.offsetX > W / 2 ? '' : '8px';
    draw();
  };
  canvas.onpointerleave = () => { hoverX = null; tip.style.display = 'none'; draw(); };
  new ResizeObserver(draw).observe(canvas);
}
