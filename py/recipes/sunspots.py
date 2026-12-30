f = frames[0]
groups, mask, flat = solar.detect_spots(f, threshold=params.get("threshold", 0.88))
out = solar.blend(f.rgb, mask, (0, 220, 255))
for g in groups:
    out = solar.ring(out, g["x"], g["y"], max(14, (g["area"] ** 0.5) * f.R / 500))
result_image = out
result_table = [{"group": i + 1, "lat": round(g["lat"], 1), "lon": round(g["lon"], 1),
                 "carrington": round((g["lon"] + f.L0) % 360, 1), "spots": g["spots"],
                 "area_msh": round(g["area"]), "umbra_msh": round(g["umbra"])} for i, g in enumerate(groups)]
n = sum(g["spots"] for g in groups)
print(f"{len(groups)} groups, {n} spots, rough Wolf number {10 * len(groups) + n}")
print("Estimates from a compressed image; they will differ from NOAA's official values.")
