"""Rasterize the deformed triangles directly onto a fixed pixel grid. No lighting noise."""

import io
import json
import math
import struct

import numpy as np
from details import MATERIALS
from numba import njit
from PIL import Image
from scipy import ndimage as nd

COLORS = np.array(MATERIALS, dtype="f")


def albedo(path):
    with open(path, "rb") as f:
        f.seek(12)
        doc = json.loads(f.read(struct.unpack("<II", f.read(8))[0]))
        f.read(8)
        i = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        buf = doc["bufferViews"][
            doc["images"][doc["textures"][i]["source"]]["bufferView"]
        ]
        f.seek(buf["byteOffset"], 1)
        return np.asarray(
            Image.open(io.BytesIO(f.read(buf["byteLength"])))
            .convert("RGB")
            .resize((2048, 2048), Image.Resampling.LANCZOS)
        )


@njit(cache=True)
def draw(v, tris, uv, tex, n, parts, colors):
    z = np.full((n, n), -8.0, np.float32)
    rgb = np.zeros((n, n, 3), np.float32)
    ids = np.zeros((n, n), np.int16)
    for k, tri in enumerate(tris):
        a, b, c = v[tri[0]], v[tri[1]], v[tri[2]]
        x1, y1 = b[0] - a[0], b[1] - a[1]
        x2, y2 = c[0] - a[0], c[1] - a[1]
        area = x1 * y2 - x2 * y1
        if abs(area) < 1e-7:
            continue
        for y in range(
            max(0, math.floor(min(a[1], b[1], c[1]))),
            min(n, math.ceil(max(a[1], b[1], c[1]))),
        ):
            for x in range(
                max(0, math.floor(min(a[0], b[0], c[0]))),
                min(n, math.ceil(max(a[0], b[0], c[0]))),
            ):
                px = x + 0.5 - a[0]
                py = y + 0.5 - a[1]
                B = (px * y2 - py * x2) / area
                C = (py * x1 - px * y1) / area
                A = 1 - B - C
                if min(A, B, C) < -0.000001:
                    continue
                d = a[2] * A + b[2] * B + c[2] * C
                if d <= z[y, x]:
                    continue
                z[y, x] = d
                u = (
                    int(
                        (uv[k, 0, 0] * A + uv[k, 1, 0] * B + uv[k, 2, 0] * C)
                        * tex.shape[1]
                    )
                    % tex.shape[1]
                )
                t = (
                    int(
                        (uv[k, 0, 1] * A + uv[k, 1, 1] * B + uv[k, 2, 1] * C)
                        * tex.shape[0]
                    )
                    % tex.shape[0]
                )
                ids[y, x] = parts[k]
                for i in range(3):
                    rgb[y, x, i] = colors[parts[k], i] if parts[k] else tex[t, u, i]
    return z, rgb, ids


def camera(cfg, j):
    p = cfg["pitch"]
    a = j * math.pi / 4
    co, si = math.cos(a), math.sin(a)
    cp, sp = math.cos(p), math.sin(p)
    return np.array([[co, 0, -si], [si * sp, -cp, co * sp], [si * cp, sp, co * cp]])


def geometry(d, key):
    prefix = "strike_" if key.startswith("attack_") else ""
    return [d[prefix + k] for k in ("tri", "uv", "parts")]


def project(cfg, j, v, pose):
    r = v @ camera(cfg, j).T
    r[:, :2] *= cfg["scale"]
    r[:, :2] += [112, cfg["base"]]
    # An off-axis frustum on the frontal strike only. Project bones, accessories
    # and eye markers together. The model and its bone lengths never scale.
    lens = cfg.get("strikeCamera")
    if lens and j == 0 and pose.startswith("attack_"):
        weight = lens["perspective"][int(pose.split("_")[-1])]
        axis = np.array(lens["axis"])
        depth = (r[:, 2] - lens["focusDepth"]) * weight / lens["distance"]
        if depth.max() >= 1:
            raise ValueError("Strike crosses near plane")
        r[:, :2] = axis + (r[:, :2] - axis) / (1 - depth[:, None])
    return r


def classic(cfg, poses, k, j, tex, palette, ref):
    ss = 3
    tri, uv, parts = geometry(poses, k)
    v = project(cfg, j, poses[k], k)
    xy = v[:, :2]
    margin = min(xy.min(), 224 - xy[:, 0].max(), 160 - xy[:, 1].max())
    xy *= ss
    depth, pix, _ = draw(v, tri, uv, tex, 224 * ss, parts, COLORS)
    depth = depth[: 160 * ss].reshape(160, ss, 224, ss)
    valid = depth > -8
    weight = valid.sum((1, 3))
    mask = weight >= 4
    rgb = pix[: 160 * ss].reshape(160, ss, 224, ss, 3).sum((1, 3)) / np.maximum(
        weight[:, :, None], 1
    )
    z = depth.max((1, 3))
    z[~mask] = -8
    # Each pixel receives a stable contour, a lit ridge or a recessed stroke.
    height = z * cfg["scale"]
    gy, gx = np.gradient(height)
    normal = np.stack([-gx, gy, np.ones_like(gx)], 2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    diffuse = normal @ np.array([-0.4, 0.64, 0.64])
    lum = rgb @ np.array([0.28, 0.62, 0.1])
    local = nd.gaussian_filter(lum, 1.15)
    quad = cfg["legs"] == 4
    value = (
        (lum - (70 if quad else 94)) * (1.31 if quad else 0.85)
        + 57
        + 0.6 * (lum - local)
        + 26 * (diffuse - 0.62)
    )
    if not quad:
        value += np.clip((94 - lum) * 0.29, 0, 10)
        value += np.clip((z - 0.24) * 64, 0, 32)
    else:
        value += np.clip((z - 0.23) * 43, -16, 14)
    value += np.clip((diffuse - 0.73) * 55, 0, 15)
    edge = mask & ~nd.binary_erosion(mask)
    seam = nd.maximum_filter(height, 3) - height > 5
    ridge = mask & (height - nd.minimum_filter(height, 3) > 5)
    value += ridge * 19
    value[edge | seam] *= 0.25
    value[edge] = np.minimum(value[edge], 15)
    ia = np.clip(np.searchsorted(palette[:, 3], value), 0, len(palette) - 1)
    color = np.zeros((160, 224, 4), dtype="uint8")
    color[mask, :3] = palette[ia[mask], :3]
    color[mask, 3] = 255
    # Use the accepted face as a projected material in animated head space.
    # Back faces and pixels in front of the muzzle never receive it.
    tr = poses["head_" + k]
    rot = camera(cfg, j)
    facing = rot[2] @ tr[:3, 2]
    if facing > 0.32:
        yy, xx = np.nonzero(mask & ~edge)
        src = (
            np.column_stack(
                [
                    (xx + 0.5 - 112) / cfg["scale"],
                    (yy + 0.5 - cfg["base"]) / cfg["scale"],
                    z[yy, xx],
                ]
            )
            @ rot
        )
        xyz = (src - tr[:3, 3]) @ np.linalg.inv(tr[:3, :3]).T
        x, y, d = xyz.T
        _, ey, ez = cfg["rig"]["eyes"]
        f0, f1, sx, sy, rx, ry = cfg["face"]
        opened = (
            k.startswith("attack_")
            and int(k.split("_")[2])
            == round(cfg["duration"]["attack"] * int(k.split("_")[1])) // 2
        )
        cx, cy = f1 if opened else f0
        row = 160 if opened else 0
        u = np.floor(cx + x * sx * cfg["scale"]).astype(int)
        v = np.floor(
            cy
            + ((ey - y) * math.cos(cfg["pitch"]) + (d - ez) * math.sin(cfg["pitch"]))
            * sy
            * cfg["scale"]
        ).astype(int)
        face = np.asarray(ref)[v.clip(0, 159) + row, u.clip(0, 159) + row]
        gate = np.sqrt(
            (x / rx) ** 2 + ((y - ey) / (ry * (1.9 if quad and opened else 1))) ** 2
        )
        w = (
            np.clip((1.19 - gate) * 3.3, 0, 1)
            * np.clip((d - ez + 0.15) * 12, 0, 1)
            * np.clip((facing - 0.32) * 2.6, 0, 1)
            * (face[:, 3] > 160)
            * (d < ez + 0.19)
        )[:, None]
        color[yy, xx, :3] = w * face[:, :3] + (1 - w) * color[yy, xx, :3]
    eyes = []
    for x, y, d in project(cfg, j, poses["eyes_" + k], k):
        if j in [3, 4, 5] or not (0 < x < 224 and 0 < y < 160):
            continue
        if z[int(y), int(x)] - d > 0.053 or not mask[int(y), int(x)]:
            continue
        eyes.append([round(float(x), 2), round(float(y), 2)])
    relief = np.zeros_like(color)
    relief[mask, :3] = (normal[mask] * 127 + 128).clip(0, 255)
    relief[mask, 3] = np.clip(128 + z[mask] * 128, 1, 255)
    return Image.fromarray(color), Image.fromarray(relief), eyes, float(margin)


def tones(ref):
    a = np.asarray(ref)
    colors = a[a[:, :, 3] > 170, :3]
    l = colors @ np.array([0.28, 0.62, 0.1])
    shades = []
    for low, high in zip(
        [0, 14, 23, 31, 40, 51, 63, 78, 96, 118, 147, 177, 205],
        [14, 23, 31, 40, 51, 63, 78, 96, 118, 147, 177, 205, 255],
    ):
        c = colors[(l >= low) & (l < high)]
        if len(c) > 0:
            shades.append([*np.median(c, axis=0), (low + high) * 0.5])
    return np.array(shades)
