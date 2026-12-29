"""Bake section thickness for the active wall and hanging fittings."""
import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter

root = Path(__file__).resolve().parents[1]
data = {}
WALL_REMAPS = {
    "ash": [0, 14, 2, 3, 4, 5, 6, 7, 8, 9],
    "obsidian": [0, 1, 2, 3, 11, 5, 6, 10, 8, 9],
    "verdant": [0, 18, 2, 3, 13, 16, 19, 17, 11, 12],
}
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
        # Encode 0 = empty, 1 = silhouette/thin-wire skirt (half = 0),
        # 2..255 = interior 3D thickness strictly inside opaque texels so
        # front and back shells close cleanly without splitting open.
        radius = distance_transform_edt(mask)
        edge = np.clip((radius - 2.0) / 14.0, 0.0, 1.0)
        crown = np.sqrt(np.clip(radius / 36.0, 0.0, 1.0))
        section = (0.14 + 0.66 * crown + 0.2 * height) * edge
        depth = gaussian_filter(section, 2.0) * (radius > 2.0)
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
