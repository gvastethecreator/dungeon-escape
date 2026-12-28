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


# Sockets are in the normalized bind pose. They follow the same joints as the face.
RIGS = {
    ("grim", "ratling"): (
        ratling,
        0.08,
        [(-0.138, -0.079, 0.79), (0.041, -0.079, 0.79)],
    ),
}


def surface(path):
    # Cluster neighbouring vertices in object space, retaining the individual
    # corners' UVs across seams. No remeshing job or runtime geometry is needed.
    v, tri, uv = load(path)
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
    verts, faces, uv, tex = surface(root / mood / name / "model.glb")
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
