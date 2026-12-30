import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/physics.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

test('solar ephemeris matches Meeus example 29.a', () => {
  const e = P.ephemeris(new Date('1992-10-13T00:00:00Z'));
  near(e.P, 26.27, 0.05);
  near(e.B0, 5.99, 0.02);
  near(e.L0, 238.63, 0.05);
});
test('flare classes round trip', () => {
  assert.equal(P.flareClass(P.classToFlux('M2.5')), 'M2.5');
  assert.equal(P.flareClass(1e-4), 'X1.0');
  assert.equal(P.radioScale(P.classToFlux('X1')), 3);
});
test('disk coordinates round trip', () => {
  const p = P.latLonToDisk(20, -35, 5);
  const q = P.diskToLatLon(p.x, p.y, 5);
  near(q.lat, 20, 1e-6);
  near(q.lon, -35, 1e-6);
});
test('drag model: ambient-speed CME moves ballistically', () => {
  const d = P.dragModel({ v0: 400, w: 400 });
  near(d.hours, (P.AU_KM - 21.5 * P.RSUN_KM) / 400 / 3600, 0.01);
  assert.ok(P.dragModel({ v0: 1200 }).hours < d.hours);
});
test('magnetosphere and wind quantities', () => {
  near(P.dynamicPressure(5, 400), 1.34, 0.01);
  near(P.magnetopause(0, 2).r0, 10.25, 0.15);
  near(P.parkerLongitude(400), 61, 2);
});
test('NOAA region longitude is west-positive', () => {
  assert.equal(P.regionLongitude({ location: 'N17W24', longitude: -24 }), 24);
  assert.equal(P.regionLongitude({ location: 'N07E32', longitude: 32 }), -32);
  assert.equal(P.regionLongitude({ location: 'N13W0*', longitude: -90 }), 90);
});
test('CME direction uses latitude as well as longitude', () => {
  assert.equal(P.earthDirected({ longitude: -4, latitude: 9, halfAngle: 30 }), true);
  assert.equal(P.earthDirected({ longitude: -11, latitude: -44, halfAngle: 25 }), false);
});
