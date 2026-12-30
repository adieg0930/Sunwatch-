#!/usr/bin/env python3
"""Copy recent Helioviewer frames into <out>/data so the site can analyse them same-origin."""
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

API = "https://api.helioviewer.org/v2/"
# source id: (arcsec per pixel, hours before now)
HOURLY = list(range(1, 9))
PLAN = {
    18: (2.4, [1 + 24 * d for d in range(10)]),  # HMI continuum, daily for the tracker
    19: (2.4, [1]),
    8: (2.4, [1]),
    9: (2.4, HOURLY),
    10: (2.4, HOURLY),
    11: (2.4, HOURLY),
    12: (2.4, [1]),
    13: (2.4, [1]),
}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "sunwatch-mirror (GitHub Actions)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main(out_dir):
    data = Path(out_dir) / "data"
    data.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    frames = []
    for source, (scale, hours) in PLAN.items():
        for h in hours:
            want = (now - timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%SZ")
            try:
                closest = json.loads(get(f"{API}getClosestImage/?date={want}&sourceId={source}"))
                when = closest["date"].replace(" ", "T") + "Z"
                query = urllib.parse.urlencode({
                    "date": when, "imageScale": scale, "layers": f"[{source},1,100]",
                    "x0": 0, "y0": 0, "width": 1024, "height": 1024,
                    "display": "true", "watermark": "false"})
                png = get(f"{API}takeScreenshot/?{query}")
                if not png.startswith(b"\x89PNG"):
                    raise ValueError("response was not a PNG")
                name = f"{source}_{h}.png"
                (data / name).write_bytes(png)
                frames.append({"source": source, "date": when, "file": name})
                print("ok", source, when)
            except Exception as exc:  # one missing frame must not stop the deploy
                print("skip", source, want, exc, file=sys.stderr)
            time.sleep(1)
    (data / "manifest.json").write_text(json.dumps({"generated": now.isoformat(), "frames": frames}))
    print(f"{len(frames)} frames mirrored")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
