"""Pack the complete Ancient roster. Symmetric trims retain the pivot and square pixels."""

import json
import runpy
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SIZE = (1920, 3232)
STATES = ("move", "attack", "hit", "death", "idle")
ROSTER = [
    "carrion",
    "goblin",
    "ghost",
    "ratling",
    "husk",
    "imp",
    "zombie-orc",
    "spider",
    "bone-slime",
    "white-eyed-shadow",
    "carrion-stalker",
]


def region(im, x, y, w, h):
    return im.crop((x, y, x + w, y + h))


@lru_cache
def layout():
    return json.loads((ROOT / "src/world/ancient-eyes.json").read_text())


def slot(index, view):
    row, pose = divmod(index, 23)
    return layout()[ROSTER[row]][pose * 8 + view][:4]


def masters(root):
    from floor import COLOR, RELIEF
    from floor import slot as pilot_slot

    approved = root / "approved"
    original = [
        Image.open(approved / "public/assets" / path).convert("RGBA")
        for path in [COLOR, RELIEF]
    ]
    landmarks = json.loads((approved / "src/world/ancient-eyes.json").read_text())
    for r, n in enumerate(ROSTER):
        if r >= 2:
            sheet = Image.open(root / n / "master.png")
            eyes = json.loads((root / n / "eyes.json").read_text())
        for k in range(23):
            for j in range(8):
                i = k * 8 + j
                if r < 2:
                    rect = pilot_slot(r * 23 + k, j)
                    cell = region(original[0], *rect)
                    normal = (
                        region(original[1], *(a // 2 for a in rect)) if not j else None
                    )
                    marks = np.array(landmarks[n][i]).reshape(-1, 2) * [
                        212 / 160 if j else 1,
                        1,
                    ]
                    half = 106 if j else 80
                else:
                    cell = region(sheet, 224 * j, 160 * k, 224, 160)
                    normal = None
                    marks = np.array(eyes[i]).reshape(-1, 2)
                    half = 112
                l, top, right, b = cell.getbbox()
                factor = half * 2 / cell.width
                margin = max(half - l * factor, right * factor - half)
                assert top > 0 and b < cell.height and l > 0 and right < cell.width, (
                    n,
                    i,
                )
                yield n, i, cell, normal, marks, margin, half


def arrange(frames, front, side):
    # Use even coordinates so every relief tile owns its complete half-size region.
    rects = {}
    x = y = height = 0
    for idx in sorted(
        range(len(frames)), key=lambda idx: (idx % 8 != 0, idx // 184 >= 2)
    ):
        _n, i, _cell, fixed, _marks, r, _half = frames[idx]
        h = side if i % 8 else front if fixed is None else 160
        w = 160 if fixed is not None else 2 * (int(np.ceil(r * h / 160)) + 2)
        if x + w > SIZE[0]:
            y += height
            x = height = 0
        rects[idx] = (x, y, w, h)
        x += w
        height = max(height, h)
    return rects, y + height


def pack(root):
    from floor import COLOR, RELIEF

    relief = runpy.run_path(str(ROOT / "scripts/bake-relief.py"))["relief"]
    frames = list(masters(root))
    for side in range(60, 35, -2):
        rects, used = arrange(frames, 112, side)
        if used <= SIZE[1]:
            break
    else:
        raise ValueError("atlas too tall")
    print("side height", side, "rows", used, flush=True)
    metadata = {n: [] for n in ROSTER}
    color = Image.new("RGBA", SIZE)
    normals = Image.new("RGBA", (SIZE[0] // 2, SIZE[1] // 2))
    for idx, (n, i, cell, fixed, marks, r, half) in enumerate(frames):
        x, y, w, h = rects[idx]
        if fixed is None:
            scale = cell.width / (2 * half)
            srcw = round(0.5 * w * 160 / h * scale)
            # Reserve one transparent row after filtering a raised wing or ear.
            shift = max(0, 6 - cell.getbbox()[1]) if cell.height == 160 else 0
            if shift:
                marks[:, 1] += shift
            crop = cell.crop(
                (
                    cell.width // 2 - srcw,
                    -shift,
                    cell.width // 2 + srcw,
                    cell.height - shift,
                )
            )
            tile = crop.resize((w, h), Image.Resampling.LANCZOS).filter(
                ImageFilter.UnsharpMask(0.79, 52, 4)
            )
            a = np.array(tile)
            a[:, :, 3] = (a[:, :, 3] >= 94) * 255
            assert not (a[[0, -1], :, 3].any() or a[:, [0, -1], 3].any()), (n, i)
            a[a[:, :, 3] == 0] = 0
            tile = Image.fromarray(a)
            sample = tile.resize((w // 2, h // 2), Image.Resampling.BOX)
            shape = relief(np.array(sample) / 255, 10 * h / 160, 4.1)
            fixed = Image.fromarray(np.rint(shape.clip(0, 1) * 15).astype("B") * 17)
        else:
            tile = cell
        assert tile.getbbox(), (n, i)
        color.paste(tile, (x, y))
        normals.paste(fixed, (x // 2, y // 2))
        pts = []
        for mx, my in marks:
            u = (mx - half) * h / 160 + w * 0.5
            v = my * h / 160
            if not (0 <= u < w and 0 <= v < h and tile.getpixel((int(u), int(v)))[3]):
                if i % 8:
                    continue
                points = np.argwhere(np.asarray(tile)[:, :, 3] > 0)
                iy, ix = points[np.argmin(((points - [v, u]) ** 2).sum(1))]
                u, v = ix + 0.5, iy + 0.5
            if h != 160:
                u, v = int(u) + 0.5, int(v) + 0.5
            pts.extend([round(u * 160 / w, 1), round(v * 160 / h, 1)])
        assert i % 8 or i == 120 or len(pts) >= 4, (n, i, pts)
        metadata[n].append([x, y, w, h, *pts])
    # Preserve every original front byte. Share a reduced palette for the smaller turns.
    small = region(color, 0, 640, SIZE[0], SIZE[1] - 640)
    mask = small.getchannel("A")
    small = small.convert("RGB").quantize(216, dither=Image.Dither.NONE).convert("RGBA")
    small.putalpha(mask)
    color.paste(small, (0, 640))
    data = json.dumps(metadata, separators=(",", ":"))
    (root / "ancient-eyes.json").write_text(data)
    sizes = [len(data)]
    for im, path in [(color, COLOR), (normals, RELIEF)]:
        out = root / "assets" / path
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out, lossless=True, method=5, exact=True)
        assert im.tobytes() == Image.open(out).convert("RGBA").tobytes()
        sizes.append(out.stat().st_size)
    budget = {
        "bytes": sizes,
        "download": sum(sizes),
        "gpu": SIZE[0] * SIZE[1] * 5,
        "side": side,
    }
    print(budget, flush=True)
    (root / "budget.json").write_text(json.dumps(budget))
    assert budget["download"] <= 4000000 and budget["gpu"] <= 32000000


if __name__ == "__main__":
    pack(Path(sys.argv[1]))
