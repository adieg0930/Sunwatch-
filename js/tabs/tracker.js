import { el, $, esc } from '../util.js';
import { chart } from '../charts.js';
import { getFrame, run, showResult, latestMirrored, mirroredTimes } from '../pyrun.js';

const SCRIPT = `
tracks, table = [], []
for i, f in enumerate(frames):
    groups, mask, _ = solar.detect_spots(f, threshold=params["threshold"], min_area=params["min_area"])
    days = 0 if i == 0 else (f.time - frames[i - 1].time).total_seconds() / 86400
    free = list(tracks)
    for g in groups:
        def miss(t):
            gap = (f.time - t["time"]).total_seconds() / 86400
            s2 = np.sin(np.radians(t["lat"])) ** 2
            lon = t["lon"] + (13.727 - 2.396 * s2 - 1.787 * s2 ** 2) * gap
            return float(np.hypot(g["lat"] - t["lat"], g["lon"] - lon))
        best = min(free, key=miss, default=None)
        if best is not None and miss(best) < 8:
            free.remove(best)
        else:
            best = {"id": len(tracks) + 1}
            tracks.append(best)
        best.update(lat=g["lat"], lon=g["lon"], time=f.time)
        table.append({"track": best["id"], "time": f.iso[:16], "lat": round(g["lat"], 1),
                      "lon": round(g["lon"], 1), "area_msh": round(g["area"])})
    if i == len(frames) - 1:
        out = solar.blend(f.rgb, mask, (0, 220, 255))
        for g in groups:
            out = solar.ring(out, g["x"], g["y"], 20)
        result_image = out
result_table = table
`;

export function render(root) {
  const now = new Date(Math.floor(Date.now() / 3600000) * 3600000 - 3600000).toISOString().slice(0, 16);
  root.innerHTML = `
  <div class="panel"><h3>Sunspot tracker</h3><div class="muted">Detects spot groups on HMI continuum frames and follows them with differential rotation.</div>
    <div class="row"><span class="muted">Last frame (UTC)</span><input id="date" type="datetime-local" value="${now}"></div>
    <div class="row"><label>Days <select id="days"><option>3</option><option selected>7</option><option>10</option></select></label>
      <label>Threshold <input id="thr" type="number" step="0.01" value="0.88" style="width:90px"></label>
      <label>Min area (MSH) <input id="min" type="number" value="6" style="width:80px"></label></div>
    <div class="row"><button id="go" class="on">Detect &amp; track</button><span id="status" class="muted"></span></div></div>
  <div class="panel"><div id="out" class="muted">Results appear here.</div></div>`;
  latestMirrored(18).then((d) => { if (d) $('#date', root).value = d.toISOString().slice(0, 16); });
  $('#go', root).onclick = async (e) => {
    const status = (s) => { $('#status', root).textContent = s; };
    const out = $('#out', root);
    e.target.disabled = true;
    try {
      const end = new Date($('#date', root).value + 'Z'), days = Number($('#days', root).value);
      const frames = [];
      // Use the mirrored frames in the window; their spacing can be uneven.
      let times = (await mirroredTimes(18)).filter((t) => t <= +end + 3600000 && t >= end - (days - 0.5) * 86400000);
      if (times.length < 2) times = Array.from({ length: days }, (_, k) => new Date(+end - (days - 1 - k) * 86400000));
      for (const [i, time] of times.entries()) {
        status(`Fetching image ${i + 1}/${times.length}...`);
        frames.push(await getFrame(18, time, 1024, 0.5));
      }
      const r = await run(SCRIPT, frames, { threshold: Number($('#thr', root).value), min_area: Number($('#min', root).value) }, status);
      out.className = '';
      showResult(out, r);
      const ids = [...new Set((r.table ?? []).map((x) => x.track))];
      const biggest = ids.map((id) => r.table.filter((x) => x.track === id))
        .sort((a, b) => Math.max(...b.map((x) => x.area_msh)) - Math.max(...a.map((x) => x.area_msh))).slice(0, 4);
      const holder = el('<div></div>');
      out.prepend(holder);
      for (const [key, title] of [['area_msh', 'Area (MSH)'], ['lon', 'Longitude (°, west positive)']]) {
        chart(holder, { title, series: biggest.map((t) => ({ name: `Track ${t[0].track}`, data: t.map((x) => ({ x: new Date(x.time + 'Z'), y: x[key] })) })) });
      }
    } catch (err) {
      out.innerHTML = `<pre class="err">${esc(err.message)}</pre>`;
      status('');
    } finally { e.target.disabled = false; }
  };
}
