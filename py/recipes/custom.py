# frames[i].rgb, .gray, .cx, .cy, .R, .B0, .L0, .iso
# Set result_image, result_table (list of dicts) or result_series.
f = frames[0]
print(f.name, f.iso, f"disk radius {f.R:.1f} px")
result_image = 255 - f.rgb
