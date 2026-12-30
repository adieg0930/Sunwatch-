f = frames[0]
r, p = solar.radial_profile(f.gray, f.cx, f.cy, f.R)
use = r < 0.97
r, p = r[use], p[use]
m = 1 - np.sqrt(1 - r ** 2)
A = np.stack([np.ones_like(m), -m, -m ** 2], 1)
c = np.linalg.lstsq(A, p, rcond=None)[0]
I0, u, v = c[0], c[1] / c[0], c[2] / c[0]
print(f"u = {u:.3f}, v = {v:.3f} (fit to display values, not calibrated intensity)")
result_series = {"title": "Limb darkening", "series": [
    {"name": "measured", "x": r.tolist(), "y": (p / I0).tolist()},
    {"name": "fit", "x": r.tolist(), "y": (A @ c / I0).tolist()}]}
