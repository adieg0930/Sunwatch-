# Radial slit at position angle `angle` (degrees from north through east).
angle = np.radians(90)
r = np.linspace(0.8, 1.25, 240)
cols = []
for f in frames:
    x = f.cx - r * f.R * np.sin(angle)
    y = f.cy - r * f.R * np.cos(angle)
    cols.append(solar.bilinear(f.gray, x, y))
result_image = np.repeat(np.array(cols).T[::-1], 40, axis=1)
print("Time runs left to right; height increases upward. East limb slit: change `angle` to move it.")
