#!/usr/bin/env python3
"""Key Cozy Studio first-person weapon sheets into runtime viewmodel strips.

Sources are 2048x1152 chroma-green sheets in assets-source/weapons/ (4x2 grid,
8 frames). Output is one horizontal WebP strip per weapon in
public/assets/sprites/weapons/, each frame bottom-anchored in a 256x288 cell.
Fists are cut per hand (idle, chamber, full extension) because the generated
grid lets neighbouring fists cross cell edges.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets-source" / "weapons"
TARGET = ROOT / "public" / "assets" / "sprites" / "weapons"
CELL_W, CELL_H = 512, 576
OUT_W, OUT_H = 256, 288

GRID_SHEETS = ("kick", "cleaver", "mace", "sword", "handcannon", "crossbow")

# (x0, y0, x1, y1) in the 1672x941 fists source; the largest keyed island
# inside wins. Column cuts split forearms that touch at the row edge.
FIST_RECTS = {
    "left": [(0, 730, 172, 941), (840, 190, 1050, 472), (1252, 118, 1550, 472)],
    "right": [(1500, 730, 1672, 941), (581, 618, 838, 941), (925, 570, 1258, 941)],
}


def key_green(image: Image.Image) -> Image.Image:
    rgb = np.asarray(image.convert("RGB")).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # Key only where green beats red: brass, flame and sparks (r >= g) survive,
    # while the fill and its yellow-green motion streaks go.
    greenish = g > r * 1.02
    excess = np.where(greenish, g - (r + b) / 2.0, 0.0)
    alpha = np.clip(1.0 - (excess - 22.0) / 48.0, 0.0, 1.0)
    alpha[(g > 170) & (g - np.maximum(r, b) > 110)] = 0.0
    # Despill: keyed-adjacent pixels may not stay greener than red.
    g = np.where(greenish, np.minimum(g, r), g)
    out = np.dstack([r, g, b, alpha * 255.0]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def largest_island(rgba: Image.Image) -> Image.Image:
    data = np.asarray(rgba).copy()
    labels, count = ndimage.label(data[..., 3] > 24)
    if count > 1:
        sizes = ndimage.sum(np.ones_like(labels), labels, range(1, count + 1))
        keep = 1 + int(np.argmax(sizes))
        data[labels != keep, 3] = 0
    return Image.fromarray(data, "RGBA")


def fit_cell(sprite: Image.Image, align: str, scale: float) -> Image.Image:
    """Bottom-anchor a trimmed crop in a CELL canvas; `align` keeps its screen side."""
    size = (max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale)))
    sprite = sprite.resize(size, Image.Resampling.NEAREST)
    cell = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    x = {"left": 0, "right": CELL_W - sprite.width}.get(align, (CELL_W - sprite.width) // 2)
    cell.paste(sprite, (x, CELL_H - sprite.height), sprite)
    return cell


def write_strip(name: str, cells: list[Image.Image]) -> Path:
    strip = Image.new("RGBA", (OUT_W * len(cells), OUT_H), (0, 0, 0, 0))
    for index, cell in enumerate(cells):
        strip.paste(cell.resize((OUT_W, OUT_H), Image.Resampling.NEAREST), (index * OUT_W, 0))
    TARGET.mkdir(parents=True, exist_ok=True)
    path = TARGET / f"{name}.webp"
    strip.save(path, "WEBP", quality=88, alpha_quality=100, method=6)
    return path


def grid_cells(sheet: Image.Image) -> list[Image.Image]:
    keyed = key_green(sheet.resize((CELL_W * 4, CELL_H * 2), Image.Resampling.LANCZOS))
    return [
        keyed.crop((col * CELL_W, row * CELL_H, (col + 1) * CELL_W, (row + 1) * CELL_H))
        for row in range(2)
        for col in range(4)
    ]


def main() -> int:
    missing = [n for n in (*GRID_SHEETS, "fists") if not (SOURCE / f"{n}.png").exists()]
    if missing:
        print(f"missing sources in {SOURCE}: {', '.join(missing)}", file=sys.stderr)
        return 1
    for name in GRID_SHEETS:
        print(write_strip(name, grid_cells(Image.open(SOURCE / f"{name}.png"))))
    fists = key_green(Image.open(SOURCE / "fists.png"))
    for hand, rects in FIST_RECTS.items():
        crops = []
        for rect in rects:
            island = largest_island(fists.crop(rect))
            crops.append(island.crop(island.getbbox()))
        # One scale per hand keeps guard and full extension in true proportion.
        scale = min(
            CELL_W / max(crop.width for crop in crops),
            CELL_H / max(crop.height for crop in crops),
        )
        print(write_strip(f"fist-{hand}", [fit_cell(crop, hand, scale) for crop in crops]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
