"""Small solar image-analysis library. Needs only NumPy (runs in Pyodide)."""
import base64
import json
from datetime import datetime

import numpy as np

result_image = None


class Frame:
    def __init__(self, d):
        size = int(d["size"])
        self.rgb = np.frombuffer(bytes(d["rgba"]), np.uint8).reshape(size, size, 4)[..., :3].astype(float)
        self.gray = self.rgb @ np.array([0.299, 0.587, 0.114])
        self.iso, self.name = d["iso"], d["name"]
        self.B0, self.L0 = float(d["B0"]), float(d["L0"])
        self.time = datetime.fromisoformat(self.iso.replace("Z", "+00:00"))
        self.cx = self.cy = (size - 1) / 2
        self.R = d.get("R")
        if not self.R:
            self.cx, self.cy, self.R = fit_disk(self.gray)
        self.R = float(self.R)


def fit_disk(gray):
    """Centre and radius of a bright disk on a dark sky (for uploaded images)."""
    h, w = gray.shape
    centre = np.median(gray[h // 2 - h // 10:h // 2 + h // 10, w // 2 - w // 10:w // 2 + w // 10])
    mask = gray > 0.25 * centre
    ys, xs = np.nonzero(mask)
    if len(xs) < 100:
        raise ValueError("Could not find a solar disk in this image")
    lo_x, hi_x = np.percentile(xs, [0.05, 99.95])
    lo_y, hi_y = np.percentile(ys, [0.05, 99.95])
    return (lo_x + hi_x) / 2, (lo_y + hi_y) / 2, (hi_x - lo_x + hi_y - lo_y) / 4


def radius_map(shape, cx, cy, R):
    y, x = np.indices(shape)
    return np.hypot(x - cx, y - cy) / R


def radial_profile(gray, cx, cy, R, bins=100):
    """Sigma-clipped mean intensity in rings of r/R."""
    r = radius_map(gray.shape, cx, cy, R)
    idx = np.minimum((r * bins).astype(int), bins)
    keep = r <= 1
    for _ in range(3):
        n = np.bincount(idx[keep], minlength=bins + 1)
        s = np.bincount(idx[keep], gray[keep], minlength=bins + 1)
        s2 = np.bincount(idx[keep], gray[keep] ** 2, minlength=bins + 1)
        mean = s / np.maximum(n, 1)
        std = np.sqrt(np.maximum(s2 / np.maximum(n, 1) - mean ** 2, 0))
        keep = (r <= 1) & (np.abs(gray - mean[idx]) <= 2.5 * std[idx] + 1)
    centres = (np.arange(bins) + 0.5) / bins
    good = n[:bins] > 0
    return centres[good], mean[:bins][good]


def flatten(gray, cx, cy, R):
    """Divide out limb darkening: quiet photosphere becomes 1.0."""
    c, p = radial_profile(gray, cx, cy, R)
    r = radius_map(gray.shape, cx, cy, R)
    return gray / np.maximum(np.interp(r, c, p), 1e-6), r


def label(mask):
    """8-connected component labelling."""
    out = np.zeros(mask.shape, int)
    h, w = mask.shape
    n = 0
    for y0, x0 in zip(*np.nonzero(mask)):
        if out[y0, x0]:
            continue
        n += 1
        out[y0, x0] = n
        stack = [(y0, x0)]
        while stack:
            y, x = stack.pop()
            for yy in range(max(y - 1, 0), min(y + 2, h)):
                for xx in range(max(x - 1, 0), min(x + 2, w)):
                    if mask[yy, xx] and not out[yy, xx]:
                        out[yy, xx] = n
                        stack.append((yy, xx))
    return out, n


def heliographic(px, py, cx, cy, R, B0):
    """Pixel position to Stonyhurst latitude and longitude (degrees, west positive)."""
    x, y = (px - cx) / R, (cy - py) / R
    rho = min(np.hypot(x, y), 0.999999)
    c, b = np.arcsin(rho), np.radians(B0)
    k = np.sin(c) / rho if rho else 1.0
    lat = np.arcsin(np.cos(c) * np.sin(b) + y * k * np.cos(b))
    lon = np.arctan2(x * k, np.cos(c) * np.cos(b) - y * k * np.sin(b))
    return float(np.degrees(lat)), float(np.degrees(lon))


def detect_spots(f, threshold=0.88, umbra=0.62, min_area=6, group_deg=8):
    """Sunspot groups on a continuum image. Areas are in millionths of a hemisphere."""
    flat, r = flatten(f.gray, f.cx, f.cy, f.R)
    mask = (flat < threshold) & (r < 0.96)
    lab, n = label(mask)
    spots = []
    mu = np.sqrt(np.clip(1 - r ** 2, 0.04, 1))
    area_map = 1e6 / (2 * np.pi * f.R ** 2 * mu)
    for i in range(1, n + 1):
        ys, xs = np.nonzero(lab == i)
        area = float(area_map[ys, xs].sum())
        if area < min_area:
            mask[ys, xs] = False
            continue
        lat, lon = heliographic(xs.mean(), ys.mean(), f.cx, f.cy, f.R, f.B0)
        spots.append({"lat": lat, "lon": lon, "area": area, "x": float(xs.mean()), "y": float(ys.mean()),
                      "umbra": float(area_map[ys, xs][flat[ys, xs] < umbra].sum())})
    groups = []
    for s in sorted(spots, key=lambda s: -s["area"]):
        g = next((g for g in groups if np.hypot(g["lat"] - s["lat"], g["lon"] - s["lon"]) < group_deg), None)
        if g is None:
            groups.append({**s, "spots": 1})
        else:
            total = g["area"] + s["area"]
            for k in ("lat", "lon", "x", "y"):
                g[k] = (g[k] * g["area"] + s[k] * s["area"]) / total
            g["area"], g["umbra"], g["spots"] = total, g["umbra"] + s["umbra"], g["spots"] + 1
    return groups, mask, flat


def blend(rgb, mask, color, alpha=0.65):
    out = rgb.copy()
    out[mask] = out[mask] * (1 - alpha) + np.array(color) * alpha
    return out


def ring(rgb, x, y, radius, color=(255, 255, 255), width=1.5):
    out = rgb.copy()
    out[np.abs(radius_map(rgb.shape[:2], x, y, 1) - radius) <= width] = color
    return out


def box_blur(a, k):
    """Fast (2k+1)-square mean filter."""
    p = np.pad(a, ((k + 1, k), (k + 1, k)), mode="edge")
    s = p.cumsum(0).cumsum(1)
    n = 2 * k + 1
    return (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n]) / n ** 2


def unsharp(gray, scales=(2, 6, 18), gain=1.6):
    out = gray.copy()
    for k in scales:
        out += gain / len(scales) * (gray - box_blur(gray, k)) * 1.5
    return np.clip(out, 0, 255)


def diverging(d):
    """Signed array (-1..1) to blue / gray / orange."""
    d = np.clip(d, -1, 1)[..., None]
    mid = np.array([56.0, 56.0, 60.0])
    end = np.where(d < 0, np.array([57.0, 135, 229]), np.array([235.0, 104, 52]))
    return mid + (end - mid) * np.abs(d)


def bilinear(a, x, y):
    h, w = a.shape
    x = np.clip(x, 0, w - 1.001)
    y = np.clip(y, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = x - x0, y - y0
    return (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x0 + 1] * fx * (1 - fy)
            + a[y0 + 1, x0] * (1 - fx) * fy + a[y0 + 1, x0 + 1] * fx * fy)


def polar(f, r0=0.85, r1=1.3, na=1080, nr=220):
    """Unwrap an annulus. Columns: position angle (N, through E, S, W). Top row: outermost."""
    a = np.radians(np.linspace(0, 360, na, endpoint=False))
    r = np.linspace(r1, r0, nr)[:, None] * f.R
    x = f.cx - r * np.sin(a)
    y = f.cy - r * np.cos(a)
    return np.stack([bilinear(f.rgb[..., i], x, y) for i in range(3)], -1)


def _png_payload(img):
    a = np.asarray(img, float)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, 2)
    rgba = np.dstack([np.clip(a[..., :3], 0, 255), np.full(a.shape[:2], 255)]).astype(np.uint8)
    return {"width": a.shape[1], "height": a.shape[0], "data": base64.b64encode(rgba.tobytes()).decode()}


def execute(code, frames, params):
    """Run a user script and collect result_image(s), result_table and result_series."""
    frames = [Frame(dict(f)) for f in frames]
    env = {"np": np, "solar": __import__(__name__), "frames": frames,
           "images": [f.rgb for f in frames], "params": dict(params)}
    exec(code, env)
    imgs = env.get("result_images") or ([env["result_image"]] if env.get("result_image") is not None else [])
    return json.dumps({"images": [_png_payload(i) for i in imgs], "table": env.get("result_table"),
                       "series": env.get("result_series")}, default=float)
