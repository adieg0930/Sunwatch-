// Helioviewer data sources. scale = arcsec per pixel for a 1024 px frame.
// view: 'earth' = full disk seen from near Earth (coordinate overlay is valid).
const s = (group, id, name, scale, view, note) => ({ group, id, name, scale, view, note });
const EUV = {
  94: '6 MK flare plasma (Fe XVIII).', 131: '0.4 and 10 MK: flare cores.', 171: '0.6 MK: coronal loops.',
  193: '1.2 MK corona; coronal holes look dark.', 195: '1.5 MK corona; coronal holes look dark.',
  211: '2 MK active-region corona.', 284: '2 MK active-region corona.', 304: '50,000 K chromosphere: prominences and filaments.',
  335: '2.5 MK active regions.', 174: '1 MK corona.', 1600: 'Upper photosphere and transition region: flare ribbons.',
  1700: 'Temperature-minimum region.', 4500: 'White-light photosphere.',
};
export const SOURCES = [
  ...[94, 131, 171, 193, 211, 304, 335, 1600, 1700, 4500].map((w, i) => s('SDO / AIA', 8 + i, `AIA ${w}`, 2.4, 'earth', EUV[w])),
  s('SDO / HMI', 18, 'HMI continuum', 2.4, 'earth', 'Visible surface: sunspots.'),
  s('SDO / HMI', 19, 'HMI magnetogram', 2.4, 'earth', 'Line-of-sight magnetic field; white and black are opposite polarity.'),
  ...[94, 131, 171, 195, 284, 304].map((w, i) => s('GOES / SUVI', 2000 + i, `SUVI ${w}`, 3, 'earth', EUV[w])),
  ...[171, 195, 284, 304].map((w, i) => s('SOHO / EIT', i, `EIT ${w}`, 2.63, 'earth', EUV[w])),
  s('Other disk imagers', 32, 'PROBA2 SWAP 174', 3.2, 'earth', 'Wide-field EUV corona.'),
  s('Other disk imagers', 94, 'GONG H-alpha', 2.4, 'earth', 'Ground-based chromosphere: filaments and flares.'),
  s('Other disk imagers', 10001, 'Hinode XRT', 2.4, null, 'Soft X-ray; field of view and timing vary.'),
  s('Coronagraphs', 4, 'LASCO C2', 12, null, 'Outer corona, about 2 to 6 solar radii.'),
  s('Coronagraphs', 5, 'LASCO C3', 57, null, 'Out to about 30 solar radii.'),
  s('Coronagraphs', 132, 'GOES CCOR-1', 42, null, 'Operational GOES coronagraph.'),
  s('Coronagraphs', 133, 'SOLAR-1 CCOR-2', 42, null, 'Operational coronagraph at L1.'),
  s('Coronagraphs', 83, 'KCor (MLSO)', 6, null, 'Ground-based inner corona, daytime in Hawaii.'),
  s('Coronagraphs', 28, 'STEREO-A COR1', 8, null, 'Inner corona from STEREO-A.'),
  s('Coronagraphs', 29, 'STEREO-A COR2', 29, null, 'Side view of CMEs.'),
  ...[171, 195, 284, 304].map((w, i) => s('STEREO-A / EUVI', 20 + i, `EUVI-A ${w}`, 2.6, null, EUV[w])),
  s('Heliosphere', 131, 'PUNCH mosaic', 350, null, 'Very wide field; updates can lag by weeks.'),
  s('Archives', 84, 'Solar Orbiter FSI 174', 4.5, null, 'Archive (latest early 2025).'),
  s('Archives', 88, 'IRIS 1330', 1.2, null, 'Archive (latest early 2025). Small field of view.'),
  s('Archives', 75, 'TRACE 171', 1.2, null, 'Archive 1998-2010.'),
  s('Archives', 34, 'Yohkoh SXT', 2.6, null, 'Archive 1991-2001.'),
];
export const byId = (id) => SOURCES.find((x) => x.id === Number(id));

export function imageURL(src, date, size = 1024, scale = src.scale) {
  const layers = encodeURIComponent(`[${src.id},1,100]`);
  const sc = (scale * 1024) / size;
  return `https://api.helioviewer.org/v2/takeScreenshot/?date=${date.toISOString().slice(0, 19)}Z&imageScale=${sc.toFixed(4)}&layers=${layers}` +
    `&x0=0&y0=0&width=${size}&height=${size}&display=true&watermark=false`;
}
