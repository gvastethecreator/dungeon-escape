"""Bake section thickness for the active wall and hanging fittings."""
import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, distance_transform_edt, gaussian_filter, maximum_filter

root = Path(__file__).resolve().parents[1]
data = {}
WALL_REMAPS = {
    "ash": [0, 14, 2, 3, 4, 5, 6, 7, 8, 9],
    "obsidian": [0, 1, 2, 3, 11, 5, 6, 10, 8, 9],
    "verdant": [0, 18, 2, 3, 13, 16, 19, 17, 11, 12],
}
yy4, xx4 = np.ogrid[-4:5, -4:5]
WALL_CLOSE = (xx4 * xx4 + yy4 * yy4) <= 16
yy3, xx3 = np.ogrid[-3:4, -3:4]
HANG_CLOSE = (xx3 * xx3 + yy3 * yy3) <= 9
# The 7 x 4 atlas has 256px cells. Skip retired floor cards and the Ancient
# atlas, whose individual models already have authored geometry.
for path in sorted((root / "public/assets/sprites/biome-props-v2").glob("*-props.webp")):
    mood = path.stem.removesuffix("-props")
    if mood == "ancient":
        continue
    coverage = np.asarray(Image.open(path).getchannel("A"))
    relief = np.asarray(Image.open(root / "public/assets/textures/relief" / path.name).getchannel("A"))
    wall = WALL_REMAPS.get(mood, list(range(10)))
    for slot in sorted({*wall, *range(20, 28)}):
        x, y = slot % 7 * 256, slot // 7 * 256
        mask = coverage[y:y+256, x:x+256] > 90
        samples = np.arange(256) // 2
        height = relief[np.ix_(y // 2 + samples, x // 2 + samples)] / 255
        # Bridge hairline cracks and tiny edge notches only when deriving the
        # interior relief body so fractured glass/stone stays one smooth form
        # instead of breaking into steep corrugated side cliffs, while covered
        # stays strictly tied to the real alpha mask.
        hanging = slot >= 20
        body_mask = binary_closing(mask, structure=HANG_CLOSE if hanging else WALL_CLOSE)
        radius = distance_transform_edt(body_mask)
        if hanging:
            lin = np.clip((radius - 1.0) / 18.0, 0.0, 1.0)
            section = lin * (0.72 + 0.28 * height)
            depth = gaussian_filter(section, 2.0) * (radius > 1.0)
        else:
            # Slope-bounded bas-relief: narrow frames rise cleanly off the wall
            # while solid plaques bevel smoothly (~28 deg max) and crown gently
            # without creating steep UV-stretched side walls at grazing angles.
            lin = np.clip((radius - 1.0) / 22.0, 0.0, 1.0)
            body = lin * (1.20 - 0.20 * lin)
            crown = np.clip((radius - 18.0) / 52.0, 0.0, 1.0)
            section = body * (0.68 + 0.16 * crown + 0.16 * height)
            depth = gaussian_filter(section, 2.5) * (radius > 1.0)
        covered = maximum_filter(mask.astype(np.uint8), 11) > 0
        grid_samples = np.rint(np.linspace(0, 255, 33)).astype(int)
        depth_grid = np.clip(depth[np.ix_(grid_samples, grid_samples)], 0.0, 1.0)
        cov_grid = covered[np.ix_(grid_samples, grid_samples)]
        grid = np.zeros((33, 33), dtype=np.uint8)
        grid[cov_grid] = 1
        interior = cov_grid & (depth_grid > 0.01)
        grid[interior] = np.maximum(2, np.rint(1 + depth_grid[interior] * 254).astype(np.uint8))
        grid[[0, -1], :] = grid[:, [0, -1]] = 0
        data[f"{mood}/{slot}"] = base64.b64encode(grid.tobytes()).decode()

target = root / "src/world/FittingDepth.generated.json"
target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8", newline="\n")
