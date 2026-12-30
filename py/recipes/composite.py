def stretch(g):
    lo, hi = np.percentile(g, [1, 99.5])
    return np.clip((g - lo) / (hi - lo + 1e-6), 0, 1) ** 0.9 * 255

result_image = np.dstack([stretch(f.gray) for f in frames[:3]])
print("Red, green, blue =", ", ".join(f.name for f in frames[:3]))
