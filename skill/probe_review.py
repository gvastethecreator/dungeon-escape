"""Compile native CLI output, preserving alpha and repeated viewpoints for comparison."""

import json
import sys
from pathlib import Path

import numpy as np
import OpenEXR
from PIL import Image

root = Path(sys.argv[1])
out = Path(".scratch/proof")
stats = {}
for name in ("basic", "goblin"):
    for tool, prefix in [("blender", ""), ("sculta", "sc-"), ("bloodshot", "bs-")]:
        meta = root / f"{name}-{tool}.json"
        if not meta.exists():
            continue
        info = json.loads(meta.read_text())
        atlas = Image.new("RGB", (1280, 1280), "#22201e")
        for y in range(8):
            for x in range(9 if y == 0 else 8):
                key = f"{prefix}{name}-{'Walking' if y < 4 else 'Attack'}-{y % 4}-{x}"
                if prefix:
                    file = root / (key + ".png")
                    if not file.is_file():
                        continue
                    im = Image.open(file).convert("RGBA")
                    buf = np.array(im)
                else:
                    parts = OpenEXR.File(str(root / (key + ".exr"))).parts
                    col = parts[0].channels["ViewLayer.Combined"].pixels
                    dep = parts[1].channels["ViewLayer.Depth.Z"].pixels
                    normal = np.stack(
                        [parts[2].channels["ViewLayer.Normal." + k].pixels for k in "XYZ"], 2
                    )
                    buf = np.concatenate([col, normal, dep[:, :, None]], 2)
                    rgba = np.clip(col, 0, 1)
                    rgba[:, :, :3] = (rgba[:, :, :3] / np.maximum(rgba[:, :, 3:], 0.001)).clip(
                        0, 1
                    ) ** (1 / 2.2)
                    im = Image.fromarray((rgba * 255).astype("uint8"))
                    if y == 0 and x == 0:
                        a = dep < 100
                        info["depth"] = [float(dep[a].min()), float(dep[a].max())]
                        info["normal"] = [float(normal.min()), float(normal.max())]
                        mask = np.where(a, (dep[a].max() - dep) / np.ptp(dep[a]), 0)
                        Image.fromarray((mask.clip(0, 1) * 255).astype("uint8")).save(
                            out / (name + "-z.png")
                        )
                        Image.fromarray(
                            ((normal * 0.5 + 0.5).clip(0, 1) * 255).astype("uint8")
                        ).save(out / (name + "-n.png"))
                if y == 0 and x == 0:
                    info["alpha"] = im.getextrema()[3]
                    ref = buf
                if x == 8:
                    info["repeat"] = np.array_equal(ref, buf)
                    info["repeatedPixelsDiffer"] = int(np.any(ref != buf, axis=2).sum())
                else:
                    atlas.paste(im, (160 * x, 160 * y), im)
        info["s/frame"] = info["seconds"] / info["frames"]
        atlas.save(out / f"{name}-{tool}.png")
        stats[name + "-" + tool] = info
        print(name, tool, round(info["s/frame"], 4), info["alpha"], info.get("repeat"))
(out / "tools.json").write_text(json.dumps(stats, indent=2))
