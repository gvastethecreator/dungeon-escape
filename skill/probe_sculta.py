"""Use the release binary only. Run in DIR after Blender."""

import json
import math
import subprocess
import time
from pathlib import Path

from PIL import Image

for model in ["basic", "goblin"]:
    t = time.perf_counter()
    for act in ["Walking", "Attack"]:
        for i in range(4):
            obj = f"{model}-{act}-{i}"
            Path("pose.sculta").write_text(f'part = load("{obj}.glb")')
            for j in range(9 if not i and act == "Walking" else 8):
                a = math.pi * (j % 8) / 4
                Path("cam.json").write_text(
                    json.dumps(
                        {
                            "eye": [4 * math.sin(a), -4 * math.cos(a), 1.15],
                            "target": [0, 0, 0.8],
                            "up": [0, 0, 1],
                            "width": 160,
                            "height": 160,
                            "ortho_height": 2.05,
                        }
                    )
                )
                path = Path(f"sc-{obj}-{j}.png")
                p = subprocess.run(
                    [
                        "sculta/sculta.exe",
                        "render",
                        "--no-strict",
                        "--allow-import-dir",
                        ".",
                        "--camera",
                        "cam.json",
                        "--out",
                        str(path),
                        "pose.sculta",
                    ],
                    capture_output=True,
                    check=True,
                    timeout=12,
                )
                if j == 0:
                    print(obj, p.returncode, p.stdout[:150], p.stderr[:180])
                if not path.exists():
                    raise RuntimeError(p.stderr)
                assert Image.open(path).size == (160, 160)
    Path(model + "-sculta.json").write_text(
        json.dumps({"seconds": time.perf_counter() - t, "frames": 65})
    )
