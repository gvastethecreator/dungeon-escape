"""Render the side and rear poses of the painted biome enemies. See SKILL.md."""

import argparse
import json
import math
import re
import runpy
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from roster_floor import ROOT, ROSTER, SIZE
from scipy import ndimage as nd

# Pivot, shoulder cut, hip, skull bounds, depth. Traced in the original 160 px grid.
# The near arm goes over the chest. Split the legs below the pelvis.
MOLTEN = [
    ("beast", 34, 81, 111, (51, 44, 109, 130), 40),
    ("walker", 58, 64, 97, (57, 4, 103, 66), 14),
    ("wraith", 59, 67, 82, (60, 4, 100, 68), 10),
    ("walker", 42, 62, 89, (53, 11, 107, 90), 24),
    ("walker", 63, 46, 85, (70, 5, 90, 33), 10),
    ("wing", 60, 69, 106, (67, 49, 93, 80), 13),
    ("walker", 40, 55, 96, (61, 28, 99, 77), 25),
    ("crawler", 53, 109, 131, (64, 97, 96, 139), 36),
    ("mound", 35, 120, 139, (56, 73, 104, 149), 40),
    ("wraith", 61, 52, 84, (65, 18, 96, 75), 12),
    ("beast", 45, 79, 108, (52, 43, 108, 131), 42),
]

Y, X = np.mgrid[:160, :160]
F = np.abs(X - 79.5)
SIDE = 144
COLUMNS = (SIZE[0] - 640) // SIDE


def poly(points):
    im = Image.new("1", (160, 160))
    ImageDraw.Draw(im).polygon(points, 1)
    return np.array(im)


def oval(box):
    x, y, r, b = box
    return ((X - (x + r) / 2) / ((r - x) / 2)) ** 2 + (
        (Y - (y + b) / 2) / ((b - y) / 2)
    ) ** 2 <= 1


def stroke(tile):
    # One pixel of ink where two overlapping limbs meet.
    alpha = tile[:, :, 3] > 90
    edge = alpha & ~nd.binary_erosion(alpha)
    tile[edge, :3] = tile[edge, :3] * 0.67
    tile[~alpha] = 0
    return tile


class Painter:
    """Orthographic projections of the painted pieces on a jointed rig."""

    def __init__(self, source, view, phase):
        angle = view * math.pi / 4
        self.c, self.s = math.cos(angle), math.sin(angle)
        self.time = phase * math.pi / 3
        self.walk = math.sin(self.time)
        self.lift = math.cos(self.time)
        self.strike = (0, -0.32, 1)[phase - 5] if phase >= 6 else 0
        if self.strike:
            self.lift = self.walk = 0
        self.source = source
        self.image = Image.new("RGBA", (240, 224))
        self.eyes = []

    def part(
        self,
        mask,
        pivot,
        z=0,
        *,
        scale=1,
        dy=0,
        light=1,
        depth=0,
        swing=0,
        knee=0,
        lift=0,
        cloth=0,
        texture=None,
        shift=0,
    ):
        # Forward and vertical travel along the chain through shoulder, elbow and wrist.
        # Depth changes the width visible in profile independently from the joint angle.
        x, y = pivot
        source = self.source if texture is None else texture
        mask = mask & (source[:, :, 3] > 65)
        labels, n = nd.label(mask, np.ones((3, 3)))
        if n > 1:
            sizes = np.bincount(labels.ravel())[1:]
            mask &= np.r_[False, sizes > max(8, sizes.max() * 0.095)][labels]
        box = Image.fromarray(mask).getbbox()
        if not box:
            return
        left, top, right, bottom = box
        crop = np.array(source[top:bottom, left:right])
        crop[~mask[top:bottom, left:right]] = 0
        height, width = crop.shape[:2]
        rows = np.arange(top, bottom)[:, None]
        chain = np.clip((rows - y) / max(1, bottom - y), 0, 1)
        bend = np.sin(chain * np.pi)
        reach = swing * chain + knee * bend
        if cloth:
            reach = reach + cloth * chain * np.sin(chain * 4 - self.time)
        factor = np.hypot(self.c, depth * self.s) if depth else 1
        zoom = scale * factor
        extent = max(abs(left - x), abs(right - x)) * zoom + np.max(np.abs(reach)) + 2
        half = math.ceil(extent)
        dest_x = 120 + (x - 80) * self.c - z * self.s + shift
        start = round(dest_x) - half
        col = np.arange(2 * half) - half
        u = (col + self.s * reach) / zoom
        if self.c < -1e-6:
            u = -u
        src = np.floor(u + x - left + 0.5).astype(int)
        good = (src >= 0) & (src < width)
        rgba = crop[rows - top, src.clip(0, width - 1)]
        rgba[~good] = 0
        rgba[:, :, :3] = np.clip(rgba[:, :, :3] * light, 0, 255)
        im = Image.fromarray(stroke(rgba))
        if lift:
            im = im.resize(
                (im.width, max(2, height - round(lift))), Image.Resampling.NEAREST
            )
        self.image.alpha_composite(im, (start, 32 + top + round(dy)))

    def face(self, mask, box, z, dy, eyes, *, depth=0.94, rear=None, snout=0):
        # Wrap the drawing around the brow and project the visible arc.
        x0, y0, x1, y1 = box
        cx, rx = (x0 + x1) / 2, (x1 - x0) / 2
        radius = rx * math.hypot(self.c, depth * self.s)
        r = math.ceil(radius)
        x = round(120 + (cx - 80) * self.c - z * self.s)
        y = round(32 + y0 + dy)
        t = (np.arange(-r, r + 1) / radius).clip(-1, 1)
        delta = np.arcsin(t)
        # The seam behind the cheek uses the scales on the near side.
        angle = (0.54 if abs(self.c) < 0.01 else 0.70) * math.atan2(
            depth * self.s, self.c
        )
        theta = delta + angle
        side = np.sin(theta)
        front = np.cos(theta)
        u = np.where(front >= 0, side, np.sign(side) * (0.55 + 0.45 * (1 + front)))
        ix = np.round(cx + rx * u).astype(int).clip(0, 159)
        rows = np.arange(y0, y1)[:, None]
        src = self.source if rear is None or self.c > 0 else rear
        part = np.array(src[rows, ix])
        edges = np.maximum(0, 1 - ((rows - (y1 + y0) / 2) / ((y1 - y0) / 2)) ** 2)
        valid = (t**2 < edges**0.56) & mask[
            rows, np.round(cx + rx * t).astype(int).clip(0, 159)
        ]
        part[~valid] = 0
        # Dark edge on the trailing side of the jaw.
        part[:, front < -0.5, 3] = 0
        shade = (0.58 + 0.55 * np.cos(delta)) * (0.93 + 0.07 * front)
        part[:, :, :3] = np.clip(part[:, :, :3] * shade[None, :, None], 0, 255)
        if snout:
            muzzle = np.clip((rows - y0) / (y1 - y0) * 2 - 1, 0, 1)
            skew = np.rint(snout * self.s * muzzle).astype(int)
            pad = int(abs(snout))
            line = np.arange(part.shape[1] + pad * 2) + skew - pad
            part = np.pad(part, ((0, 0), (pad, pad), (0, 0)))[
                rows - y0, (line + pad).clip(0, 2 * r + 2 * pad)
            ]
            r += pad
        self.image.alpha_composite(Image.fromarray(stroke(part)), (x - r, y))
        if self.c < -0.01 or eyes is None:
            return
        for a, b in zip(eyes[::2], eyes[1::2]):
            phi = math.asin(max(-1, min(1, (a - cx) / rx))) - angle
            if math.cos(phi) < 0.22 or (abs(self.c) < 0.01 and (a - cx) * self.s < 0):
                continue
            px = (
                x
                + radius * math.sin(phi)
                - snout * self.s * max(0, (b - y0) * 2 / (y1 - y0) - 1)
            )
            py = y + (b - y0)
            self.eyes.append((px, py))

    def finish(self, bottom):
        box = self.image.getbbox()
        # Keep one scale for both axes. Leave air around a reaching paw.
        w, h = box[2] - box[0], box[3] - box[1]
        ratio = min(1, 156 / w, (158 - bottom) / h)
        x = round(120 - 80 / ratio)
        x = min(max(x, box[2] + 1 - round(160 / ratio)), box[0] - 1)
        y = box[3] - round((160 - bottom) / ratio)
        n = round(160 / ratio)
        frame = self.image.crop((x, y, x + n, y + n)).resize(
            (SIDE, SIDE), Image.Resampling.LANCZOS
        )
        eye = []
        for a, b in self.eyes:
            u, v = round((a - x) * 160 / n), round((b - y) * 160 / n)
            if (
                0 <= u < 160
                and 0 <= v < 160
                and frame.getpixel((int(u * SIDE / 160), int(v * SIDE / 160)))[3] > 115
            ):
                eye.extend([u, v])
        return frame, eye


@lru_cache(maxsize=1)
def masters():
    return (
        Image.open(
            ROOT / "public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp"
        ),
        json.loads((ROOT / "src/world/ancient-eyes.json").read_text()),
    )


def rigged(i, source, view, phase, rig):
    """Use the posed anatomy as an underpainting. Fit the shell to each pose."""
    sheet, table = masters()
    name = ROSTER[i]
    pose = (0, 1, 2, 3, 4, 5, 7, 9)[phase]
    x, y, w, h, *eyes = table[name][pose * 8 + view]
    spr = sheet.crop((x, y, x + w, y + h))
    rgba = np.array(spr)
    mask = rgba[:, :, 3] > 92
    yy = np.where(mask)[0]
    top = yy.min()
    foot = yy.max()
    # Transfer darks and highlights separately so claws and wing bones stay pale.
    rgb = source[:, :, :3][source[:, :, 3] > 128]
    luma = rgba[:, :, :3].mean(2)
    values = rgb[np.argsort(rgb.mean(1))]
    ramp = nd.gaussian_filter1d(
        np.array(values, dtype=float), max(2, len(values) // 58), axis=0
    )
    order = luma[mask].argsort().argsort()
    rgba[mask, :3] = np.clip(
        0.80 * ramp[(order * (len(ramp) - 1) / (len(order) - 1)).astype(int)]
        + 0.2 * rgba[mask, :3],
        0,
        255,
    )
    if i == 10:
        # Lay the tapered, ridged shell over the spine, stopping before the claws.
        spine = np.zeros_like(mask)
        for u in range(w):
            rows = np.where(mask[:, u])[0]
            if len(rows) > 4:
                spine[
                    rows[0] : rows[0] + min(32, int((rows[-1] - rows[0]) * 0.75) + 4), u
                ] = True
        spine = nd.binary_closing(spine, iterations=2) & mask
        v, u = np.where(spine & (np.arange(h)[:, None] < top + 42))
        a = (u - u.min()) / (u.max() - u.min())
        b = (v - np.argmax(spine, 0)[u]) / 32
        su = (80 + (a - 0.5) * (42 if view in (3, 4, 5) else 32)).astype(int)
        sv = (47 + np.clip(b + 0.21 * np.abs(a - 0.5), 0, 1) * 52).astype(int)
        rgba[v, u, :3] = np.clip(
            source[sv, su, :3] * (1.12 - 0.32 * b[:, None]) + 0.15 * rgba[v, u, :3],
            0,
            255,
        )
        # Keep the trailing feet and the edge of the shell out of the orange floor light.
        rim = mask & ~nd.binary_erosion(mask, iterations=2)
        rgba[rim, :3] = rgba[rim, :3] * 0.29
        rgba[spine, :3] = np.clip(
            (rgba[spine, :3].astype(float) - 35) * 1.5 + 25, 2, 235
        )
        eyes = []
    elif i == 0:
        # The crown is made of the basalt scales from the drawing.
        v, u = np.where(mask & (np.arange(h)[:, None] < top + 23))
        a = (u - u.min()) / (u.max() - u.min())
        b = (v - top) / 23
        su = (80 + (a - 0.5) * 60).astype(int)
        sv = (47 + b * 43).astype(int)
        color = source[sv, su, :3]
        rgba[v, u, :3] = np.clip(0.73 * color + 0.27 * rgba[v, u, :3], 0, 255)
    elif i == 5:
        # Mark the fold of each wing with the glowing veins of the local membrane.
        v, u = np.where(mask & (np.arange(h)[:, None] < top + 42))
        su = (80 + (u / w - 0.5) * 126).astype(int)
        sv = (20 + (v - top) * 1.45).astype(int)
        mat = source[sv, su]
        use = mat[:, 3] > 128
        rgba[v[use], u[use], :3] = 0.72 * mat[use, :3] + 0.28 * rgba[v[use], u[use], :3]
    p = Painter(source, view, phase)
    spr = Image.fromarray(rgba)
    scale = min(154 / w, (1.32 if i == 5 else 1.26))
    sw, sh = round(w * scale), round(h * scale)
    x = 120 - sw // 2
    y = 185 - round(foot * scale)
    if i == 10:
        angle = view * math.pi / 4
        d = ImageDraw.Draw(p.image)
        pts = [
            (
                round(
                    120
                    + math.sin(angle) * (18 + t * 49)
                    + math.cos(angle) * 17 * math.sin(t * 3)
                ),
                round(y + 36 - 19 * math.sin(t * 3 + phase * 0.15)),
            )
            for t in np.linspace(0, 1, 35)
        ]
        d.line(pts, fill=(23, 13, 9), width=4)
        d.line(pts, fill=(102, 72, 49), width=2)
    p.image.alpha_composite(spr.resize((sw, sh), Image.Resampling.LANCZOS), (x, y))
    if i == 0 and eyes and phase != 7:
        # Retain the shorter jaw and small eyes of the basalt hound.
        px = x + np.mean(eyes[::2]) * sw / 160
        py = y + np.mean(eyes[1::2]) * sh / 160
        box = rig[4]
        stamp = Painter(source, view, phase)
        stamp.face(oval(box), box, 0, 0, [68.5, 102, 91.5, 102], snout=6)
        if stamp.eyes:
            left = round(px - np.mean([e[0] for e in stamp.eyes]) * 0.73)
            top = round(py - np.mean([e[1] for e in stamp.eyes]) * 0.73)
            p.image.alpha_composite(
                stamp.image.resize((175, 164), Image.Resampling.LANCZOS), (left, top)
            )
            p.eyes = [(left + u * 0.73, top + v * 0.73) for u, v in stamp.eyes]
            eyes = []
    for a, b in zip(eyes[::2], eyes[1::2]):
        p.eyes.append((x + a * sw / 160, y + b * sh / 160))
    return p.finish(19 if i == 5 else 5)


# Each entry binds a painted head and a dorsal material to a pose master.
# The boxes are in source pixels. Include horns and growths outside the skull.
# The order follows ROSTER. The same master can carry different anatomy.
VARIANTS = {
    "ash": [
        (0, (52, 54, 108, 127), (45, 36, 115, 69)),
        (1, (57, 6, 103, 59), (46, 34, 69, 96)),
        (2, (63, 5, 97, 43), (52, 25, 74, 79)),
        (0, (35, 33, 125, 114), (47, 28, 113, 55)),
        (4, (65, 4, 92, 34), (65, 32, 94, 85)),
        (5, (59, 56, 102, 111), (9, 19, 60, 81)),
        (6, (62, 5, 97, 40), (42, 43, 79, 83)),
        (7, (61, 96, 99, 138), (60, 63, 101, 105)),
        (8, (44, 82, 116, 154), (19, 70, 57, 133)),
        (9, (69, 4, 92, 44), (47, 18, 74, 71)),
        (10, (53, 17, 107, 98), (25, 12, 55, 70)),
    ],
    "backrooms": [
        (0, (41, 42, 119, 120), (24, 44, 58, 93)),
        (1, (45, 19, 115, 87), (49, 18, 111, 49)),
        (2, (56, 37, 104, 112), (58, 10, 83, 49)),
        (7, (45, 65, 115, 124), (46, 52, 113, 81)),
        (4, (71, 40, 89, 71), (69, 64, 94, 111)),
        (5, (61, 61, 99, 104), (6, 20, 70, 82)),
        (6, (68, 5, 102, 37), (44, 29, 72, 68)),
        (7, (52, 47, 108, 111), (52, 42, 106, 75)),
        (8, (48, 64, 112, 149), (14, 74, 50, 147)),
        (9, (67, 26, 92, 56), (62, 48, 98, 94)),
        (10, (44, 35, 116, 97), (32, 50, 60, 89)),
    ],
    "frost": [
        (0, (49, 63, 111, 124), (40, 42, 120, 79)),
        (1, (54, 15, 106, 70), (55, 19, 105, 55)),
        (2, (64, 10, 96, 49), (41, 29, 73, 94)),
        (0, (55, 50, 105, 121), (50, 29, 110, 79)),
        (4, (63, 5, 94, 45), (53, 31, 83, 77)),
        (5, (57, 61, 103, 111), (5, 17, 63, 78)),
        (6, (62, 5, 99, 48), (31, 22, 68, 62)),
        (7, (53, 92, 107, 150), (45, 38, 115, 89)),
        (8, (51, 87, 109, 154), (36, 68, 65, 132)),
        (9, (62, 6, 89, 39), (60, 19, 92, 67)),
        (10, (58, 67, 102, 152), (49, 33, 110, 85)),
    ],
    "fungal": [
        (0, (37, 67, 123, 134), (40, 29, 120, 71)),
        (1, (51, 29, 108, 104), (61, 5, 102, 50)),
        (2, (59, 14, 101, 64), (32, 8, 76, 55)),
        (0, (43, 66, 103, 134), (49, 24, 112, 76)),
        (4, (65, 37, 96, 77), (83, 41, 110, 76)),
        (5, (56, 49, 104, 89), (8, 22, 61, 88)),
        (6, (60, 8, 96, 52), (22, 25, 63, 66)),
        (7, (54, 103, 106, 145), (41, 58, 119, 109)),
        (8, (39, 77, 121, 151), (6, 74, 48, 123)),
        (9, (62, 5, 90, 45), (55, 21, 70, 63)),
        (10, (54, 65, 106, 123), (48, 36, 111, 85)),
    ],
    "grim": [
        (0, (51, 65, 109, 128), (49, 26, 110, 80)),
        (1, (46, 12, 108, 83), (54, 19, 103, 41)),
        (2, (63, 5, 97, 55), (60, 32, 96, 91)),
        (10, (56, 83, 105, 147), (53, 54, 107, 97)),
        (4, (76, 4, 96, 32), (59, 26, 90, 92)),
        (5, (62, 41, 98, 94), (6, 5, 66, 92)),
        (6, (52, 13, 101, 62), (91, 8, 131, 63)),
        (7, (60, 68, 100, 122), (40, 35, 116, 79)),
        (8, (29, 65, 99, 148), (90, 49, 133, 114)),
        (9, (66, 5, 88, 41), (59, 23, 77, 72)),
        (10, (55, 59, 105, 129), (40, 9, 121, 67)),
    ],
    "iron": [
        (0, (47, 46, 113, 125), (40, 27, 108, 70)),
        (1, (47, 5, 113, 68), (57, 49, 101, 94)),
        (2, (58, 5, 102, 52), (51, 29, 99, 83)),
        (0, (52, 71, 108, 146), (30, 29, 95, 91)),
        (4, (68, 5, 92, 36), (45, 24, 80, 77)),
        (5, (60, 60, 100, 106), (8, 21, 61, 83)),
        (6, (72, 5, 108, 41), (66, 34, 113, 82)),
        (7, (54, 85, 106, 137), (47, 56, 113, 104)),
        (8, (42, 85, 118, 150), (17, 90, 58, 138)),
        (9, (69, 6, 90, 41), (51, 18, 73, 57)),
        (10, (54, 69, 106, 137), (42, 31, 118, 83)),
    ],
    "obsidian": [
        (0, (46, 48, 114, 127), (19, 58, 48, 115)),
        (1, (49, 7, 111, 62), (55, 45, 96, 92)),
        (2, (55, 10, 105, 56), (43, 33, 72, 107)),
        (0, (52, 54, 108, 132), (40, 25, 112, 80)),
        (4, (67, 5, 94, 37), (52, 27, 84, 80)),
        (5, (58, 54, 102, 102), (8, 22, 64, 82)),
        (6, (72, 5, 108, 45), (70, 37, 115, 80)),
        (7, (57, 78, 103, 130), (54, 60, 106, 105)),
        (8, (45, 76, 115, 142), (20, 67, 61, 137)),
        (9, (69, 8, 90, 39), (54, 27, 76, 63)),
        (10, (51, 58, 109, 131), (41, 21, 119, 81)),
    ],
    "sunken": [
        (0, (41, 60, 119, 131), (41, 51, 110, 79)),
        (10, (46, 48, 114, 151), (54, 40, 107, 90)),
        (2, (54, 4, 106, 56), (50, 17, 75, 57)),
        (7, (54, 56, 106, 132), (37, 50, 118, 85)),
        (4, (67, 34, 92, 63), (62, 56, 95, 96)),
        (5, (60, 45, 100, 107), (5, 48, 66, 95)),
        (6, (73, 5, 109, 43), (58, 36, 116, 87)),
        (7, (52, 86, 108, 132), (46, 54, 114, 104)),
        (8, (42, 51, 118, 151), (18, 81, 52, 140)),
        (9, (66, 6, 89, 39), (57, 24, 78, 65)),
        (10, (45, 68, 106, 125), (44, 51, 103, 79)),
    ],
    "verdant": [
        (0, (40, 52, 120, 131), (42, 32, 117, 70)),
        (1, (59, 38, 101, 87), (53, 7, 78, 52)),
        (2, (66, 5, 94, 48), (58, 26, 82, 89)),
        (0, (52, 74, 109, 142), (43, 15, 112, 96)),
        (4, (68, 25, 95, 62), (46, 6, 80, 74)),
        (5, (60, 45, 100, 94), (8, 7, 67, 81)),
        (6, (60, 5, 99, 48), (25, 26, 68, 78)),
        (7, (55, 85, 105, 139), (50, 31, 106, 98)),
        (8, (44, 89, 111, 152), (22, 80, 53, 143)),
        (9, (69, 6, 94, 39), (33, 17, 69, 67)),
        (10, (53, 68, 107, 146), (43, 23, 116, 89)),
    ],
}


def drifter(source, eye, view, phase, box, i, mood):
    p = Painter(source, view, phase)
    wing = i == 5 or mood in ("fungal", "obsidian")
    bottom = 160 - int(np.where(source[:, :, 3] > 80)[0].max()) - 1
    waist = 20 if wing else 17 if mood == "sunken" else 23
    body = F <= waist
    if mood == "frost" and i == 2:
        body = F < 12
    y = box[1] + (box[3] - box[1]) * 0.5
    for sign in (-1, 1):
        direction = sign * p.s
        if direction > 0:
            continue
        # The far membrane folds out of sight in profile.
        if abs(p.c) > 0.1:
            p.part(
                ~body & ((X < 80) if sign < 0 else (X >= 80)),
                (80 + waist * sign, y),
                -5,
                depth=0.51 + 0.19 * p.lift if wing else 0.82,
                light=0.77,
                swing=-7 - 7 * p.lift,
                knee=-5,
                cloth=5,
                lift=(14 if wing else 6) * p.lift,
            )
    tex = source.copy()
    if mood != "frost" or i != 2:
        # Use feather or cloth on the back of the hood.
        fore = oval(box)
        u = (80 + np.where(X < 80, -1, 1) * (waist * 0.84 - 0.6 * F)).astype(int)
        mirror = source[Y[fore], u[fore]]
        # Narrow hoods may not fill the entire sampled arc. Extend the seam
        # from the closest opaque stitch before applying the silhouette.
        empty = mirror[:, 3] < 128
        if empty.any():
            seam = source[
                (box[1] + (Y - box[1]) * 0.28).astype(int).clip(0, 159),
                (80 + ((X - 80) * 0.57)).astype(int),
            ]
            idx = nd.distance_transform_edt(
                seam[:, :, 3] < 128, return_indices=True, return_distances=False
            )
            seam = seam[tuple(idx)]
            mirror[empty] = seam[fore][empty]
            mirror[empty, :3] = (mirror[empty, :3] * 0.69).astype("B")
        if mood == "sunken" and i == 2:
            mirror = source[
                (30 + (Y[fore] - 5) * 0.3).astype(int),
                (80 + (X[fore] - 80) * 0.68).astype(int),
            ]
        mirror[:, 3] = tex[fore][:, 3]
        tex[fore] = mirror
    p.part(body, (80, y), 0, depth=0.78, texture=tex, cloth=5, swing=-18, dy=2 * p.lift)
    if p.c > -0.01:
        p.face(oval(box), box, 2 + 3 * p.strike, 2 * p.lift, eye, snout=2)
    for sign in (-1, 1):
        if sign * p.s <= 0:
            continue
        p.part(
            ~body & ((X < 80) if sign < 0 else (X >= 80)),
            (80 + waist * sign, y),
            1,
            depth=0.51 + 0.19 * p.lift if wing else 0.82,
            light=1.14,
            swing=(-21 - 12 * p.lift if wing else 12 + 12 * p.strike),
            knee=-4,
            cloth=4,
            lift=(19 if wing else 6) * p.lift + 14 * p.strike,
        )
    return p.finish(bottom)


def variant(mood, i, source, eye, view, phase):
    """Bind each head, coat, back and weapon to the posed master."""
    master, box, panel = VARIANTS[mood][i]
    if master in (2, 5):
        return drifter(source, eye, view, phase, box, i, mood)
    sheet, table = masters()
    pose = (0, 1, 2, 3, 4, 5, 7, 9)[phase]
    x, y, w, h, *eyes = table[ROSTER[master]][pose * 8 + view]
    spr = sheet.crop((x, y, x + w, y + h))
    a = np.array(spr)
    mask = a[:, :, 3] > 96
    v, u = np.where(mask)
    y0, y1 = Image.fromarray(source).getbbox()[1::2]
    p = Painter(source, view, phase)
    front = p.c > -0.01
    # Start with a single continuous light ramp sampled from this drawing.
    rgb = source[:, :, :3][source[:, :, 3] > 128]
    lum = a[:, :, :3].mean(2)
    order = np.argsort(rgb.mean(1))
    ramp = nd.gaussian_filter1d(
        rgb[order].astype(float), max(2, len(order) // 64), axis=0
    )
    surface = np.clip(
        (lum[v, u] - np.percentile(lum[mask], 2))
        / max(10, np.percentile(lum[mask], 98) - np.percentile(lum[mask], 2)),
        0,
        1,
    )
    tone = ramp[(surface * (len(ramp) - 1)).astype(int)]
    # A material strip follows the arc over the spine. Transparent gaps retain
    # the painted local ramp and the occlusion of the original pose.
    top, bottom = v.min(), v.max()
    t = (v - top) / (bottom - top)
    across = (u - u.min()) / (u.max() - u.min())
    depth = (v - np.argmax(mask, axis=0)[u]) / (bottom - top)
    l, b, r, d = panel
    su = (l + (r - l) * across).astype(int)
    sv = (b + (d - b) * np.clip(depth * 1.8, 0, 1)).astype(int)
    patch = source[sv, su]
    color = patch[:, :3] * (0.56 + 0.8 * surface[:, None])
    amount = (np.clip((0.68 - t) * 5, 0, 1) * 0.72 * (patch[:, 3] > 128))[:, None]
    ink = tone * (1 - amount) + color * amount
    a[v, u, :3] = np.clip(ink, 0, 255)
    # Oversized heads and shells have their own pivot. The drawing sets the
    # size in world space, the baked pose supplies the attack and foot contacts.
    height = y1 - y0
    scale = min((height - 2) / (bottom - top), 152 / (u.max() - u.min()))
    sw, sh = round(w * scale), round(h * scale)
    x = 120 - sw // 2
    y = 32 + y1 - round(bottom * scale)
    # Follow the eye sockets through the turn. On the back, seat the crest
    # over the highest point of the shoulders.
    if eyes and front:
        px = x + np.mean(eyes[0:4:2]) * sw / 160
        py = y + np.mean(eyes[1:4:2]) * sh / 160
    else:
        px = x + np.median(u[v <= top + 4]) * scale
        py = y + (top + 9) * scale
    left, top_y, right, base = box
    cx = (left + right) * 0.5
    cy = (base + top_y) * 0.5
    ratio = min(
        1.04,
        [49, 47, 42, 47, 27, 36, 34, 37, 62, 24, 47][i] / (right - left),
        [58, 55, 48, 53, 33, 46, 44, 42, 69, 29, 57][i] / (base - top_y),
    )
    anchor = eye[:4] if eye else [cx - 4, cy, cx + 4, cy]
    cap = Painter(source, view, phase)
    cap.face(oval(box), box, 0, 0, anchor, snout=6 if master in (0, 10) else 2)

    def place(layer, fx, fy, tx, ty, k):
        tile = layer.image.resize(
            (round(240 * k), round(224 * k)), Image.Resampling.LANCZOS
        )
        offset = (round(tx - fx * k), round(ty - fy * k))
        p.image.alpha_composite(tile, offset)
        return offset

    # Attach the dorsal crest using the actual silhouette of the drawing.
    crest = None
    if master in (0, 7, 10):
        crest = Painter(source, view, phase)
        edge = (Y < min(b + (d - b) * 0.68, anchor[1] - 3)) & (
            F < max(30, (r - l) * 0.6)
        )
        if (mood, i) in {("iron", 3), ("verdant", 10)}:
            edge = Y < anchor[1] - 10
        crest.part(edge, (80, b), 0, depth=0.72, light=1.05)
    if crest and crest.image.getbbox():
        bounds = crest.image.getbbox()
        high = y + (v.min() + 3) * scale
        at = x + np.median(u[v <= v.min() + 7]) * scale
        k = min(0.83, (sw * 0.74) / (bounds[2] - bounds[0]))
        place(
            crest, 120, bounds[1], at, high - min(11, (bounds[3] - bounds[1]) * 0.38), k
        )
    if (mood, i) == ("fungal", 3):
        tail = Painter(source, view, phase)
        tail.part((X > 110) & (Y > 90), (115, 104), 0, swing=10 * p.walk)
        place(tail, 155, 140, 120 + 39 * p.s, y + sh * 0.7, 0.93)
    p.image.alpha_composite(
        Image.fromarray(a).resize((sw, sh), Image.Resampling.LANCZOS), (x, y)
    )
    if front and eyes and cap.eyes:
        ex, ey = np.mean(cap.eyes, axis=0)
        dx, dy = place(cap, ex, ey, px, py, ratio)
        if eye:
            p.eyes = [(dx + ratio * ax, dy + ratio * ay) for ax, ay in cap.eyes]
    if front and (mood, i) == ("iron", 10):
        for sign in (-1, 1):
            if sign * p.s < 0 and abs(p.c) < 0.05:
                continue
            horn = Painter(source, view, phase)
            mask = (
                (F > 9)
                & (Y >= 68)
                & (Y < np.interp(F, [10, 21, 37, 56], [93, 92, 108, 115]))
            )
            horn.part(
                mask & ((X < 80) if sign < 0 else (X >= 80)),
                (80 + 12 * sign, 80),
                0,
                depth=0.65,
                light=1 if sign * p.s >= 0 else 0.65,
                swing=-14,
            )
            place(horn, 120, 112, px, py - 14, 0.77)
    return p.finish(160 - y1)


def flipper(source, eye, view, phase, skull):
    p = Painter(source, view, phase)
    near = 1 if p.s > 0 else -1
    for sign in (-near, near):
        if sign == near:
            back = source.copy()
            # Connect the dorsal ridge to the flippers with the same skin as
            # the snout. Only the near arc of the jaws is visible in profile.
            # Round the haunch into a taper and keep the fin behind the jaw.
            tail = oval((56, 51, 104, 119)) & (Y >= (52 if p.c > -0.01 else 58))
            v, u = np.where(tail)
            sample = source[
                61 + ((v - 58) * 0.38).astype(int), 80 + ((u - 80) * 0.53).astype(int)
            ].copy()
            shade = 0.91 - 0.55 * ((v - 69) / 55) ** 2 - 0.42 * ((u - 80) / 24) ** 2
            sample[:, :3] = (sample[:, :3] * shade[:, None]).clip(0, 255)
            back[v, u] = sample
            p.part(
                tail | ((Y < 58) & (F < 28) & (p.c < -0.01)),
                (80, 68),
                -5,
                texture=back,
                depth=0.91,
                dy=3 * p.lift,
            )
            if p.c > -0.01:
                p.face(oval(skull), skull, 7 + 9 * p.strike, 3 * p.lift, eye, snout=10)
        fluke = (
            (X < 80 if sign < 0 else X >= 80)
            & (Y >= 67)
            & (F >= np.interp(Y, [70, 99, 132], [19, 28, 30]))
        )
        p.part(
            fluke,
            (80 + 23 * sign, 76),
            -4,
            depth=1.13,
            light=1 if sign == near else 0.63,
            swing=-6 + 18 * sign * p.walk + 22 * p.strike,
            lift=10 * max(0, sign * p.lift) + 13 * p.strike,
            dy=2 * p.lift,
        )
    return p.finish(5)


def render(mood, i, source, eye, view, phase):
    rig = MOLTEN[i]
    molten = mood == "molten"
    if not molten:
        _, skull, patch = VARIANTS[mood][i]
        if mood == "sunken" and i == 1:
            return flipper(source, eye, view, phase, skull)
        if (mood, i) == ("ash", 7):
            rig = ("crawler", 53, 109, 131, skull, 36)
        elif i in (1, 4, 6, 8, 9) or (mood, i) == ("grim", 3):
            rig = {
                1: ("walker", 58, 54, 96, skull, 12),
                4: ("walker", 65, 40, 84, skull, 8),
                6: ("walker", 46, 41, 91, skull, 15),
                8: ("mound", 35, 110, 139, skull, 31),
                9: ("walker", 65, 39, 86, skull, 6),
                3: ("walker", 46, 64, 98, skull, 27),
            }[i]
        else:
            return variant(mood, i, source, eye, view, phase)
    if i in (0, 5, 10):
        return rigged(i, source, view, phase, rig)
    if (mood, i) == ("grim", 3):
        # The hooked tail overlaps the right forearm in the drawing.
        source = source.copy()
        source[:, 114:] = source[:, 45::-1]
    p = Painter(source, view, phase)
    role, shoulder, sy, hip, skull, muzzle = rig
    front = p.c > 0.01
    back = p.c < -0.01
    profile = abs(p.c) < 0.01
    floating = role == "wraith"

    lift = (1 - p.walk**2) * 2 if not floating else 3 * p.lift
    strike = p.strike
    bow = 5 * strike
    if strike:
        lift = 0
    body_y = lift + bow
    reach = (5 if i in (0, 3, 6, 10) else 3) * strike
    head = oval(skull)
    near = 1 if p.s > 0 else -1
    foot = 155 - int(np.where(source[:, :, 3] > 70)[0].max())
    # Back and crown share armour, scales or cloth, never teeth and pupils.
    x0, y0, x1, y1 = skull
    cx = (x0 + x1) // 2
    radius = (x1 - x0) // 2

    def panel(rect, target, curve=0, solid=True):
        # Mirror a patch of the original material about the dorsal ridge.
        l, t, r, b = rect
        a, top, right, bottom = target
        tx = np.clip(abs(X - (a + right) * 0.5) * 2 / (right - a), 0, 1)
        ty = np.clip((Y - top) / (bottom - top) + curve * tx, 0, 1)
        u = np.rint(l + (r - l) * tx).astype(int)
        v = np.rint(t + (b - t) * ty).astype(int)
        tex = source[v, u].copy()
        if solid:
            empty = tex[:, :, 3] < 128
            if empty.any():
                idx = nd.distance_transform_edt(
                    empty, return_indices=True, return_distances=False
                )
                tex[empty] = tex[tuple(idx[:, empty])]
        tex[:, :, :3] = (tex[:, :, :3] * (1 - 0.38 * tx**3)[:, :, None]).astype("B")
        return tex

    if not molten:
        crown = panel(patch, skull, 0.12)
        if i == 1:
            band = panel(
                (cx, max(1, y0 + 3), cx + radius - 2, y0 + int((y1 - y0) * 0.36)),
                skull,
                0.08,
            )
            crown = band
            if mood == "backrooms":
                crown = panel((80, 24, 94, 45), skull, 0.04)
    if molten:
        crown = panel(
            [
                (80, 46, 105, 74),
                (80, 10, 97, 29),
                (80, 14, 99, 51),
                (80, 15, 99, 48),
                (69, 19, 58, 57),
                (80, 72, 89, 99),
                (80, 6, 106, 31),
                (80, 57, 94, 85),
                (60, 86, 43, 128),
                (80, 46, 92, 71),
                (80, 46, 102, 78),
            ][i],
            skull,
            0.06,
            False,
        )
    crown[~head] = 0
    arms = (Y >= sy - 12) & (
        F
        >= np.interp(
            Y,
            [sy - 12, sy, sy + 22, hip + 18, 155],
            [80 - shoulder, 69 - shoulder, 72 - shoulder, 78 - shoulder, 76 - shoulder],
        )
    )
    leg = (Y > hip - 12) & ~arms
    ear = np.zeros_like(head)
    if molten:
        if i == 1:
            ear = poly([(12, 9), (52, 12), (65, 28), (61, 43), (50, 55), (27, 42)])
            ear |= ear[:, ::-1].copy()
            arms = (Y >= 51) & (
                F > np.interp(Y, [52, 64, 77, 96, 121], [22, 16, 20, 30, 35])
            )
            leg = (Y >= 88) & ~arms & (F < 33)
        if i == 3:
            ear = poly([(37, 3), (50, 3), (65, 34), (60, 54), (48, 50)])
            ear |= ear[:, ::-1].copy()
            arms = (
                (Y >= 44)
                & ~ear
                & (F > np.interp(Y, [40, 60, 80, 110, 140], [36, 29, 38, 43, 37]))
            )
            leg = (Y > 80) & ~arms & (F > 11) & (F < 40)
        if i == 6:
            arms = (Y >= 22) & (
                F > np.interp(Y, [22, 42, 59, 80, 108, 155], [32, 22, 29, 40, 39, 41])
            )
            leg = (Y >= 88) & ~arms & (F < 38) & (F > 6)
        if i == 4:
            arms = (Y >= 25) & (F > np.interp(Y, [27, 47, 70, 95], [16, 12, 12, 20]))
            leg = (Y >= 76) & ~arms
    else:
        if i == 1:
            ear = (F > radius - 4) & (Y < max(40, y0 + 23))
            if mood == "verdant":
                ear = Y < 48
            if mood == "frost":
                ear = Y < 21
            arms = (Y >= (18 if mood == "frost" else 36)) & (
                F > np.interp(Y, [34, 61, 81, 94, 119], [25, 16, 19, 28, 33])
            )
            leg = (Y > 85) & ~arms & (F < 43)
            if mood == "backrooms":
                arms = (Y > 58) & (
                    F > np.interp(Y, [58, 74, 94, 126], [22, 16, 27, 36])
                )
                leg = (Y > 94) & (F < 35) & ~arms
                ear[:] = False
                muzzle = 2
            if mood == "frost":
                arms = (
                    (Y >= 18)
                    & (F > np.interp(Y, [20, 41, 65, 80, 130], [34, 31, 24, 26, 60]))
                    & (Y < 97)
                )
                leg = (Y >= 87) & ~arms
        if i == 3:
            muzzle = 13
            arms = (F >= np.interp(Y, [44, 64, 96, 120], [21, 28, 37, 45])) & (Y < 126)
            arms |= (Y > 100) & (Y < 148) & (F > 49)
            leg = (Y >= 99) & (F > 18) & (F < 42)
            ear = (Y < 109) & (Y > 80) & (F > 10) & (F < 30)
            ear &= (Y < 93) | (F < 18)
        if i in (4, 9):
            arms = (Y >= 25) & (
                F > np.interp(Y, [27, 47, 70, 95, 154], [16, 10, 11, 17, 23])
            )
            leg = (Y >= 75) & ~arms
        if i == 6:
            arms = (Y >= 18) & (
                F > np.interp(Y, [21, 35, 55, 84, 108, 155], [27, 20, 25, 32, 38, 44])
            )
            leg = (Y > 84) & ~arms & (F < 43)
    if role == "wraith":
        arms = (Y >= sy - 7) & (F > 80 - shoulder)
    arms &= ~ear
    body = ~arms & ~ear
    if not floating:
        body &= Y < hip + 6

    # The shoulders overlap the chest by a few pixels.
    def limb(sign):
        right = (X >= 80) if sign > 0 else (X < 80)
        near_side = sign == near
        lit = 1.16 if near_side else (0.99 if back else 0.72)
        root = 80 + (80 - shoulder + 4) * sign
        stride = sign * p.walk
        if floating:
            p.part(
                arms & right,
                (root, sy),
                3,
                dy=body_y,
                light=lit,
                depth=0.92,
                swing=24 + 5 * stride + reach,
                cloth=4,
                lift=12 * strike,
            )
        else:
            p.part(
                arms & right,
                (root, sy),
                2,
                dy=body_y,
                light=lit,
                depth=0.98,
                swing=9 + stride * 18 + strike * 26,
                knee=-5 + strike * 10,
                lift=strike * 27 + body_y,
            )

    def hind(sign):
        right = (X >= 80) if sign > 0 else (X < 80)
        lit = 1.03 if sign == near else 0.61
        root = 80 + sign * ((80 - shoulder) * 0.57)
        p.part(
            leg & right,
            (root, hip),
            -3,
            dy=body_y,
            light=lit,
            depth=0.93,
            swing=1 - sign * p.walk * 16,
            knee=8,
            lift=max(0, sign * p.lift) * 10 + body_y,
        )

    def chest():
        if floating:
            tex = source.copy()
            tex[head] = crown[head]
            if molten and i == 2:
                tex = source.copy()
                if back:
                    hood = panel((61, 22, 49, 71), (60, 32, 100, 86))
                    tex[(F < 19) & (Y >= 40) & (Y < 83)] = hood[
                        (F < 19) & (Y >= 40) & (Y < 83)
                    ]
                if profile:
                    tex[(F < 17) & (Y > 52) & (Y < 79)] = source[
                        Y, (X + int(8 * p.s)).clip(0, 159)
                    ][(F < 17) & (Y > 52) & (Y < 79)]
            if i == 9:
                tex[head] = source[head]
                if not front:
                    tex[(F < 8) & (Y > 40) & (Y < 59)] = (8, 6, 8, 255)
            p.part(
                body,
                (80, sy),
                -1,
                depth=0.64,
                dy=body_y,
                light=0.88 if back else 1.12,
                texture=tex,
                cloth=5,
                swing=-16,
            )
            return
        radius = 80 - shoulder
        top = max(3, min(sy - 18, y1 - 18))
        bottom = hip + 13
        if molten and i == 6:
            top = 4
            radius = 44
        if molten and i == 3:
            top = 34
            bottom = 117
        shape = (80 - radius, top, 80 + radius, bottom)
        if molten:
            patch = {
                0: (115, 68, 138, 112),
                1: (81, 59, 97, 96),
                3: (108, 46, 133, 84),
                4: (80, 28, 92, 81),
                6: (80, 6, 114, 40),
                10: (80, 45, 104, 100),
            }[i]
        else:
            patch = VARIANTS[mood][i][2]
            if i == 6:
                shape = (48, 16, 112, 109)
        tex = panel(patch, shape, -0.13)
        if not molten:
            if i == 3:
                shape = (48, 44, 112, 116)
                tex = panel((80, 54, 94, 82), shape, -0.14)
                tex[Y < 63] = source[Y < 63]
            if i == 1 and mood == "backrooms":
                shape = (62, 66, 98, 110)
                tex = panel((80, 78, 92, 103), shape, 0.12)
            if i == 4 and mood in ("sunken", "backrooms", "verdant"):
                shape = (65, 30, 95, 98)
                tex = panel(patch, shape, -0.08)
            if front:
                faceward = (
                    (F < radius * 0.84)
                    & (Y >= y1 - 6)
                    & (Y < hip)
                    & (source[:, :, 3] > 128)
                )
                tex[faceward] = source[faceward]
            if i == 9:
                tex[head] = (12, 10, 14, 255)
                if mood == "verdant":
                    tex = source.copy()
                    tex[(Y < 43) & (F < 5)] = (13, 12, 11, 255)
                    tex[(Y > 31) & (F < 4), :3] = (32, 25, 18)
                    tex[(Y > 29) & (Y < 75) & (F < 3), 3] = 255
            if i == 1 and mood == "fungal":
                p.part((Y < 48) & (F < 28), (80, 28), 4, depth=0.94, dy=body_y)
        if molten and i == 6:
            tex[Y < 53] = source[Y < 53]
            # Layer the shoulder blades over a continuous band of back scales.
            backplate = panel((80, 6, 113, 40), (39, 5, 121, 110), 0.15)
            edge = (Y > 36 + (F * 0.42)) & (Y <= 104)
            tex[edge] = backplate[edge]
            if front:
                tex[(Y > 74) & (F < 24)] = source[(Y > 74) & (F < 24)]
        neck = oval(
            (cx - radius * 0.52, min(y1 - 22, sy + 6), cx + radius * 0.52, sy + 30)
        )
        if i == 3 and not molten:
            neck = oval((62, 63, 98, 117))
        if i == 1 and mood == "backrooms":
            neck = oval((66, 60, 94, 95))
        p.part(
            neck, (cx, sy), 0.45 * (muzzle + reach), depth=1.24, dy=body_y, texture=tex
        )
        torso = oval(shape)
        if molten and i == 6:
            torso &= F < np.interp(Y, [5, 45, 71, 110], [26, 48, 32, 22])
            if back:
                for yy in range(38, 96, 11):
                    plate = oval((69, yy, 91, yy + 16))
                    bone = panel((82, 9, 97, 19), (69, yy, 91, yy + 16), 0.31)
                    tex[plate] = bone[plate]
        p.part(
            torso,
            (80, sy),
            -2,
            depth=0.83,
            dy=body_y,
            light=1.05,
            texture=tex,
            swing=-reach * 0.2,
        )

    def ears(sign):
        if ear.any() and (sign == near or not profile):
            p.part(
                ear & ((X >= 80) if sign > 0 else (X < 80)),
                (80 + sign * (radius - 4), y0 + 20),
                muzzle + reach - 7,
                depth=0.84,
                dy=body_y,
                light=1 if sign == near else 0.65,
                swing=-4,
                shift=math.copysign(8, p.s) if profile else 0,
            )

    def skull_layer():
        if molten and i in (2, 9):
            if i == 9 and not back:
                p.face(head, skull, 6 + reach * 0.35, body_y, eye)
            return
        if back:
            if (mood, i) == ("verdant", 9):
                tex = source.copy()
                tex[(Y > 17) & (Y < 29) & (F < 10)] = (15, 13, 12, 255)
                p.part(head, (cx, y0), 0, dy=body_y, texture=tex, light=0.65)
                return
            if i == 3 and not molten:
                return
            if molten and i == 6:
                return
            p.part(
                head,
                (cx, y0),
                muzzle * 0.07 + reach * 0.20,
                dy=body_y,
                depth=0.9,
                texture=crown,
                light=0.88,
            )
        else:
            p.face(
                head,
                skull,
                muzzle + reach,
                body_y,
                eye,
                depth=1.06,
                snout=9 if i in (1, 3) else 2,
            )

    if role == "mound":
        # The skirt trails the heavy, bone-filled leading edge.
        if molten:
            tex = panel((55, 78, 21, 152), (6, 62, 154, 155), -0.18, False)
            tex[(F >= 32) | (Y > 140)] = source[(F >= 32) | (Y > 140)]
            tex[(F <= 28) & (Y < 82)] = source[(F <= 28) & (Y < 82)]
        else:
            tex = source.copy()
            # Sample only opaque material from the outside of the jaw.
            # Following the silhouette keeps the join round at the shoulders.
            for row in range(y0 + 6, 155):
                band = np.flatnonzero((source[row, :, 3] > 110) & (X[row] < 80))
                if len(band) > 3:
                    u = np.rint((F[row] / 34) ** 0.8 * (len(band) * 0.53)).astype(int)
                    flip = band[(len(band) // 2 - u).clip(0, len(band) - 1)]
                    coat = F[row] < 34
                    tex[row, coat] = source[row, flip[coat]]
        p.part(
            ((Y >= 60) & (Y <= 154) if molten else True) & (source[:, :, 3] > 110),
            (80, 80),
            -3,
            depth=0.96,
            texture=tex,
            light=0.96,
            cloth=3,
        )
        if not back:
            p.face(head, skull, muzzle + reach, body_y, eye, depth=1.05)
    elif role == "crawler":
        if mood == "ash":
            # The arched stinger pivots at the base of the segmented tail.
            p.part(
                (F < 23) & (Y < 87),
                (80, 73),
                -23,
                depth=0.90,
                swing=-7 - 6 * p.walk + 19 * strike,
                dy=body_y - 5,
            )
        for sign in (-near, near):
            if sign == near:
                if mood == "ash":
                    p.part(
                        oval((60, 76, 100, 121)), (80, 93), -14, depth=1.34, dy=body_y
                    )
                else:
                    p.part(
                        oval((51, 52, 109, 105)), (80, 85), -14, depth=1.28, dy=body_y
                    )
                p.part(oval((52, 71, 108, 109)), (80, 98), 10, depth=1.05, dy=body_y)
                if not back:
                    p.face(head, skull, 28 + reach, body_y, eye)
            if mood == "ash":
                claw = (
                    (Y > 111)
                    & (F > 17)
                    & (F < 57)
                    & ((X < 80) if sign < 0 else (X >= 80))
                )
                p.part(
                    claw,
                    (80 + sign * 25, 116),
                    39 + 13 * strike,
                    dy=body_y,
                    light=1.15 if sign == near else 0.7,
                    swing=10 + 9 * sign * p.walk,
                    depth=0.88,
                    lift=4 + 23 * strike,
                )
            for j in range(4):
                # Eight two-link legs. Alternate tetrapods carry the abdomen.
                step = (-1) ** j * sign

                def joint(x, y, z, sign=sign):
                    return (round(120 + sign * x * p.c - z * p.s), 32 + round(y))

                root = joint(12, 96 + body_y + j * 3, -10 + 6 * j)
                bend = joint(
                    42 - j * 4,
                    78 + body_y + j * 12 - strike * j * 10,
                    -39 + j * 26 + step * p.walk * 4,
                )
                foot_pos = joint(
                    74 - 4 * j - j * j * 3,
                    145 + 3 * j - max(0, step * p.lift) * 9 - strike * j * 13,
                    -60 + 40 * j + step * p.walk * 10,
                )
                draw = ImageDraw.Draw(p.image)
                for w, color in [
                    (10, (9, 7, 6)),
                    (7, (53, 39, 29)),
                    (5, (83, 62, 45)),
                    (3, (35, 26, 20)),
                ]:
                    draw.line([root, bend], fill=color, width=w)
                for k in range(26):
                    t = k / 25
                    x, y = (round((1 - t) * b + t * f) for b, f in zip(bend, foot_pos))
                    r = 5.2 - t * 4
                    draw.ellipse(
                        (x - r, y - r, x + r, y + r),
                        fill=(19, 14, 11),
                        outline=(8, 6, 5),
                    )
                    draw.arc(
                        (x - r + 1, y - r + 1, x + r - 1, y + r - 1),
                        193,
                        293,
                        fill=(140, 109, 81) if k % 8 == 0 else (66, 48, 34),
                        width=2,
                    )
    else:
        if back and (molten or i != 3):
            ears(-near)
        if i == 3:
            # Tapered tail, with the orange ember curling out behind the heels.
            points = []
            for t in np.linspace(0, 1, 36):
                points.append(
                    (
                        120 + round((11 + 57 * t) * p.s + 13 * p.c * math.sin(t * 4)),
                        32
                        + round(
                            (
                                104 + 40 * math.sin(t * 2)
                                if molten
                                else 90 + 36 * math.sin(t * 2.9)
                            )
                            + 4 * math.sin(p.time + 6 * t)
                        ),
                    )
                )
            d = ImageDraw.Draw(p.image)
            for j, (x, y) in enumerate(points):
                r = (4 - j / 19) if molten else (6 - j / 8)
                d.ellipse(
                    (x - r, y - r, x + r, y + r),
                    fill=(47 + j, 31, 24) if molten else (35, 26, 23),
                    outline=(28, 17, 13) if molten else (56, 45, 36),
                )
            if molten:
                d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(200, 83, 44))
        limb(-near)
        if not floating:
            hind(-near)
        if front:
            ears(-near)
        chest()
        if not floating:
            hind(near)
        if not back or not floating:
            skull_layer()
        if back and not floating:
            limb(-near)
        if not back or molten or i != 3:
            ears(near)
        limb(near)
    return p.finish(max(3, 5 + foot))


def register_parts(cell, mood, row, view, phase):
    # A wide tail or raised shell can clear its pivot after the body is fitted
    # to the cell. Seat the loose layer behind the body before baking relief.
    tail = (mood, row, view) == ("fungal", 3, 5)
    shell = row == 7 and phase == 6 and (mood, view) in {("frost", 4), ("sunken", 5)}
    hem = (mood, row) in {("iron", 9), ("sunken", 6)} or (
        (mood, row, view, phase) == ("backrooms", 4, 4, 7)
    )
    if not (tail or shell or hem):
        return cell
    pixels = np.asarray(cell)
    mask = pixels[:, :, 3] > 0
    labels, count = nd.label(nd.binary_dilation(mask, iterations=2))
    if count < 2:
        return cell
    body = labels == np.bincount(labels[mask]).argmax()
    loose = mask & ~body
    if loose.sum() < 60:
        return cell
    base = Image.fromarray(np.where(body[:, :, None], pixels, 0))
    layer = Image.fromarray(np.where(loose[:, :, None], pixels, 0))
    if tail:
        shift = (37, -11)
    elif shell:
        shift = (0, 15) if view == 4 else (-13, 15)
    else:
        # Tattered hems move with the belt, even at full extension.
        shift = (0, -16)
    joined = Image.new("RGBA", cell.size)
    joined.alpha_composite(layer, shift)
    joined.alpha_composite(base)
    if tail:
        # The gap used to take up a fifth of the projection's width.
        piece = joined.crop(joined.getbbox())
        piece = piece.resize(
            (round(piece.width * 1.2), round(piece.height * 1.2)),
            Image.Resampling.NEAREST,
        )
        assert piece.width <= SIDE and piece.height <= 139
        joined = Image.new("RGBA", cell.size)
        joined.paste(piece, ((SIDE - piece.width) // 2, 139 - piece.height))
    return joined


def inputs(src, mood):
    key = mood + "-enemies.webp"
    sheet = Image.open(src / "sprites/enemies-v8/biomes" / key).convert("RGBA")
    relief = Image.open(src / "textures/relief" / key).convert("RGBA")
    assert sheet.size == (640, 3520)
    eyes = (
        (ROOT / "src/world/EnemyEyes.ts")
        .read_text()
        .split("  " + mood + ": {")[1]
        .split("  },")[0]
    )
    marks = {k: json.loads(f) for k, f in re.findall(r'"([^"]+)": (\[.*\]),', eyes)}
    return sheet, relief, marks


def build(src, out, mood, preview, models):
    from biome_models import RIGS, render_mesh

    sheet, normal, eyes = inputs(src, mood)
    out.mkdir(exist_ok=True, parents=True)
    review = Image.new("RGB", (8 * 160, 11 * 160), "#383533")
    color = Image.new("RGBA", SIZE)
    normals = Image.new("RGBA", (2048, 2048))
    relief = runpy.run_path(str(ROOT / "scripts/bake-relief.py"))["relief"]
    records = []
    poses = [(1, 0), (2, 1), (3, 0), (4, 1), (6, 4), (7, 2), (2, 7)]
    for i, name in enumerate(ROSTER):
        tile = sheet.crop((0, i * 320, 160, i * 320 + 160))
        review.paste(tile, (0, 160 * i), tile)
        marks = []
        for v, f in (
            poses if preview else [(v, f) for f in range(8) for v in range(1, 8)]
        ):
            if (mood, name) in RIGS:
                cell, pts = render_mesh(models, mood, name, np.array(tile), v, f)
            else:
                cell, pts = render(
                    mood, i, np.array(tile), next(iter(eyes[name]), None), v, f
                )
            if (v, f) in poses:
                review.paste(
                    cell, (160 * (poses.index((v, f)) + 1) + 8, 160 * i + 8), cell
                )
            if preview:
                continue
            # Keep the original front strip intact. Pose-major order, seven other views.
            slot = (8 * i + f) * 7 + v - 1
            x = 640 + slot % COLUMNS * SIDE
            y = slot // COLUMNS * SIDE
            assert x + SIDE <= SIZE[0] and y + SIDE <= SIZE[1]
            assert not pts or v in (1, 2, 6, 7)
            if v in (1, 2, 6, 7):
                marks.append(pts[:4])
            cell = cell.filter(
                ImageFilter.UnsharpMask(radius=1, percent=54, threshold=3)
            )
            cell.putalpha(cell.getchannel("A").point(lambda a: 255 if a > 100 else 0))
            cell = register_parts(cell, mood, i, v, f)
            color.paste(cell, (x, y))
            sample = np.array(cell.resize((SIDE // 2, SIDE // 2), Image.Resampling.BOX))
            shape = relief(
                sample / 255, 10 * SIDE / 160, 2.3 if i in (2, 9, 10) else 4.1
            )
            data = np.rint(shape.clip(0, 1) * 15).astype("B") * 17
            if i == 10:
                data[~nd.binary_erosion(sample[:, :, 3] > 96, iterations=2)] = (
                    128,
                    128,
                    255,
                    205,
                )
            data[sample[:, :, 3] == 0] = 0
            normals.paste(Image.fromarray(data), (x // 2, y // 2))
        records.append(marks)
    review.save(out / (mood + "-check.png"))
    if preview:
        return
    alpha = color.getchannel("A")
    color = color.convert("RGB").quantize(256, dither=Image.Dither.NONE).convert("RGBA")
    color.putalpha(alpha)
    color.paste(sheet)
    normals.paste(normal)
    key = mood + "-enemies.webp"
    files = [out / "sprites/enemies-v8/biomes" / key, out / "textures/relief" / key]
    for path, im in zip(files, (color, normals)):
        path.parent.mkdir(parents=True, exist_ok=True)
        im.save(path, lossless=True, method=4)
    table = out / (mood + "-eyes.json")
    table.write_text(json.dumps(records, separators=(",", ":")) + "\n")
    sizes = [p.stat().st_size for p in files + [table]]
    print(mood, sizes, sum(sizes), flush=True)
    assert sum(sizes) <= 8000000


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("moods", nargs="+")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--models", type=Path, required=True)
    args = parser.parse_args()
    for mood in args.moods:
        build(args.source, args.output, mood, args.preview, args.models)
