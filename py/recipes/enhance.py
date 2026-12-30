f = frames[0]
sharp = solar.unsharp(f.gray)
tint = f.rgb.reshape(-1, 3).sum(0)
tint = tint / tint.max()
result_image = sharp[..., None] * tint
