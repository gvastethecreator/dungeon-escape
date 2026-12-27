"""Pack all eleven Ancient species. Preserve the nine original strips byte for byte in RGBA."""

import argparse
import json
import runpy
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

NAME = "ancient-enemies.webp"
COLOR = Path("sprites/enemies-v8/biomes") / NAME
RELIEF = Path("textures/relief") / NAME
SIZE = (1920, 3232)
STATES = ("move", "attack", "hit", "death", "idle")


def region(im, x, y, w, h):
    return im.crop((x, y, x + w, y + h))


def slot(index, view):
    if view == 0:
        return (index % 12 * 160, 960 + index // 12 * 160, 160, 160)
    k = index * 7 + view - 1
    return (k % 20 * 96, 1600 + k // 20 * 96, 96, 96)


def pack(root, source, output, approved=None):
    tiles = [Image.new("RGBA", (SIZE[0] // s, SIZE[1] // s)) for s in (1, 2)]
    rel = runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "scripts/bake-relief.py")
    )["relief"]
    for i, p in enumerate([COLOR, RELIEF]):
        old = Image.open(source / p).convert("RGBA")
        step = 160 // (i + 1)
        assert old.size == (4 * step, 22 * step)
        for k in range(9):
            tiles[i].paste(
                region(old, 0, (4 + k * 2) * step, 4 * step, 2 * step),
                ((k % 3) * step * 4, (k // 3) * step * 2),
            )
    eyes = {}
    for s, name in enumerate(["carrion", "goblin"]):
        manifest = json.loads((root / name / "atlas.json").read_text())
        atlas = Image.open(root / name / "color.webp").convert("RGBA")
        eyes[name] = []
        pos = s * 23
        for act in STATES:
            for i in range(manifest["states"][act]["count"]):
                if act == "idle" and i > 6:
                    continue
                for view in range(8):
                    key = f"{act}-{i}-{view}"
                    frame = manifest["framesById"][key]
                    cell = Image.new("RGBA", (224, 160))
                    cell.paste(region(atlas, *frame["rect"]), tuple(frame["origin"]))
                    half = 106 if view else 80
                    l, _, r, _ = cell.getbbox()
                    assert l > 112 - half and r < 112 + half, (name, key, l, r)
                    x, y, w, h = slot(pos, view)
                    crop = region(cell, 112 - half, 0, half * 2, 160)
                    if view:
                        # Keep a common pivot, with more canvas along the strike.
                        crop = crop.resize((w, h), Image.Resampling.LANCZOS)
                        crop = crop.filter(
                            ImageFilter.UnsharpMask(
                                radius=0.85, percent=49, threshold=5
                            )
                        )
                        a = np.array(crop)
                        a[:, :, 3] = (a[:, :, 3] >= 105) * 255
                        a[a[:, :, 3] == 0] = 0
                        crop = Image.fromarray(a)
                    tiles[0].paste(crop, (x, y))
                    sample = crop.resize((w // 2, h // 2), Image.Resampling.BOX)
                    shape = rel(np.array(sample) / 255, 10 * w / 160, 4.1)
                    tiles[1].paste(
                        Image.fromarray(np.rint(shape.clip(0, 1) * 255).astype("B")),
                        (x // 2, y // 2),
                    )
                    marks = [
                        [round((px - 112) * 80 / half + 80, 1), round(py, 1)]
                        for px, py in frame["eyes"]
                    ]
                    # A far eye can disappear when the packed silhouette loses a pixel.
                    visible = [
                        (a, b)
                        for a, b in marks
                        if crop.getpixel((int(a * w / 160), int(b * h / 160)))[3]
                    ]
                    assert view or len(visible) == 2, (name, key, marks)
                    eyes[name].append([v for pair in visible for v in pair])
                pos += 1
        assert pos == (s + 1) * 23

    def save(i):
        target = output / [COLOR, RELIEF][i]
        target.parent.mkdir(parents=True, exist_ok=True)
        tiles[i].save(target, lossless=True, method=5, exact=True)
        assert Image.open(target).convert("RGBA").tobytes() == tiles[i].tobytes()
        return target.stat().st_size

    # Palettize only the pilots, the other nine keep their existing colours.
    rgb = tiles[0].crop((0, 960, *SIZE))
    mask = rgb.getchannel("A")
    reduced = rgb.convert("RGB").quantize(192, dither=Image.Dither.NONE).convert("RGBA")
    reduced.putalpha(mask)
    tiles[0].paste(reduced, (0, 960))
    normal = np.array(tiles[1])
    normal[480:] = np.round(normal[480:] / 17) * 17
    tiles[1] = Image.fromarray(normal)
    # Median cut depends on the entire histogram. A revised swipe must never
    # recolour an approved walk, idle or death in another part of the texture.
    if approved:
        for i, path in enumerate([COLOR, RELIEF]):
            fixed = Image.open(approved / path).convert("RGBA")
            assert fixed.size == tiles[i].size
            for base in (0, 23):
                for pose in range(6, 15):
                    for view in range(8):
                        x, y, w, h = [v // (i + 1) for v in slot(base + pose, view)]
                        fixed.paste(region(tiles[i], x, y, w, h), (x, y))
            tiles[i] = fixed
    meta = json.dumps(eyes, separators=(",", ":"))
    (root / "ancient-eyes.json").write_text(meta)
    sizes = [save(0), save(1), len(meta)]
    gpu = SIZE[0] * SIZE[1] * 5
    print(sizes, sum(sizes), gpu)
    (root / "budget.json").write_text(json.dumps({"bytes": sizes, "gpu": gpu}))
    assert sum(sizes) <= 4000000 and gpu <= 32000000


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for arg in ["root", "source", "out"]:
        p.add_argument(arg, type=Path)
    p.add_argument(
        "--attack-only",
        type=Path,
        help="Approved runtime assets directory. Replace only attack and flinch frames.",
    )
    args = p.parse_args()
    pack(args.root, args.source, args.out, args.attack_only)
