f = frames[0]
r = solar.radius_map(f.gray.shape, f.cx, f.cy, f.R)
disk = r < 0.95
level = params.get("threshold", 0.3) * 127
d = solar.box_blur(f.gray, 1) - np.median(f.gray[disk])
pos, neg = disk & (d > level), disk & (d < -level)
result_image = solar.blend(solar.blend(f.rgb, pos, (235, 104, 52), 0.9), neg, (57, 135, 229), 0.9)
result_table = [{"polarity": name, "disk_percent": round(100 * m.sum() / disk.sum(), 3)}
                for name, m in (("positive", pos), ("negative", neg))]
