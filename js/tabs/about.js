export function render(root) {
  root.innerHTML = `
  <div class="panel"><h3>Data sources</h3><ul>
    <li>NOAA SWPC JSON and image services (services.swpc.noaa.gov)</li>
    <li>Helioviewer API (api.helioviewer.org) for SDO, SOHO, STEREO, GOES, SOLAR-1, PROBA2, Hinode and more</li>
    <li>NASA DONKI for CME analyses</li><li>Pyodide for in-browser Python</li></ul></div>
  <div class="panel"><h3>Image analysis and "mirrored times"</h3>
    <p>Browsers only let scripts read pixels from another site if that site allows it. The GitHub Actions workflow therefore
    copies a small set of recent images into <code>data/</code> on each deploy, and the lab uses those first.
    For other times it asks Helioviewer directly, which may be refused. You can always upload an image.</p></div>
  <div class="panel"><h3>Limits</h3><p>Educational tool, not an operational forecast. For warnings use spaceweather.gov.
    Image-based measurements come from compressed 8-bit pictures, not calibrated science data.</p></div>`;
}
