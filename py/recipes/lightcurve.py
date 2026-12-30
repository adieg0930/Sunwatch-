ts, mean, peak = [], [], []
for f in frames:
    on = solar.radius_map(f.gray.shape, f.cx, f.cy, f.R) < 1.05
    ts.append(f.iso)
    mean.append(float(f.gray[on].mean()))
    peak.append(float(np.percentile(f.gray[on], 99.9)))
result_series = {"title": "Brightness (display units)", "time": True, "series": [
    {"name": "disk mean", "x": ts, "y": mean}, {"name": "brightest 0.1%", "x": ts, "y": peak}]}
