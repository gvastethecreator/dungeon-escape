"""Pack the complete Ancient roster. Symmetric trims retain the pivot and square pixels."""

import argparse
import json
import runpy
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[1]
SIZE = (4096, 4096)
RESOLUTION = 112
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


def source_frames(base, name):
    if name in ROSTER[:2]:
        spec = json.loads((base / "atlas.json").read_text())
        sheet = Image.open(base / "color.webp").convert("RGBA")
        for action in STATES:
            count = spec["states"][action]["count"]
            for pose in range(7 if action == "idle" else count):
                for view in range(8):
                    frame = spec["framesById"][f"{action}-{pose}-{view}"]
                    canvas = Image.new("RGBA", (224, 160))
                    canvas.paste(region(sheet, *frame["rect"]), tuple(frame["origin"]))
                    yield canvas, frame["eyes"]
    else:
        sheet = Image.open(base / "master.png")
        for i, marks in enumerate(json.loads((base / "eyes.json").read_text())):
            yield region(sheet, i % 8 * 224, i // 8 * 160, 224, 160), marks


def pigment(name, a):
    if name == "husk":
        # Anchor the cowl to its peak, including during the forward lunge.
        y, x = np.nonzero(a[:, :, 3])
        peak = y.min()
        centre = np.median(x[y < peak + 5])
        depth = y - peak
        hood = ((x - centre) / 8) ** 2 + ((depth - 8) / 11) ** 2 < 1
        cloth = (depth > 27) & (depth < 58) & (abs(x - centre) < 15)
        value = a[y, x, :3].astype(float).mean(1)
        rgb = value[:, None] * [1.29, 0.94, 0.73]
        rgb[cloth] = value[cloth, None] * [0.63, 0.56, 0.65]
        rgb[hood] = value[hood, None] * [1.40, 0.85, 1.42]
        a[y, x, :3] = rgb.clip(0, 255).astype("B")
    if name == "white-eyed-shadow":
        on = a[:, :, 3] != 0
        silhouette = nd.binary_closing(on, iterations=4, border_value=1)
        edge = on & ~nd.binary_erosion(silhouette)
        a[on, :3] = (1, 1, 2)
        a[edge, :3] = (49, 65, 84)


def raster(name, i, cell, marks):
    ratio = RESOLUTION / 160
    l, top, right, _ = cell.getbbox()
    w = 2 * (int(np.ceil(max(112 - l, right - 112) * ratio)) + 2)
    half = round(w / (2 * ratio))
    shift = max(0, 6 - top)
    crop = cell.crop((112 - half, -shift, 112 + half, 160 - shift))
    tile = crop.resize((w, RESOLUTION), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(0.79, 52, 4)
    )
    a = np.array(tile)
    # Keep anti-aliased tips connected to the tail and front teeth.
    threshold = 70 if name == "ratling" else 94
    a[:, :, 3] = (a[:, :, 3] >= threshold) * 255
    a[a[:, :, 3] == 0] = 0
    pigment(name, a)
    tile = Image.fromarray(a)
    # Keep the horizontal pivot. The runtime aligns feet from the alpha bounds.
    t = 0
    if i % 8 and i // 8 != 15:
        _, t, _, b = tile.getbbox()
        t -= 2
        tile = tile.crop((0, t, w, b + 2 + ((b - t) % 2)))
    h = tile.height
    l, top, right, b = tile.getbbox()
    assert l and top and right < w and b < h, (name, i, tile.getbbox())
    points = []
    for mx, my in marks:
        u = int((mx - 112) * w / (2 * half) + w / 2)
        v = int((my + shift) * ratio) - t
        if not (0 <= u < w and 0 <= v < h and tile.getpixel((u, v))[3]):
            if i % 8:
                continue
            pixels = np.argwhere(np.asarray(tile)[:, :, 3] > 0)
            v, u = pixels[np.argmin(((pixels - [v, u]) ** 2).sum(1))]
        if name in ("imp", "white-eyed-shadow"):
            tile.putpixel(
                (u, v), (255, 246, 197, 255) if name == "imp" else (187, 196, 205, 255)
            )
        points.extend([round((u + 0.5) * 160 / w, 1), round((v + 0.5) * 160 / h, 1)])
    return tile, points


def arrange(frames):
    # Each shelf uses an even height so relief samples never cross a cell.
    shelves = []
    places = {}
    end = 0
    for key in sorted(
        frames, key=lambda k: (-frames[k][0].height, -frames[k][0].width)
    ):
        w, h = frames[key][0].size
        for shelf in shelves:
            if shelf[0] + w <= SIZE[0]:
                break
        else:
            shelf = [0, end]
            shelves.append(shelf)
            end += h
        places[key] = [*shelf, w, h]
        shelf[0] += w
    print("rows", end, flush=True)
    assert end <= SIZE[1], end
    return places


def pack(root, pilots, masters):
    from floor import COLOR, RELIEF

    approved = root / "approved"
    original = [
        Image.open(approved / "public/assets" / path).convert("RGBA")
        for path in (COLOR, RELIEF)
    ]
    old = json.loads((approved / "src/world/ancient-eyes.json").read_text())
    relief = runpy.run_path(str(ROOT / "scripts/bake-relief.py"))["relief"]
    frames = {}
    for name in ROSTER:
        base = (pilots if name in ROSTER[:2] else masters) / name
        for i, (cell, marks) in enumerate(source_frames(base, name)):
            if not i % 8 and name not in ("white-eyed-shadow", "husk"):
                rect = old[name][i][:4]
                tile = region(original[0], *rect)
                normal = region(original[1], *(a // 2 for a in rect))
                points = old[name][i][4:]
            else:
                tile, points = raster(name, i, cell, marks)
                normal = None
            frames[name, i] = tile, normal, points
        assert i == 183
    places = arrange(frames)
    metadata = {n: [] for n in ROSTER}
    color = Image.new("RGBA", SIZE)
    normals = Image.new("RGBA", (SIZE[0] // 2, SIZE[1] // 2))
    for key, (tile, fixed, points) in frames.items():
        name, i = key
        x, y, w, h = places[key]
        if fixed is None:
            color.paste(tile, (x, y))
            sample = tile.resize((w // 2, h // 2), Image.Resampling.BOX)
            shape = relief(np.array(sample) / 255, 10 * RESOLUTION / 160, 4.1)
            normal = np.rint(shape.clip(0, 1) * 15).astype("B") * 17
            if name == "white-eyed-shadow":
                # An inward bevel can reflect the shaft as two pinpoints at the hips.
                # Use the outline in the albedo and leave the relief matte.
                normal[:] = (128, 128, 255, 255)
            normal[np.asarray(sample)[:, :, 3] == 0] = 0
            fixed = Image.fromarray(normal)
        normals.paste(fixed, (x // 2, y // 2))
        if i % 8 in (3, 4, 5):
            assert not points, (name, i)
        if i % 8 == 0 and i != 120:
            assert len(points) == (8 if name == "spider" else 4), (name, i)
        for u, v in zip(points[::2], points[1::2]):
            assert tile.getpixel((int(u * w / 160), int(v * h / 160)))[3], (
                name,
                i,
                u,
                v,
            )
        metadata[name].append([x, y, w, h, *points])
    # Exclude the approved fronts from the palette pass.
    mask = color.getchannel("A")
    color = color.convert("RGB").quantize(256, dither=Image.Dither.NONE).convert("RGBA")
    color.putalpha(mask)
    for key, (tile, normal, _) in frames.items():
        if key[0] == "husk":
            # Keep violet and leather out of the common bone and iron palette.
            a = np.asarray(tile).copy()
            a[:, :, :3] = (a[:, :, :3] // 8) * 8
            tile = Image.fromarray(a)
        if normal is not None or key[0] in ("husk", "white-eyed-shadow"):
            color.paste(tile, tuple(places[key][:2]))
    table = root / "ancient-eyes.json"
    data = subprocess.run(
        [
            "bun",
            "x",
            "--no-install",
            "oxfmt",
            "--stdin-filepath",
            "src/world/ancient-eyes.json",
        ],
        input=json.dumps(metadata),
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=True,
    ).stdout
    table.write_text(data, encoding="utf-8", newline="\n")
    sizes = [table.stat().st_size]
    for im, path in [(color, COLOR), (normals, RELIEF)]:
        out = root / "assets" / path
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out, lossless=True, method=4, exact=True)
        assert im.tobytes() == Image.open(out).convert("RGBA").tobytes()
        sizes.append(out.stat().st_size)
    budget = {
        "bytes": sizes,
        "download": sum(sizes),
        "gpu": SIZE[0] * SIZE[1] * 5,
        "side": RESOLUTION,
    }
    print(budget, flush=True)
    (root / "budget.json").write_text(json.dumps(budget))
    assert budget["download"] <= 8000000 and budget["gpu"] <= 96000000


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for field in ("root", "pilots", "masters"):
        parser.add_argument(field, type=Path)
    pack(**vars(parser.parse_args()))
