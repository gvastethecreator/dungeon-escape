"""Render directional poses. Inspect the silhouette pass before running the ink pass."""

import json
import sys
from pathlib import Path

import numpy as np
from finish import match, palette, shrink
from ink import COLORS, albedo, camera, draw
from PIL import Image, ImageDraw, ImageFont
from roster_pose import landmarks, names
from scipy import ndimage as nd


def project(n, d, k, j):
    scale, pitch, *_ = landmarks[n]
    v = d["verts"][k] @ camera({"pitch": pitch}, j).T
    if k in range(6, 12) and j in [0, 1, 7]:
        lens = [0, 0.04, 0.12, 0.38, 0.21, 0.055][k - 6] * (1 if j == 0 else 0.4)
        v[:, :2] /= 1 - lens * (v[:, 2:3] - 0.28)
    v[:, :2] *= scale
    v[:, 0] += 112
    v[:, 1] += 82
    v[:, 1] += 148 - v[:, 1].max()
    return v


def grey(n, d, dest, ref):
    black = Image.new("RGB", (6 * 224, 4 * 160 + 40), "#111")
    g = ImageDraw.Draw(black)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 17)
    for i, tag in enumerate(
        ["Preparación", "Carga", "Salto", "Contacto", "Barrido", "Vuelta"]
    ):
        g.text((i * 224 + 112, 20), tag, anchor="mm", font=font, fill="#ddd")
        r = [0, 0, 1, 1, 2, 3][i]
        tile = ref.crop((r * 160, 160, r * 160 + 160, 320))
        black.paste("#d8d5d0", (i * 224, 40, i * 224 + 223, 199))
        black.paste(
            "black",
            (i * 224 + 32, 40, i * 224 + 192, 200),
            tile.getchannel(3).point(lambda p: 255 if p > 90 else 0),
        )
    for k in range(23):
        for j in range(8):
            v = project(n, d, k, j)
            l, t = v[:, :2].min(0)
            r, _b = v[:, :2].max(0)
            if t < 2 or l < 3 or r > 221:
                print("clip", n, k, j, np.round([l, t, r], 1))
            if not 6 <= k < 12 or j not in [0, 1, 7]:
                continue
            z = draw(
                v, d["tri"], d["uv"], np.zeros((1, 1, 3), "B"), 224, d["parts"], COLORS
            )[0][:160]
            mask = z > -8
            if not j:
                tile = np.uint8(np.where(mask, 0, 210))
            else:
                gy, gx = np.gradient(z * landmarks[n][0])
                light = (0.7 + 0.59 * gy - 0.48 * gx) / np.sqrt(1 + gx**2 + gy**2)
                tile = np.uint8(np.where(mask, 60 + 165 * light.clip(0, 1), 21))
            black.paste(
                Image.fromarray(tile), ((k - 6) * 224, 200 + [0, 1, 7].index(j) * 160)
            )
    black.save(dest / "outlines.png")


def paint_mouth(shade, v, n, d, k, j, s, z):
    # Anchor the recessed mouth and enamel to the posed upper and lower jaw.
    _, _, (_dx, _, _), (_, _, rw, rh) = landmarks[n]
    gape = d["gape"][k]
    if j not in (7, 0, 1) or k == 15 or gape < 0.12 or not rw:
        return
    x, y, depth = v[-int(d["eyes"]) :][:2].mean(0)
    unit = s * landmarks[n][0] * (1 + 0.31 * gape)
    radius = rw * unit * (0.64 + 0.53 * gape)
    tall = rh * unit * (0.22 + 0.86 * gape)
    if n == "bone-slime":
        radius *= 1.13
        tall *= 1.36
    if n == "ratling":
        tall *= 1.26
        radius *= 1.04
    x += (-1 if j == 1 else 1 if j else 0) * 0.12 * unit
    y += (
        unit
        * {
            "ghost": 0.096,
            "ratling": 0.25,
            "zombie-orc": 0.153,
            "bone-slime": 0.266,
            "imp": 0.134,
            "husk": 0.102,
            "spider": 0.158,
            "carrion-stalker": 0.234,
        }[n]
    )
    if j:
        radius *= 0.73
    a, b = int(x - radius - 2), int(y - tall - 2)
    sub = shade[b : int(y + tall) + 2, a : int(x + radius) + 2]
    if not sub.size:
        return
    yy, xx = np.indices(sub.shape[:2])
    u = (xx + a - x) / radius
    h = (yy + b - y) / tall
    rr = np.abs(u) ** 2.65 + h * h
    visible = np.abs(z[b : b + len(yy), a : a + yy.shape[1]] - depth) < 0.36
    sub[visible & (rr < 1.1)] *= 0.47
    sub[visible & (rr < 0.89)] = [12, 5, 5]
    if n not in ("ghost", "bone-slime"):
        sub[visible & (u * u * 2.2 + ((h - 0.6) * 3.7) ** 2 < 1)] = [109, 38, 26]
    if n == "ghost":
        return
    tooth = abs((u * 4 + 0.5) % 1 - 0.5)
    fangs = (abs(u) > 0.56) & (abs(u) < 0.83)
    teeth = (
        (rr < 1)
        & (tooth < 0.39)
        & (abs(h) > 0.67 + tooth * 0.55 - 0.43 * fangs + 0.16 * (h > 0))
    )
    sub[visible & teeth] = [207, 182, 137]
    sub[visible & teeth & (tooth < 0.14)] = [248, 222, 173]


def ink(n, d, k, j, tex, pal):
    s = 3 if j == 0 else 2
    v = project(n, d, k, j)
    v[:, :2] *= s
    z, raw, ids = draw(v, d["tri"], d["uv"], tex, s * 224, d["parts"], COLORS)
    z = z[: 160 * s]
    raw = raw[: 160 * s]
    ids = ids[: 160 * s]
    if n == "ghost":
        raw[ids == 13] = [72, 85, 98]
        raw[ids == 15] = [174, 185, 190]
    if n == "white-eyed-shadow":
        raw[ids > 0] = [18, 19, 23]
    if n in ("carrion-stalker", "husk"):
        raw[ids == 13] = [106, 75, 54]
        raw[ids == 15] = [177, 144, 109]
    on = z > -8
    h = z * landmarks[n][0] * s
    gy, gx = np.gradient(h)
    length = np.sqrt(gx * gx + gy * gy + 1)
    nx, ny, nz = -gx / length, gy / length, 1 / length
    key = -0.43 * nx + 0.61 * ny + 0.666 * nz
    rim = np.maximum(0, 0.66 * nx + 0.64 * ny - 0.32 * nz)
    occlusion = np.clip((nd.maximum_filter(h, s * 5) - h - 5) / 32, 0, 1)
    value = raw.mean(2)
    grain = value - nd.gaussian_filter(value, s)
    seams = nd.maximum_filter(h, 2 * s - 1) - h > 9
    strokes = (nd.maximum_filter(key, 3) - key > 0.68) & (nz < 0.5)
    light = (
        0.61
        + 0.54 * np.round(4 * key.clip(-0.6, 1)) * 0.25
        + 0.32 * rim
        - 0.34 * occlusion
    )
    shade = (
        raw * light[:, :, None]
        + (np.maximum(0, key - 0.79) * 74 + rim * 41 + grain * 0.76 - 10)[:, :, None]
    )
    shade[seams | strokes] *= 0.47
    if n == "white-eyed-shadow":
        shade *= 0.16
        shade[on & ~nd.binary_erosion(on, iterations=s)] = [40, 59, 78]
    elif n == "ghost":
        shade = shade * [0.82, 0.89, 1.01] + [3, 5, 8]
    elif n == "spider":
        shade *= 1.07
        shade[(raw[:, :, 0] > 81) & (raw[:, :, 2] < raw[:, :, 0] * 0.83)] *= 0.88
    elif n == "bone-slime":
        shade[value > 88] *= 0.78
    elif n == "carrion-stalker":
        shade *= 0.76
        shade[value > 103] *= 0.84
    elif n in ("imp", "zombie-orc", "husk"):
        shade *= 0.843
    # Ink folds across the pads and the roots of the curved fingers.
    palm = ids == 13
    if palm.any() and n not in ("ghost", "white-eyed-shadow"):
        ridge = (h - nd.gaussian_filter(np.where(on, h, 0), s * 1.12)) * 1.36
        folds = np.sin(3.83 * h / s + nx * 2 + ny * 3)
        contrast = np.clip(0.82 + 0.24 * folds + 0.31 * ridge, 0.22, 1.63)
        shade[palm] *= contrast[palm, None]
        shade[palm & ~nd.binary_erosion(palm, iterations=s)] *= 0.33
    if j and 8 <= k <= 10 and n in ("ghost", "zombie-orc", "carrion-stalker"):
        # Separate the fingers from the jaw and sleeve where they cross in projection.
        fingers = palm | (ids == 15)
        stroke = nd.binary_dilation(fingers, iterations=s) & ~fingers
        shade[stroke] *= 0.43
        ridge = (nd.minimum_filter(h, 3) < h - 0.42) & (ny > -0.15)
        shade[palm & ridge] = shade[palm & ridge] * 1.23 + [42, 33, 24]
        shade[ids == 15] *= 1.34
    paint_mouth(shade, v, n, d, k, j, s, z)
    mask = on.reshape(160, s, 224, s).sum((1, 3)) >= s * s * 0.37
    mask &= nd.convolve(mask.astype("B"), np.ones((3, 3), "B")) > 1
    rich = shrink(shade, on.astype("f") * (1 + 1.6 * (shade.mean(2) > 149)), s)
    edge = mask & ~nd.binary_erosion(mask)
    rich[edge] *= 0.62 if n != "white-eyed-shadow" else 1.08
    rich += 0.48 * (rich - nd.gaussian_filter(rich, (0.9, 0.9, 0)))
    eyes = []
    if j not in (3, 4, 5) and k != 15:
        for ei, (px, py, depth) in enumerate(v[-int(d["eyes"]) :]):
            if (j in [6, 2] and (ei % 2 == int(j == 6))) or (
                j and z[int(py), int(px)] - depth > 0.145
            ):
                continue
            x, y = int(px / s), int(py / s)
            if not mask[y, x]:
                points = np.argwhere(mask)
                y, x = points[np.argmin(((points - [y, x]) ** 2).sum(1))]
            eyes.append([float(x) + 0.5, float(y) + 0.5])
            rich[y - 1 : y + 2, x - 1 : x + 2] *= 0.24
            rich[y, x] = [255, 238, 182]
            if n == "spider":
                rich[y, x + 1] = [198, 122, 54]
    if j == 0 and k != 15:
        assert len(eyes) == d["eyes"]
    return match(rich, mask, pal), eyes


def color(n, d, dest, ref, src, mode):
    tex = albedo(src / n / "model.glb")
    pal = palette(ref)
    board = Image.new("RGBA", (8 * 224, 23 * 160))
    marks = []
    for k in range(23):
        for j in range(8):
            if mode == "preview" and (j or not 6 <= k < 12):
                continue
            tile, eyes = ink(n, d, k, j, tex, pal)
            board.paste(tile, (224 * j, 160 * k))
            marks.append(eyes)
    row = Image.new("RGB", (6 * 192, 320), "#111")
    for i in range(6):
        f = [0, 0, 1, 1, 2, 3][i]
        for m, tile in enumerate(
            [
                ref.crop((f * 160, 160, f * 160 + 160, 320)),
                board.crop((16, (6 + i) * 160, 208, (7 + i) * 160)),
            ]
        ):
            row.paste(tile, (i * 192 + 96 - tile.width // 2, 160 * m), tile)
    row.save(dest / "attack.png")
    if mode != "preview":
        board.save(dest / "master.png", compress_level=1)
        (dest / "eyes.json").write_text(json.dumps(marks))
    print(n, mode, flush=True)


if __name__ == "__main__":
    root, src, mode = sys.argv[1:4]
    root = Path(root)
    atlas = Image.open(
        root / "public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp"
    ).convert("RGBA")
    for n in sys.argv[4:]:
        dest = root / n
        d = dict(np.load(dest / "poses.npz"))
        y = 640 + 320 * names.index(n)
        ref = atlas.crop((0, y, 640, y + 320))
        ref.save(dest / "reference.png")
        if mode == "grey":
            grey(n, d, dest, ref)
        else:
            color(n, d, dest, ref, Path(src), mode)
