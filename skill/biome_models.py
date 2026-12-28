"""Render the approved private meshes into the biome's seven non-frontal views."""

from functools import lru_cache

import numpy as np
from finish import match, palette, shrink
from ink import COLORS, albedo, camera, draw
from PIL import Image
from roster_pose import bend, load, ramp
from scipy import ndimage as nd


def ratling(v, phase):
    x, y, z = v.T
    q = v.copy()
    t = phase * np.pi / 3
    wind, bite = float(phase == 6), float(phase == 7)
    walk = 1 - wind - bite
    # The rear pair towers above the shoulder. Keep its knee high and the
    # inside pair of elbows close to the floor as the body lunges past them.
    outside = ramp(abs(x + 0.05), 0.37, 0.56)
    tail = np.maximum(
        ramp(z, -0.48, -0.68), ramp(x, 0.64, 0.79) * ramp(y, -0.32, -0.55)
    )
    tail = np.maximum(tail, ramp(z, -0.19, -0.49) * ramp(y, -0.22, -0.54))
    rear = outside * ramp(y, 0.59, 0.19) * (1 - tail)
    fore = (
        ramp(y, 0.03, -0.24)
        * ramp(z, 0.04, 0.29)
        * ramp(abs(x + 0.05), 0.12, 0.26)
        * (1 - outside)
    )
    spine = (1 - tail) * (1 - fore) * (1 - rear)
    sign = np.where(x < -0.05, -1.0, 1.0)
    step = sign * np.cos(t) * walk
    bend(q, rear, (0.44, -0.22), step * 0.155)
    bend(q, fore, (0.03, 0.31), -step * 0.18 + wind * 0.14 - bite * 0.20)
    q[:, 1] += (
        walk
        * (
            rear * np.maximum(0, sign * np.sin(t)) ** 2
            + fore * np.maximum(0, -sign * np.sin(t)) ** 2
        )
        * 0.11
    )
    bend(
        q,
        spine,
        (0.06, -0.24),
        0.06 * walk * np.sin(t * 2) - 0.27 * wind + 0.075 * bite,
    )
    q[:, 1] += fore * (0.105 * bite + 0.07 * wind)
    q[:, 2] += spine * (0.12 * bite - 0.085 * wind)
    q[:, 1] += spine * (0.04 * wind - 0.015 * bite)
    bend(q, tail, (0, -0.51), 0.12 * walk * np.sin(t - 2 * z) + 0.1 * wind, (0, 2))
    return q


def quadruped(v, phase, *, shark=False):
    x, y, z = v.T
    q = v.copy()
    t = phase * np.pi / 3
    wind, bite = float(phase == 6), float(phase == 7)
    walk = 1 - wind - bite
    side = np.sign(x)
    tail = ramp(z, -0.35, -0.63)
    legs = ramp(abs(x), 0.09, 0.22) * ramp(y, 0.04, -0.26) * (1 - tail)
    front = ramp(z, -0.12, 0.21)
    step = side * walk * np.cos(t)
    lift = side * walk * np.sin(t)
    bend(q, legs * front, (-0.025, 0.26), 0.27 * step - 0.17 * wind + 0.18 * bite)
    bend(q, legs * (1 - front), (-0.02, -0.32), -0.23 * step)
    q[:, 1] += (
        legs
        * (front * np.maximum(0, lift) ** 2 + (1 - front) * np.maximum(0, -lift) ** 2)
        * 0.085
    )
    trunk = (1 - legs) * (1 - tail)
    bend(
        q, trunk, (0.01, -0.3), 0.032 * walk * np.sin(2 * t) - 0.2 * wind + 0.025 * bite
    )
    q[:, 2] += trunk * (0.12 * bite - 0.075 * wind)
    if shark:
        jaw = ramp(z, 0.51, 0.76) * ramp(y, -0.19, -0.29)
        bend(q, jaw, (-0.2, 0.54), 0.23 * wind - 0.44 * bite)
    bend(q, tail, (0, -0.32), 0.25 * np.sin(t - 2 * z) * walk - 0.18 * bite, (0, 2))
    # Keep the long tail inside the turn radius without shrinking the head.
    q[:, 2] -= 0.28 * np.minimum(0, q[:, 2] + 0.08)
    return q


def shark(v, phase):
    return quadruped(v, phase, shark=True)


def biped(v, phase, *, mantis=False):
    x, y, z = v.T
    q = v.copy()
    t = phase * np.pi / 3
    wind, bite = float(phase == 6), float(phase == 7)
    walk = 1 - wind - bite
    side = np.sign(x)
    stride = walk * side * np.cos(t)
    if mantis:
        arm = ramp(abs(x), 0.19, 0.39) * ramp(y, -0.34, 0.05) * ramp(z, -0.22, 0.15)
        step = np.where(z < -0.12, -1, 1) * stride
        foot = np.where(z < -0.12, -1, 1) * side
        shoulder = (0.27, 0.25)
        hip = (-0.12, -0.16)
    else:
        arm = ramp(abs(x), 0.21, 0.39) * ramp(y, -0.5, -0.14)
        step = stride
        foot = side
        shoulder = (0.55, 0)
        hip = (0.01, 0)
    legs = (1 - arm) * ramp(y, 0.07, -0.36)
    bend(q, legs, hip, 0.21 * step)
    q[:, 1] += legs * walk * 0.092 * np.maximum(0, foot * np.sin(t)) ** 2
    bend(q, arm, shoulder, -0.26 * stride + 0.51 * wind - 0.78 * bite)
    bend(q, 1 - legs, hip, 0.032 * walk * np.sin(t * 2) - 0.14 * wind + 0.22 * bite)
    return q


def mantis(v, phase):
    return biped(v, phase, mantis=True)


def scorpion(v, phase):
    x, y, z = v.T
    q = v.copy()
    t = phase * np.pi / 3
    wind, bite = float(phase == 6), float(phase == 7)
    walk = 1 - wind - bite
    tail = ramp(y, -0.22, 0.09) * ramp(z, 0.34, 0.11)
    claw = ramp(z, 0.22, 0.49) * ramp(abs(x), 0.13, 0.27)
    foot = ramp(abs(x), 0.45, 0.71) * ramp(y, -0.16, -0.42) * (1 - claw)
    step = np.sign(x) * np.sin(t + z * 9)
    q[:, 1] += walk * foot * 0.084 * np.maximum(0, step) ** 2
    q[:, 2] += walk * foot * 0.10 * np.sign(x) * np.cos(t + z * 9)
    bend(q, claw, (-0.35, 0.24), 0.09 * walk * np.sin(t) + 0.28 * wind - 0.12 * bite)
    bend(q, claw, (0, 0.23), np.sign(x) * (0.37 * bite - 0.18 * wind), (0, 2))
    bend(q, tail, (-0.12, -0.64), 0.07 * walk * np.sin(t) - 0.22 * wind + 0.57 * bite)
    return q


def crawler(v, phase, *, crab=False):
    x, y, z = v.T
    q = v.copy()
    walk = float(phase < 6)
    wind, bite = float(phase == 6), float(phase == 7)
    t = phase * np.pi / 3
    legs = ramp(abs(x), 0.28, 0.63) * ramp(y, -0.04, -0.31)
    gait = t + z * 10
    q[:, 2] += legs * 0.105 * walk * np.cos(gait) * np.sign(x)
    q[:, 1] += legs * 0.11 * walk * np.maximum(0, np.sin(gait) * np.sign(x)) ** 2
    if crab:
        claw = ramp(abs(x), 0.21, 0.42) * ramp(z, 0.02, 0.27) * ramp(y, -0.41, -0.11)
        bend(
            q,
            claw,
            (-0.18, 0.27),
            0.12 * walk * np.cos(t) * np.sign(x) - 0.41 * wind + 0.77 * bite,
        )
        bend(q, claw, (0, 0.25), np.sign(x) * (0.35 * bite - 0.19 * wind), (0, 2))
    else:
        bend(
            q,
            1 - legs,
            (-0.14, -0.29),
            -0.21 * wind + 0.08 * bite + 0.04 * walk * np.cos(t * 2),
        )
        q[:, 2] += (1 - legs) * (0.19 * bite - 0.09 * wind)
    return q


def crab(v, phase):
    return crawler(v, phase, crab=True)


def drift(v, phase, *, bell=False, wing=0):
    x, y, _ = v.T
    q = v.copy()
    t = phase * np.pi / 3
    walk = float(phase < 6)
    wind, bite = float(phase == 6), float(phase == 7)
    if wing:
        span = ramp(abs(x), wing * 0.78, wing * 1.24) * ramp(y, -0.53, -0.19)
        bend(
            q,
            span,
            (np.sign(x) * wing, 0),
            np.sign(x) * (0.55 * walk * np.cos(t) + 0.72 * wind - 0.69 * bite),
            (0, 2),
        )
        bend(
            q,
            span,
            (np.sign(x) * wing, 0),
            np.sign(x) * (0.22 * walk * np.sin(t) + 0.31 * wind - 0.34 * bite),
            (0, 1),
        )
    trail = ramp(y, 0.31 if bell else -0.15, -0.71)
    sway = t + 2.7 * y + x * 3
    q[:, 0] += trail * (walk * 0.051 * np.sin(sway) - 0.19 * bite * x + 0.16 * wind * x)
    bend(
        q,
        trail,
        (0.31 if bell else -0.15, 0),
        0.14 * walk * np.cos(sway) - 0.26 * wind - 0.63 * bite,
    )
    if bell:
        q[:, 0] *= 1 + 0.078 * walk * np.sin(t) + 0.11 * wind - 0.065 * bite
    bend(q, 1 - trail, (0, 0), -0.12 * wind + 0.21 * bite)
    q[:, 2] += 0.17 * bite - 0.09 * wind
    return q


def jellyfish(v, phase):
    return drift(v, phase, bell=True)


def squid(v, phase):
    return drift(v, phase, wing=0.27)


def moth(v, phase):
    return drift(v, phase, wing=0.22)


def fairy(v, phase):
    return drift(v, phase, wing=0.172)


def jaws(v, phase):
    t = phase * np.pi / 3
    wind, bite = float(phase == 6), float(phase == 7)
    q = v.copy()
    # Open the ring radially about the hollow, leaving each jaw intact.
    x, y, z = v.T
    distance = np.hypot(x, y - 0.09)
    opening = ramp(distance, 0.09, 0.3) * (
        0.029 * (phase < 6) * np.cos(t) + 0.062 * wind - 0.05 * bite
    )
    q[:, 0] += x * opening / np.maximum(0.09, distance)
    q[:, 1] += (y - 0.09) * opening / np.maximum(0.09, distance)
    q[:, 2] += ramp(z, -0.17, 0.18) * (0.18 * bite - 0.092 * wind)
    bend(
        q,
        1,
        (0, 0.08),
        0.08 * float(phase < 6) * np.sin(t) - 0.11 * wind + 0.12 * bite,
        (0, 1),
    )
    return q


# Sockets are in the normalized bind pose. They follow the same joints as the face.
RIGS = {
    ("frost", "ghost"): (jaws, 0.04, []),
    ("fungal", "ghost"): (fairy, 0.035, [(-0.053, 0.55, 0.29), (0.053, 0.55, 0.29)]),
    ("molten", "white-eyed-shadow"): (
        drift,
        0.03,
        [(-0.032, 0.45, 0.17), (0.032, 0.45, 0.17)],
    ),
    ("ash", "goblin"): (biped, 0.065, [(-0.082, 0.67, 0.293), (0.082, 0.67, 0.293)]),
    ("backrooms", "imp"): (
        moth,
        0.069,
        [(-0.055, -0.042, 0.34), (0.055, -0.042, 0.34)],
    ),
    ("backrooms", "ratling"): (
        crawler,
        0.124,
        [(-0.135, 0.106, 0.762), (0.135, 0.106, 0.762)],
    ),
    ("sunken", "ratling"): (crab, 0.12, [(-0.115, 0.016, 0.65), (0.115, 0.016, 0.65)]),
    ("sunken", "ghost"): (jellyfish, 0.03, [(-0.08, 0.675, 0.34), (0.08, 0.675, 0.34)]),
    ("sunken", "imp"): (squid, 0.045, [(-0.16, -0.07, 0.295), (0.16, -0.07, 0.295)]),
    ("frost", "goblin"): (mantis, 0.08, [(-0.11, 0.62, 0.42), (0.11, 0.62, 0.42)]),
    ("ash", "spider"): (
        scorpion,
        0.12,
        [(-0.062, -0.349, 0.536), (0.062, -0.349, 0.536)],
    ),
    ("verdant", "white-eyed-shadow"): (
        biped,
        0.05,
        [(-0.013, 0.706, 0.13), (0.052, 0.706, 0.13)],
    ),
    ("sunken", "goblin"): (
        shark,
        0.095,
        [(-0.167, 0.016, 0.637), (0.167, 0.016, 0.637)],
    ),
    ("verdant", "ratling"): (
        quadruped,
        0.12,
        [(-0.119, -0.16, 0.71), (0.119, -0.16, 0.71)],
    ),
    ("grim", "ratling"): (
        ratling,
        0.08,
        [(-0.138, -0.079, 0.79), (0.041, -0.079, 0.79)],
    ),
}


def surface(path, *, trim_base):
    # Cluster neighbouring vertices in object space, retaining the individual
    # corners' UVs across seams. No remeshing job or runtime geometry is needed.
    v, tri, uv = load(path)
    if trim_base:
        # The Fungal export has two disconnected scraps below the wing tips.
        keep = (v[tri, 1] > 0.1).all(axis=1)
        used, inverse = np.unique(tri[keep], return_inverse=True)
        v, tri, uv = v[used], inverse.reshape(-1, 3), uv[keep]
    v = ((v - (v.min(0) + v.max(0)) * 0.5) * (1.9 / np.ptp(v, axis=0).max())).astype(
        "f"
    )
    bins = np.rint((v + 1) * 147).astype("i")
    code = (bins[:, 0] * 300 + bins[:, 1]) * 300 + bins[:, 2]
    _, index = np.unique(code, return_inverse=True)
    points = np.stack([np.bincount(index, component) for component in v.T], axis=1)
    points /= np.bincount(index)[:, None]
    faces = index[tri].astype("i")
    a, b, c = faces.T
    keep = (a != b) & (b != c) & (c != a)
    return points.astype("f"), faces[keep], uv[keep], albedo(path)


@lru_cache(maxsize=1)
def prepare(root, mood, name, bounds):
    rig, pitch, eyes = RIGS[mood, name]
    verts, faces, uv, tex = surface(
        root / mood / name / "model.glb", trim_base=(mood, name) == ("fungal", "ghost")
    )
    if eyes:
        verts = np.vstack([verts, np.array(eyes, dtype="f")])
    poses = [rig(verts, p) for p in range(8)]
    cameras = [camera({"pitch": pitch}, j).astype("f") for j in range(8)]
    extent = np.max([np.ptp(v, axis=0) for v in poses], axis=0)
    base = min(bounds[3] * 0.9, 141)
    # Lock the scale over the whole stride and the seven viewing angles.
    scale = min(
        (bounds[3] - bounds[1]) * 0.9 / np.ptp(verts[:, 1]), (base - 2) / extent[1]
    )
    for v in poses:
        for cam in cameras[1:]:
            projected = v @ cam[:2].T
            width, height = np.ptp(projected, axis=0)
            scale = min(scale, 139 / width, (base - 1.5) / height)
    return (
        poses,
        cameras,
        faces,
        uv,
        tex,
        np.zeros(len(faces), "i"),
        scale,
        base,
        len(eyes),
    )


def render_mesh(root, mood, name, source, view, phase):
    ref = Image.fromarray(source)
    poses, cameras, faces, uv, tex, parts, scale, base, count = prepare(
        root, mood, name, ref.getbbox()
    )
    v = poses[phase] @ cameras[view].T
    s = 3
    v[:, :2] *= scale
    v[:, 0] += 72 - 0.5 * (v[:, 0].min() + v[:, 0].max())
    v[:, 1] += base - v[:, 1].max()
    v[:, :2] *= s
    z, rgb, _ = draw(v, faces, uv, tex, 144 * s, parts, COLORS)
    on = z > -8
    height = z * scale * s
    dy, dx = np.gradient(height)
    length = np.sqrt(1 + dx * dx + dy * dy)
    light = (0.45 * dx + 0.65 * dy + 0.66) / length
    rim = np.maximum(0, (-0.7 * dx + 0.55 * dy - 0.33) / length)
    ao = ((nd.maximum_filter(height, 9) - height - 3) / 25).clip(0, 1)
    value = rgb.mean(2)
    grain = value - nd.gaussian_filter(value, s)
    shade = rgb * (0.71 + 0.5 * light + 0.32 * rim - 0.34 * ao)[:, :, None]
    shade += (grain * 0.36 + rim * 23 + np.maximum(0, light - 0.76) * 56 - 9)[
        :, :, None
    ]
    shade[nd.maximum_filter(height, 3) - height > 14] *= 0.5
    shade = nd.gaussian_filter(shade, (0.94, 0.94, 0))
    rich = shrink(shade, on.astype("f") * (1 + 0.7 * (shade.mean(2) > 155)), s)
    mask = on.reshape(144, s, 144, s).sum((1, 3)) >= 3
    rich[mask & ~nd.binary_erosion(mask)] *= 0.64
    rich += 0.35 * (rich - nd.gaussian_filter(rich, (0.95, 0.95, 0)))
    if mood != "grim":
        # Match the contrast of painted outlines even on brightly baked textures.
        values = rich[mask].mean(1)
        paint = source[source[:, :, 3] > 160, :3].mean(1)
        dark, light = np.percentile(values, [10, 95])
        black, white = np.percentile(paint, [10, 95])
        levels = (values - dark) * (white - black) / max(1, light - dark) + black
        rich[mask] *= (levels / np.maximum(1, values)).clip(0.18, 2.15)[:, None]
    marks = []
    if count and view in (1, 2, 6, 7):
        for x, y, d in v[-count:]:
            if z[int(y), int(x)] - d > 0.105:
                continue
            u, w = int(x / s), int(y / s)
            if not mask[w, u]:
                continue
            marks.extend([round((u + 0.5) / 0.9, 2), round((w + 0.5) / 0.9, 2)])
            rich[w - 1 : w + 2, u - 1 : u + 2] *= 0.34
            rich[w, u] = [255, 240, 185]
    return match(rich, mask, palette(ref)), marks
