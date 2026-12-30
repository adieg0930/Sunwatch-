import { $, $$ } from './util.js';
const tabs = {
  dashboard: () => import('./tabs/dashboard.js'),
  weather: () => import('./tabs/weather.js'),
  imagery: () => import('./tabs/imagery.js'),
  tools: () => import('./tabs/tools.js'),
  lab: () => import('./tabs/lab.js'),
  tracker: () => import('./tabs/tracker.js'),
  about: () => import('./tabs/about.js'),
};
let cleanup;
async function show() {
  const name = tabs[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  cleanup?.(); cleanup = undefined;
  $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  const view = $('#view');
  const host = document.createElement('div');
  view.replaceChildren(host);
  const mod = await tabs[name]();
  if (host.isConnected) cleanup = mod.render(host);
}
$('#nav').onclick = (e) => { if (e.target.dataset.tab) location.hash = e.target.dataset.tab; };
addEventListener('hashchange', show);
setInterval(() => { $('#clock').textContent = new Date().toISOString().slice(11, 19) + ' UTC'; }, 1000);
show();
