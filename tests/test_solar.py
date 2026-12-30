import json
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "py"))
import solar  # noqa: E402


def synthetic(size=512, spot=(300, 220, 7)):
    y, x = np.indices((size, size))
    c, R = (size - 1) / 2, size * 0.4
    r = np.hypot(x - c, y - c) / R
    img = np.where(r <= 1, 220 * (1 - 0.6 * (1 - np.sqrt(np.clip(1 - r ** 2, 0, 1)))), 0.0)
    sx, sy, sr = spot
    img[np.hypot(x - sx, y - sy) <= sr] *= 0.4
    rgba = np.dstack([img, img, img, np.full(img.shape, 255)]).astype(np.uint8)
    return {"rgba": rgba.tobytes(), "size": size, "iso": "2026-12-29T12:00:00Z", "name": "synthetic",
            "R": None, "B0": -2.7, "L0": 100.0}


class SolarTests(unittest.TestCase):
    def test_disk_fit_and_spot(self):
        f = solar.Frame(synthetic())
        self.assertAlmostEqual(f.R, 512 * 0.4, delta=2)
        groups, _, _ = solar.detect_spots(f)
        self.assertEqual(len(groups), 1)
        self.assertAlmostEqual(groups[0]["x"], 300, delta=1)
        self.assertGreater(groups[0]["lon"], 0)
        self.assertGreater(groups[0]["lat"], 0)

    def test_every_recipe_runs(self):
        frames = [synthetic(256, (150 + i, 110, 5)) for i in range(8)]
        for recipe in sorted((ROOT / "py" / "recipes").glob("*.py")):
            with self.subTest(recipe=recipe.name):
                json.loads(solar.execute(recipe.read_text(), frames, {}))


if __name__ == "__main__":
    unittest.main()
