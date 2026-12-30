export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const el = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// SWPC timestamps are UTC but often lack a "Z".
export function parseT(s) {
  if (s instanceof Date) return s;
  let t = String(s).trim().replace(' ', 'T');
  if (/T\d/.test(t) && !/(Z|[+-]\d\d:?\d\d)$/.test(t)) t += 'Z';
  return new Date(t);
}
export const fmtT = (d) => (isNaN(d) ? '-' : new Date(d).toISOString().slice(0, 16).replace('T', ' '));
export const fmt = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : '-');

const cache = new Map();
export async function getJSON(url, maxAgeMs = 60000) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < maxAgeMs) return hit.p;
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  cache.set(url, { t: Date.now(), p });
  p.catch(() => cache.delete(url));
  return p;
}

// Run an async panel renderer; a failed feed only breaks its own panel.
export async function panel(node, fn) {
  node.innerHTML = '<span class="muted">Loading...</span>';
  try {
    await fn(node);
  } catch (e) {
    node.innerHTML = `<div class="err">Could not load this feed: ${esc(e.message)}</div>`;
    console.error(e);
  }
}

export function downloadCSV(name, rows) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const q = (v) => `"${String(v instanceof Date ? v.toISOString() : v ?? '').replace(/"/g, '""')}"`;
  const text = [keys.join(','), ...rows.map((r) => keys.map((k) => q(r[k])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
