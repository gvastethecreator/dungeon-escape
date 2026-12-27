"""Stable bind-space paint, mask-aware ink, linear-light reduction and OKLab matching."""

import io
import sys
from pathlib import Path

import numpy as np
from ink import COLORS, camera, draw, geometry, project
from numba import njit
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree


@njit(cache=True)
def decorate(tex, tri, uv, bind, quad, sheet):
    # Project four views once onto UVs. Preserve the albedo outside view coverage.
    n = tex.shape[0]
    for k, ids in enumerate(tri):
        if ids[0] >= len(bind):
            break
        a, b, c = uv[k] * n
        sx, sy = b - a
        tx, ty = c - a
        det = sx * ty - sy * tx
        if abs(det) < 1e-6:
            continue
        for y in range(
            max(0, int(min(a[1], b[1], c[1]))), min(n, int(max(a[1], b[1], c[1])) + 1)
        ):
            for x in range(
                max(0, int(min(a[0], b[0], c[0]))),
                min(n, int(max(a[0], b[0], c[0])) + 1),
            ):
                dx, dy = x + 0.5 - a[0], y + 0.5 - a[1]
                B, C = (dx * ty - dy * tx) / det, (sx * dy - sy * dx) / det
                A = 1 - B - C
                if min(A, B, C) < -0.006:
                    continue
                u, v, w = bind[ids[0]] * A + bind[ids[1]] * B + bind[ids[2]] * C
                side = abs(u) > 0.12 + abs(w) * 0.84
                back = w < (-0.12 if not quad else -0.19)
                if side:
                    i, j = (
                        (923 - w * 474, 546 - v * 520)
                        if quad
                        else (915 - w * 365, 583 - v * 365)
                    )
                    if u < 0:
                        i, j = 1870 - i, j + 627
                else:
                    i, j = (
                        (319 + u * 505, 565 - 530 * v)
                        if quad
                        else (338 + u * 362, 583 - 365 * v)
                    )
                    if back:
                        i, j = 646 - i, j + 627
                px = sheet[int(j) % sheet.shape[0], int(i) % sheet.shape[1]]
                # Pigment follows the same pore, including the non-facing surfaces.
                red = float(tex[y, x, 0])
                green = float(tex[y, x, 1])
                scar = quad and (red > green * 1.68 and red > 53 and v > 0.19)
                cloth = not quad and (
                    (abs(u) < 0.19 and 0.49 < v < 1.045)
                    or (0.144 < v < 0.264 and abs(u) < 0.32)
                )
                for m in range(3):
                    col = float(tex[y, x, m])
                    if max(px) < 215 and min(px) > 12:
                        col = col * 0.88 + 0.12 * px[m]
                    if scar:
                        col = col * (1.26 if m == 0 else 0.76)
                    if cloth:
                        col = col * (0.67 if m == 0 else 0.56)
                    if not quad and not cloth and green > 0.65 * red:
                        col *= 0.87 if m == 0 else (0.99 if m == 1 else 0.85)
                    tex[y, x, m] = min(255, col)
    return tex


def oklab(rgb):
    x = rgb.astype("f") / 255
    x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    return (
        np.cbrt(
            x
            @ np.array(
                [
                    [0.41222147, 0.53633254, 0.05144599],
                    [0.2119035, 0.6806995, 0.107397],
                    [0.08830246, 0.28171884, 0.6299787],
                ],
                "f",
            ).T
        )
        @ np.array(
            [
                [0.2104543, 0.7936178, -0.004072],
                [1.9779985, -2.428592, 0.4505937],
                [0.025904, 0.782772, -0.808676],
            ],
            "f",
        ).T
    )


def palette(ref):
    a = np.asarray(ref)
    colors = a[a[:, :, 3] > 160, :3]
    reduced = Image.fromarray(colors[None]).quantize(112, dither=Image.Dither.NONE)
    pal = np.array(reduced.getpalette(), dtype="B").reshape(-1, 3)
    # Reserve the rarest painted sparks, not just the midtones.
    order = np.argsort(colors[:, 0].astype(float) - 1.55 * colors[:, 1])
    pal = np.vstack(
        (pal, colors[order[-84::7]], colors[np.argsort(colors.sum(1))[-40::5]])
    )
    return pal, cKDTree(oklab(pal))


def match(rgb, mask, pal):
    result = np.zeros((*mask.shape, 4), "B")
    result[mask, :3] = pal[0][pal[1].query(oklab(rgb[mask].clip(0, 255)))[1]]
    result[mask, 3] = 255
    return Image.fromarray(result)


def shrink(rgb, weights, s):
    h, w = rgb.shape[:2]
    v = rgb.clip(0, 255) / 255
    linear = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    avg = (linear * weights[:, :, None]).reshape(h // s, s, w // s, s, 3).sum(
        (1, 3)
    ) / np.maximum(0.01, weights.reshape(h // s, s, w // s, s).sum((1, 3))[:, :, None])
    return 255 * np.where(
        avg < 0.0031308, avg * 12.92, 1.055 * avg ** (1 / 2.4) - 0.055
    )


def convert(sequence):
    sys.path.insert(0, str(Path.home() / ".agents/skills/spritesheet-expert/scripts"))
    from convert_pixel_art import compile_conversion, sheet

    data = io.BytesIO()
    sheet(sequence, (len(sequence), 1)).save(data, format="PNG")
    return compile_conversion(
        {
            "operation": "convert-to-pixel-art",
            "grid": [len(sequence), 1],
            "cell": [224, 160],
            "palette_size": 112,
            "semantics": "variants",
            "state": "samples",
        },
        "samples.png",
        source_bytes=data.getvalue(),
    )[1]


def render(cfg, d, k, j, tex, pal, compare=False):
    s = 3
    tri, uv, parts = geometry(d, k)
    v = project(cfg, j, d[k], k)
    x, y, _ = v.T
    margin = min(x.min(), 224 - x.max(), y.min(), 160 - y.max())
    v[:, :2] *= s
    z, raw, part = draw(v, tri, uv, tex, 224 * s, parts, COLORS)
    z, raw, part = [a[: 160 * s] for a in (z, raw, part)]
    on = z > -8
    h = z * cfg["scale"] * s
    gy, gx = np.gradient(h)
    length = np.sqrt(gx**2 + gy**2 + 1)
    nx, ny, nz = -gx / length, gy / length, 1 / length
    key = -0.43 * nx + 0.61 * ny + 0.666 * nz
    rim = np.maximum(0.0, 0.66 * nx + 0.64 * ny - 0.32 * nz)
    occlusion = np.clip((nd.maximum_filter(h, 15) - h - 5) / 32, 0, 1)
    value = raw.mean(2)
    grain = value - nd.gaussian_filter(value, 3.15)
    seams = (nd.maximum_filter(h, 5) - h > 11) | (part != nd.minimum_filter(part, 3))
    strokes = (nd.maximum_filter(key, 3) - key > 0.68) & (nz < 0.5)
    edge = on & ~nd.binary_erosion(on, iterations=2)
    light = (
        0.61
        + 0.54 * np.round(4 * key.clip(-0.6, 1)) * 0.25
        + 0.32 * rim
        - 0.34 * occlusion
    )
    bright = np.maximum(0, key - 0.79) * 74 + rim * 41
    shade = raw * light[:, :, None] + (bright + grain * 0.76 - 10)[:, :, None]
    shade[seams | strokes] *= 0.41
    shade[edge] *= 0.29
    teeth = (part == 1) | (part == 6) | (part == 15)
    wound = (raw[:, :, 0] > raw[:, :, 1] * 1.68) & (raw[:, :, 0] > 56)
    # Fibres follow the tufts, broken highlights pick out the stitches.
    coat = (part == 4) | (part == 5) | (part == 7) | (part == 8) | (part == 9)
    shade[coat] *= (0.82 + 0.22 * nx[coat] + 0.11 * np.cos(13 * nx[coat]))[:, None]
    shade[teeth] *= 0.78
    # Preserve cool metal and pale nail edges against the brown background.
    shade[(part == 6) & (key > 0.5)] += np.array([17, 19, 23])
    shade[(part == 1) & (key > 0.5)] += np.array([13, 8, 7])
    shade[(part == 3)] += np.array([15, 1, 0])
    # Lit bevels along the edges of wounds, buckles, cloth and the wet muzzle.
    wet = (
        (wound | teeth | (raw[:, :, 0] > 1.41 * raw[:, :, 1]))
        & (key > 0.77)
        & (grain > 6)
    )
    shade[wet] += np.array([38, 24, 15])
    shade[(part == 4) & (ny > 0.35)] += np.array([27, 19, 11])
    if k.startswith("attack_"):
        # Let the throat absorb torchlight and break the knuckles into lit planes.
        throat = part == 11
        shade[throat] = [18, 7, 6]
        # Pick out the two lit ridges on the tongue inside the visible throat.
        ty, tx = np.nonzero(throat)
        if len(ty) and np.ptp(ty) > 5 * s:
            u = (tx - tx.min()) * 2 / max(1, np.ptp(tx)) - 1
            v = (ty - ty.min()) / np.ptp(ty)
            bulge = (u / 0.72) ** 2 + ((v - 0.77) / 0.32) ** 2
            ridge = (bulge < 1) * (
                0.56
                + 0.24 * (bulge < 0.71)
                + 0.32 * (bulge < 0.45)
                - 0.4 * (abs(u) < 0.1)
            )
            shade[ty, tx] += ridge[:, None] * np.array([113, 46, 32])
            rim = (abs(u) > 0.76) & (v > 0.36)
            shade[ty[rim], tx[rim]] += [59, 19, 13]
            shine = (abs(bulge - 0.52) < 0.17) & (u < -0.1)
            shade[ty[shine], tx[shine]] += [51, 39, 19]
        shade[part == 2] *= 0.49
        shade[part == 3] *= [0.74, 0.51, 0.46]
        shade[part == 1] *= 1.12
        skin = (part == 13) | (part == 14)
        shade[skin] *= (
            0.84 + 0.14 * np.cos(16 * nx[skin]) + 0.09 * np.sin(11 * ny[skin])
        )[:, None]
        shade[skin & (ny > 0.41) & (key > 0.85)] += [39, 28, 12]
        # Bone-coloured points, rough skin, and a broken highlight along each tendon.
        nail = part == 15
        shade[nail] = (
            np.array([193, 155, 100]) * (0.68 + 0.46 * key[nail].clip(-0.5, 1))[:, None]
        )
        shade[nail & (nx < -0.28)] += [41, 36, 27]
        shade[nail & (nx > 0.58)] *= 0.55
        shade[skin & (nx > 0.44)] *= 0.65
        shade[skin & (key > 0.42) & (np.abs(nx + 0.49) < 0.16)] += [46, 37, 23]
        shade[skin & (np.abs(ny + 0.31) < 0.073)] *= 0.38
        shade[(part == 14)] *= [0.82, 0.94, 1.08]
        shade[skin & seams] *= 0.66
        shade[skin & (ny > 0.34) & (nz > 0.68)] *= 0.81
        shade[nail & (nx < -0.1) & (ny > 0)] += [36, 28, 21]
    boost = teeth | wound | (part == 4)
    silhouette = on.reshape(160, s, 224, s).sum((1, 3)) >= 4
    mask = (on.astype("f") * (1 + boost * 1.65)).reshape(160, s, 224, s).sum(
        (1, 3)
    ) >= 4
    mask &= nd.convolve(mask.astype("B"), np.ones((3, 3), "B")) > 1
    mask |= nd.binary_fill_holes(mask) & (
        nd.convolve(mask.astype("B"), np.ones((3, 3), "B")) >= 8
    )
    # Retain fine markings, and close one-sample breaks in contours.
    rich = shrink(shade, on.astype("f") * (1 + boost.astype("f") * 2.1), s)
    edge = mask & ~nd.binary_erosion(mask)
    rich[edge] *= 0.56
    rich += 0.38 * (rich - nd.gaussian_filter(rich, (0.92, 0.92, 0)))
    if k.startswith("attack_"):
        # Give each talon a lit crest even on the unlit side of a flexed finger.
        ivory = nail.reshape(160, s, 224, s).sum((1, 3)) >= 3
        rich[ivory] = np.maximum(rich[ivory], [119, 92, 60])
        rich[ivory & ~np.roll(ivory, 1, axis=1)] += [54, 49, 37]
        skin_px = skin.reshape(160, s, 224, s).sum((1, 3)) >= 4
        rich[skin_px & np.roll(ivory, -1, axis=0)] *= 0.4
    eyes = []
    rot = camera(cfg, j)
    for ei, (x, y, depth) in enumerate(project(cfg, j, d["eyes_" + k], k)):
        facing = (
            rot[2]
            @ d["head_" + k][:3, :3]
            @ np.array([-0.68 if ei == 0 else 0.68, 0, 1])
        )
        ix, iy = int(x), int(y)
        if (
            j in (3, 4, 5)
            or facing < 0.21
            or not mask[iy, ix]
            or z[iy * s, ix * s] - depth > 0.054
        ):
            continue
        eyes.append([round(float(x), 2), round(float(y), 2)])
        rich[iy - 1 : iy + 2, ix - 2 : ix + 2] *= 0.36
        rich[iy, ix] = [253, 204, 102]
    variants = []
    if compare:
        rgb = raw * (0.76 + 0.38 * key[:, :, None])
        reduced = shrink(rgb, on.astype("f"), s)
        variants.append(match(reduced, silhouette, pal))
        yy, xx = np.indices(mask.shape)
        bayer = (
            np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]])[
                yy % 4, xx % 4
            ]
            - 7.5
        )
        variants.append(
            match(
                reduced + (bayer * 0.78 * (reduced.mean(2) < 56))[:, :, None],
                silhouette,
                pal,
            )
        )
        variants.append(match(shrink(shade, on.astype("f"), s), silhouette, pal))
        features = shrink(rgb, on.astype("f") * (1 + boost.astype("f") * 3), s)
        features[edge] *= 0.46
        variants.append(match(features, mask, pal))
        variants.append(
            Image.fromarray(np.dstack([rgb.clip(0, 255), on * 255]).astype("B"))
        )
    return match(rich, mask, pal), eyes, float(margin), variants
