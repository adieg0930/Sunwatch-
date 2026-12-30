# Sunwatch

A browser-based solar and space weather lab. Plain HTML, CSS and JavaScript: no build step.

## Features
- **Now:** X-ray flux, flares, active regions with combined flare odds, solar cycle, live SUVI
- **Space weather:** solar wind (SOLAR-1 / ACE / IMAP), IMF, Kp, Dst, protons, electrons, magnetometer,
  magnetopause and coupling estimates, NOAA outlook and alerts, CME list with arrival estimates,
  aurora map, D-RAP, WSA-Enlil and coronagraph loops
- **Imagery:** SDO, SUVI, SOHO, STEREO-A, SOLAR-1, PUNCH and more via Helioviewer; swipe, blink,
  difference, wavelength wall, time-lapse, coordinate grid, region labels, measuring
- **Tools:** CME drag model, flare converter, magnetopause, aurora visibility, ephemeris, connectivity
- **Python lab and spot tracker:** NumPy analysis in the browser

## Publish on GitHub Pages
1. Create a **public** repository and add these files to the `main` branch, including the hidden `.github` folder.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. In the **Actions** tab, run **Test and deploy** (later pushes run it automatically).

The workflow re-runs on a schedule to refresh the mirrored images. GitHub pauses schedules in public
repositories after 60 days without activity; re-enable it from the Actions tab.

## Run locally
    npm start                              # http://localhost:8000
    python3 scripts/mirror_images.py .     # optional: images for analysis
    npm test && python3 -m unittest discover -s tests   # needs NumPy

## Notes
Educational use only; see spaceweather.gov for official warnings. Data and imagery belong to their
providers (NOAA, NASA, ESA and the instrument teams).
