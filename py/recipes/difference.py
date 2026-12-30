a, b = frames[0], frames[-1]
d = solar.box_blur(b.gray - a.gray, 1)
scale = np.percentile(np.abs(d), 99) + 1e-6
result_image = solar.diverging(d / scale)
print(f"Orange = brighter, blue = dimmer, {a.iso[:16]} to {b.iso[:16]}.")
print("Solar rotation is not removed, so features near disk centre show paired edges.")
