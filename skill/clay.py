"""Contact sheets before inking. No colour or quantisation."""

import json
import sys
from pathlib import Path

import numpy as np
from bake import check_soles, check_stance
from ink import COLORS, draw, geometry, project
from PIL import Image


def grey(cfg, d, out):
    bounds = [999, 999, 999, 999]
    for act, duration in cfg["duration"].items():
        fps = cfg["rates"][act]
        n = max(1, round(fps * duration))
        sheet = Image.new("L", (8 * 224, 160 * n), 18)
        for i in range(n):
            for j in range(8):
                key = f"{act}_{fps}_{i}"
                tri, uv, parts = geometry(d, key)
                p = project(cfg, j, d[key], key)
                x, y, _ = p.T
                bounds = np.minimum(
                    bounds, [x.min(), y.min(), 224 - x.max(), 160 - y.max()]
                )
                p[:, :2] *= 2
                z, _, _ = draw(
                    p,
                    tri,
                    uv,
                    np.zeros((1, 1, 3), "B"),
                    448,
                    parts,
                    COLORS,
                )
                gy, gx = np.gradient(z[:320, 0:448] * cfg["scale"] * 2)
                value = (0.52 * gx - 0.58 * gy + 0.61) / np.sqrt(1 + gx * gx + gy * gy)
                a = np.where(z[:320, 0:448] > -8, 71 + 158 * np.maximum(value, 0), 18)
                sheet.paste(
                    Image.fromarray(a.astype("B")).resize(
                        (224, 160), Image.Resampling.LANCZOS
                    ),
                    (224 * j, 160 * i),
                )
        sheet.save(out / (act + "-clay.png"))
    print(
        cfg["name"], bounds, check_stance(d, 12, cfg["speed"]), check_soles(d, 12, cfg)
    )


if __name__ == "__main__":
    for name in ("goblin", "carrion"):
        cfg = json.loads(Path("skill/" + name + ".json").read_text())
        out = Path(sys.argv[2]) / name
        out.mkdir(exist_ok=True, parents=True)
        grey(cfg, dict(np.load(Path(sys.argv[1]) / name / "poses.npz")), out)
