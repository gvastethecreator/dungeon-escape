"""Bake section thickness for the active wall and hanging fittings."""
import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter

root = Path(__file__).resolve().parents[1]
data = {}
# The 7 x 4 atlas has 256px cells. Skip retired floor cards and the Ancient
# atlas, whose individual models already have authored geometry.
for path in sorted((root / "public/assets/sprites/biome-props-v2").glob("*-props.webp")):
    mood = path.stem.removesuffix("-props")
    if mood == "ancient":
        continue
    coverage = np.asarray(Image.open(path).getchannel("A"))
    relief = np.asarray(Image.open(root / "public/assets/textures/relief" / path.name).getchannel("A"))
    # Verdant reuses six intact floor motifs in place of fragmented wall art.
    wall = [0, 18, 2, 3, 13, 16, 6, 15, 11, 14] if mood == "verdant" else range(10)
    for slot in sorted([*wall, *range(20, 28)]):
        x, y = slot % 7 * 256, slot // 7 * 256
        mask = coverage[y:y+256, x:x+256] > 65
        samples = np.arange(256) // 2
        height = relief[np.ix_(y // 2 + samples, x // 2 + samples)] / 255
        # Broad stock gets a flat crown, narrow rods roll off to a circular
        # edge. Leave enough support for the thin wires between fittings.
        radius = distance_transform_edt(mask)
        crown = np.sqrt(np.clip(radius / 39, 0, 1))
        section = (0.16 + 0.64 * crown + 0.2 * height) * mask
        depth = gaussian_filter(section, 3) * 0.65 + maximum_filter(section, 11) * 0.35
        samples = np.rint(np.linspace(0, 255, 25)).astype(int)
        grid = np.rint(depth[np.ix_(samples, samples)] * 255).astype(np.uint8)
        grid[[0, -1], :] = grid[:, [0, -1]] = 0
        data[f"{mood}/{slot}"] = base64.b64encode(grid.tobytes()).decode()

target = root / "src/world/FittingDepth.generated.json"
target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8", newline="\n")
