"""Bind-space pose baking for the nine Meshy meshes in the rest of Ancient."""

import json
import struct
import sys
from math import pi
from pathlib import Path

import numpy as np

names = [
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


def load(path):
    raw = path.read_bytes()
    start = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:start])
    mesh = doc["meshes"][0]["primitives"][0]

    def read(i):
        acc = doc["accessors"][i]
        view = doc["bufferViews"][acc["bufferView"]]
        count = {"SCALAR": 1, "VEC3": 3, "VEC2": 2}[acc["type"]]
        dt = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[acc["componentType"]]
        return np.frombuffer(
            raw,
            dt,
            acc["count"] * count,
            start + 8 + view.get("byteOffset", 0) + acc.get("byteOffset", 0),
        )

    v = read(mesh["attributes"]["POSITION"]).reshape(-1, 3).astype(float)
    t = read(mesh["indices"]).astype("i").reshape(-1, 3)
    uv = read(mesh["attributes"]["TEXCOORD_0"]).reshape(-1, 2)[t]
    return v, t, uv


# Scale, camera pitch, eye socket (half spacing, height, depth), mouth centre and radii.
landmarks = {
    "ghost": (68, 0.035, (0.033, 0.77, 0.163), (0.686, 0.175, 0.046, 0.068)),
    "spider": (64, 0.34, (0.045, 0.012, 0.68), (-0.152, 0.68, 0.082, 0.089)),
    "bone-slime": (70, 0.116, (0.153, 0.012, 0.556), (-0.258, 0.682, 0.148, 0.144)),
    "ratling": (71, 0.10, (0.104, 0.55, 0.68), (0.297, 0.749, 0.109, 0.138)),
    "husk": (70, 0.054, (0.032, 0.78, 0.18), (0.68, 0.17, 0.04, 0.06)),
    "imp": (69, 0.108, (0.054, 0.035, 0.321), (-0.089, 0.323, 0.062, 0.068)),
    "zombie-orc": (69, 0.055, (0.066, 0.776, 0.37), (0.642, 0.405, 0.089, 0.066)),
    "white-eyed-shadow": (72, 0.04, (0.029, 0.795, 0.07), (0.73, 0.065, 0, 0)),
    "carrion-stalker": (72, 0.255, (0.077, -0.06, 0.81), (-0.306, 0.746, 0.081, 0.132)),
}


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bend(q, w, pivot, angle, axes=(1, 2)):
    # Rotate about an anatomical pivot, blending only the joint transition.
    i, j = axes
    a, b = q[:, i] - pivot[0], q[:, j] - pivot[1]
    c, s = np.cos(angle) - 1, np.sin(angle)
    q[:, i] += w * (c * a - s * b)
    q[:, j] += w * (c * b + s * a)


def spider_legs(v, tri):
    # Flood from the eight tarsal tips via real mesh edges. Weld UV seams first.
    _, labels = np.unique(np.round(v, 4), axis=0, return_inverse=True)
    labels = labels.ravel()
    edges = [set() for _ in range(len(v))]
    for f in labels[tri]:
        for i in f:
            edges[i].update(f)
    keep = set(labels[v[:, 1] < 0])
    leg = np.full(len(v), -1)
    while keep:
        node = keep.pop()
        stack = [node]
        group = {node}
        while stack:
            new = keep.intersection(edges[stack.pop()])
            keep.difference_update(new)
            group.update(new)
            stack.extend(new)
        mask = np.isin(labels, list(group))
        x, _y, z = v[mask].mean(0)
        if mask.sum() > 60 and abs(x) > 0.4:
            leg[mask] = np.searchsorted([-0.2, 0.085, 0.32], z)
    for side in [-1, 1]:
        assert set(leg[side * v[:, 0] > 0]) == set(range(-1, 4))
    return leg


def hand_weights(n, v, tri):
    # The wrist overlaps the thigh in a front view. Use disconnected islands
    # below the elbow, blending into the shoulder mask only above that plane.
    level = {
        "ratling": 0.045,
        "husk": 0.31,
        "imp": -0.19,
        "zombie-orc": 0.16,
        "white-eyed-shadow": 0.27,
        "carrion-stalker": 0.05,
    }
    if n not in level:
        return None
    h = level[n]
    V, idx = np.unique(v.round(4), axis=0, return_inverse=True)
    idx = idx.ravel()
    edges = [set() for _ in V]
    for face in idx[tri]:
        for j in face:
            edges[j].update(face)
    keep = set(np.flatnonzero(V[:, 1] < h))
    groups = []
    while keep:
        root = keep.pop()
        group = {root}
        stack = [root]
        while stack:
            adj = keep.intersection(edges[stack.pop()])
            group.update(adj)
            stack.extend(adj)
            keep.difference_update(adj)
        groups.append(list(group))
    groups.sort(key=len, reverse=True)
    big = groups[:3]
    hands = np.zeros(len(V))
    for g in sorted(big, key=lambda g: abs(V[g, 0].mean()))[1:]:
        hands[g] = 1
    known = np.concatenate(big)
    for g in groups[3:]:
        p = V[g].mean(0)
        hands[g] = hands[known[((V[known] - p) ** 2).sum(1).argmin()]]
    return hands[idx], ramp(v[:, 1], h - 0.065, h + 0.043)


def pose(n, v, leg, k):
    x, y, z = v.T
    ax = np.abs(x)
    sign = np.sign(x)
    q = v.copy()
    X, Y, Z = q.T
    t = 2 * pi * k / 6
    walk = float(k < 6)
    rest = np.sin((k - 16) * pi / 12) if k >= 16 else 0
    hit = [0.47, 1, 0.31][k - 12] if 12 <= k <= 14 else 0
    dead = k == 15

    def at(*values):
        return values[k - 6] if 6 <= k < 12 else 0

    drive = at(0.03, -0.14, 0.08, 1, 0.51, 0.12)
    wind = at(0.12, 0.92, 1, 0.16, 0, 0.03)
    gape = at(0.08, 0.22, 0.6, 1, 0.74, 0.15) + 0.24 * hit

    def limb_mask(mask):
        fingers, blend = leg
        return fingers * (1 - blend) + mask * blend

    if n == "spider":
        foot = ramp(y, -0.07, -0.55)
        limb = leg >= 0
        # Alternating tetrapods with the hind pair following the fore pair.
        angle = t + pi * ((leg % 2) + (x > 0)) + 0.21 * leg
        shift = np.sin(angle) * walk
        lift = np.maximum(0, np.cos(angle)) ** 2 * walk
        front = limb * (leg == 3)
        knee = ramp(ax, 0.31, 0.61)
        X += (
            sign
            * limb
            * knee
            * (
                (1.5 - leg) * 0.091
                + 0.018 * rest
                + 0.054 * lift
                + at(0, 0.02, 0.035, 0.055, -0.08, 0.01)
            )
        )
        X += (
            sign
            * knee
            * limb
            * at(0, 0.065, 0.058, 0.27, -0.09, 0)
            * np.where(leg < 2, 1, 0.2)
        )
        Y += knee * limb * (1 - foot) * at(0.03, 0.05, 0.23, 0.31, 0, 0.035)
        Z += limb * foot * (shift * 0.26 + 0.1 * (leg - 1.5))
        Y += limb * foot * 0.185 * lift
        bend(q, front * knee, (0.01, 0.22), at(0.16, -1.48, -1.13, 0.055, 0.55, 0.12))
        body = 1 - limb * foot
        Y += body * (
            0.036 * walk * np.sin(2 * t)
            + rest * 0.036
            + at(0, -0.138, 0.216, 0.11, -0.096, 0)
            + 0.083 * hit
        )
        Z += body * (0.38 * drive - 0.086 * wind - 0.19 * hit)
        face = ramp(z, 0.21, 0.48) * ramp(ax, 0.4, 0.22)
        bend(q, face, (0, 0.34), -0.28 * gape)
        X *= 1 + face * (0.18 + 0.38 * gape)
        Y += face * (0.15 * gape - 0.05 * wind)
        fangs = face * ramp(y, -0.038, -0.19)
        X += sign * fangs * (0.046 + 0.088 * gape)
        Y -= fangs * 0.194 * gape
        Z += fangs * 0.17 * gape
        if dead:
            X *= 1 - 0.46 * limb * foot
            Y[:] = Y * 0.29 + 0.72 * limb * foot
    elif n == "bone-slime":
        mass = ramp(y, -0.6, 0.34)
        skull = ramp(z, 0.29, 0.54) * ramp(ax, 0.51, 0.31)
        wave = walk * np.sin(t + 2.6 * z)
        pulse = (
            0.113 * wave
            + 0.061 * rest
            + at(0.03, -0.21, 0.18, 0.13, -0.156, -0.052)
            - 0.15 * hit
        )
        X *= 1 - pulse * (0.83 - 0.6 * skull)
        Y += mass * (pulse * 1.32 + 0.052 * walk * np.cos(t + 5 * x))
        Z += (
            walk * (0.21 * mass * np.cos(t) + 0.16 * np.sin(t + z * 2.1) * (1 - mass))
            + 0.39 * drive * mass
        )
        X += 0.078 * walk * mass * np.sin(t - 0.48) + 0.16 * mass * hit
        # Push the embedded cranium through the membrane. Hold the rim on the floor.
        head = skull * drive
        X *= 1 + 0.19 * head
        Z += head * 0.255
        Y += skull * (0.057 * gape - 0.04 * wind)
        bend(q, skull, (0.05, 0.4), 0.16 * gape)
        if dead:
            Y[:] = (Y + 0.61) * (0.08 + 0.29 * skull + 0.065 * np.sin(x * 13)) - 0.59
            X *= 1.07
            Z *= 0.96
    elif n == "ghost":
        train = ramp(y, 0.51, -0.93)
        hand = ramp(ax, 0.202, 0.371)
        digits = hand * ramp(y, 0.075, -0.023)
        # Keep the palm facing forward while the elbow drives it out of the sleeve.
        bend(q, digits, (-0.012, 0.106), at(0.1, 0.31, 0.45, 1.25, 0.31, 0.11))
        X += sign * digits * (ax - 0.475) * drive * 0.83
        Y += digits * (y + 0.011) * drive * 0.66
        X += train * (0.087 * np.sin(4 * y + t) * walk + 0.05 * rest) + 0.083 * hit
        Z -= train * (0.294 * walk + 0.109 * rest + 0.087 * np.sin(3 * y + t) * walk)
        Y += (
            0.096 * np.sin(t) * walk
            + 0.068 * rest
            + at(0.02, -0.122, 0.086, -0.021, -0.132, -0.04)
            + 0.06 * hit
        ) * (1 - 0.58 * train)
        Z += 0.174 * drive * (1 - train)
        bend(
            q,
            hand,
            (0.49, 0),
            at(-0.18, -0.67, -0.92, -1.03, -0.67, -0.25)
            - 0.17 * rest
            - 0.143 * walk * np.cos(t + sign),
        )
        bend(
            q,
            hand,
            (sign * 0.197, 0.01),
            sign * at(-0.08, 0.47, -0.20, 0.02, 0.43, 0.09),
            (0, 2),
        )
        X += hand * sign * (0.013 * rest + 0.072 * wind + 0.068 * drive)
        Z += 0.185 * hand * drive
        Y -= train * (0.109 * drive + 0.035 * rest)
        # The scan joins the four tips. Fold the web into the palm for the striking hand.
        if 8 <= k <= 10:
            fold = (
                ramp(y, 0.052, -0.108) * ramp(ax, 0.365, 0.454) * ramp(z, 0.034, 0.097)
            )
            X += fold * (sign * 0.51 - X) * 0.88
            Y += fold * (0.34 - Y) * 0.87
            Z += fold * (0.67 - Z) * 0.79
        if dead:
            Y[:] = (Y + 0.95) * 0.24 + 0.105 * np.cos(5 * x)
            X *= 1.35
            Z += train * 0.29
    elif n == "ratling":
        tail = ramp(z, -0.37, -0.55) * ramp(y, 0.06, -0.27)
        arm = limb_mask(ramp(ax, 0.34, 0.59) * ramp(y, 0.59, 0.28))
        legs = (1 - tail) * (1 - arm) * ramp(y, -0.04, -0.37)
        feet = ramp(y, -0.48, -0.83) * legs
        head = ramp(z, 0.26, 0.48) * ramp(y, 0.19, 0.39)
        dart = walk * np.sin(t + sign * pi / 2)
        bend(q, legs, (-0.08, -0.03), 0.49 * dart)
        Y += feet * 0.165 * np.maximum(0, walk * np.sin(t) * sign) ** 2
        Z += feet * 0.046 * dart
        bend(
            q,
            arm,
            (0.47, 0.06),
            0.41 * dart + at(-0.1, 0.23, 0.28, -0.51, -0.19, -0.05),
        )
        X += sign * (0.065 * wind * legs + arm * at(0, 0.15, 0.18, -0.13, -0.196, 0))
        bend(
            q,
            (1 - feet) * (1 - tail),
            (-0.27, 0),
            0.12 * walk + 0.056 * rest + 0.27 * drive - 0.075 * wind,
        )
        Y += (1 - feet - tail) * (
            -0.094 * walk * (1 + 0.4 * np.cos(2 * t))
            - 0.046 * rest
            + at(0, -0.28, -0.057, -0.179, -0.23, -0.032)
        )
        X += tail * (0.35 * walk * np.cos(t - 3 * z) + 0.126 * rest + 0.25 * wind)
        Z -= tail * (0.09 * walk + 0.2 * drive)
        X *= 1 + head * 0.53 * gape
        Y += head * (0.102 * drive + 0.079 * gape)
        Z += head * (0.075 * drive + 0.033 * rest)
        if dead:
            Y[:] = 0.16 * Y - 0.71 + 0.032 * np.sin(13 * z)
            X += 0.33 * y
            Z += 0.36 * y
    elif n == "husk":
        arms = limb_mask(ramp(ax, 0.158, 0.29) * ramp(y, 0.71, 0.51))
        fore = arms * ramp(y, 0.236, -0.004)
        lower = ramp(y, 0.05, -0.28) * (1 - arms)
        ankle = ramp(y, -0.58, -0.83)
        # One leg trails. The opposite elbow folds in before both wrists snap forward.
        step = walk * (0.11 + np.sin(t) * np.where(x < 0, 0.19, -0.35))
        bend(q, lower, (-0.016, 0.017), step)
        Y += ankle * walk * np.maximum(0, sign * np.cos(t)) * (0.063 - 0.038 * sign)
        X += sign * lower * ankle * at(0.015, 0.174, 0.206, 0.201, 0.18, 0.037)
        bend(
            q,
            fore,
            (0.128, 0.03),
            at(-0.45, -1.51, -1.28, -0.58, -0.45, -0.14) - 0.219 * rest,
        )
        bend(
            q,
            arms,
            (0.55, 0.003),
            at(-0.13, -0.3, -0.68, -1.22, -0.52, -0.095) - step * 0.65,
        )
        X += arms * sign * at(-0.04, -0.155, 0.087, -0.115, -0.121, -0.03)
        high = ramp(y, -0.47, 0.35)
        bend(
            q,
            high,
            (-0.07, 0),
            0.154 * walk + 0.104 * rest - 0.186 * wind + 0.31 * drive,
        )
        X += high * (0.061 * walk * np.cos(t) + 0.08 * wind - 0.062 * drive)
        Y += (1 - ankle) * (
            -0.064 * walk * (0.84 + np.cos(t))
            - 0.038 * rest
            + at(0, -0.13, -0.03, -0.199, -0.258, -0.028)
        )
        if dead:
            bend(q, np.ones(len(x)), (0, 0), 1.48)
            Y[:] *= 0.59
            X += 0.24 * y
    elif n == "imp":
        wing = ramp(y, 0.035, 0.261) * ramp(ax, 0.10, 0.24)
        fingers = ramp(ax, 0.222, 0.391) * ramp(y, -0.047, -0.281)
        arm = limb_mask(ramp(ax, 0.102, 0.263) * ramp(y, 0.052, -0.054))
        flick = walk * np.sin(t + 0.21) + rest * 0.54
        flap = at(0, -0.63, -0.12, 0.16, 0.21, -0.19)
        bend(q, wing, (0.162 * sign, -0.14), sign * (0.91 * flick + flap), (0, 2))
        bend(
            q,
            wing,
            (0.15 * sign, 0.034),
            sign * (0.24 * walk * np.cos(t) + 0.15 * rest + 0.42 * wind - 0.19 * drive),
            (0, 1),
        )
        bend(
            q,
            fingers,
            (-0.22, 0.11),
            -0.29 * rest + at(0, -1.11, -0.38, -0.33, -0.17, 0),
        )
        bend(
            q,
            arm,
            (-0.038, 0.132),
            0.28 * walk * np.sin(t * 2 + sign)
            + at(-0.22, -1.76, -1.34, -0.75, -0.39, -0.08),
        )
        X += sign * arm * at(0, 0.057, 0.23, -0.841, -0.274, -0.054)
        Z += arm * (0.027 * rest + 0.186 * drive) + 0.109 * drive
        tail = ramp(y, -0.61, -0.91)
        X += tail * (0.171 * flick + 0.194 * drive)
        Y += tail * (0.174 * flick + 0.26 * drive + 0.18 * wind)
        bend(q, (1 - wing), (-0.178, 0.04), 0.185 * walk + 0.37 * drive + 0.076 * rest)
        Y += wing * 0.184 * drive
        if dead:
            X *= 1 - 0.38 * wing
            Y[:] = Y * 0.22 - 0.38 * wing - 0.26
            Z += 0.56 * wing
    elif n == "zombie-orc":
        arm = limb_mask(ramp(ax, 0.309, 0.511) * ramp(y, 0.77, 0.48))
        leg = (1 - arm) * ramp(y, 0.068, -0.236)
        plant = leg * ramp(y, -0.45, -0.8)
        heave = walk * np.sin(t - 0.18) * sign
        bend(q, leg, (-0.09, 0), 0.235 * heave)
        Y += plant * 0.099 * np.maximum(0, -sign * np.cos(t)) ** 2 * walk
        X += sign * plant * at(0.022, 0.164, 0.207, 0.232, 0.184, 0.061)
        load = ramp(y, -0.92, 0.3)
        X += load * (0.106 * walk * np.cos(t - 0.39) - 0.111 * wind + 0.056 * drive)
        bend(
            q,
            load,
            (0, 0.04),
            (0.125 * walk * np.cos(t) - 0.22 * wind + 0.092 * drive),
            (0, 2),
        )
        X -= sign * arm * 0.114 * drive
        bend(
            q,
            arm,
            (0.494, 0.063),
            heave * 0.54 + at(0, -0.44, -0.302, -0.39, -1.06, -0.35),
        )
        bend(
            q,
            arm,
            (0.327 * sign, 0.542),
            sign * at(0.05, 0.39, 0.94, 1.66, 0.14, 0.014),
            (0, 1),
        )
        bend(
            q,
            arm,
            (sign * 0.31, 0.018),
            sign * at(0.02, 0.07, 0.29, 0.679, -0.05, 0.04),
            (0, 2),
        )
        fist = arm * drive * ramp(y, 0.35, -0.12)
        X -= 0.264 * sign * fist
        Y -= 0.065 * fist
        Z += 0.14 * fist
        bend(
            q,
            load,
            (-0.22, 0.054),
            0.044 * rest + 0.091 * walk + at(0.05, 0.22, -0.074, 0.35, 0.274, 0.07),
        )
        Y += (1 - plant) * (
            -0.054 * walk * np.cos(t * 2)
            - 0.043 * rest
            + at(-0.041, -0.31, -0.063, -0.285, -0.389, -0.095)
        )
        head = ramp(y, 0.49, 0.67) * ramp(ax, 0.295, 0.148)
        X *= 1 + head * 0.31 * drive
        Z += head * 0.146 * drive
        if dead:
            bend(q, load, (0, 0), 1.52)
            Y[:] *= 0.36
            X += 0.24 * y
    elif n == "white-eyed-shadow":
        arm = limb_mask(ramp(ax, 0.138, 0.24) * ramp(y, 0.719, 0.598))
        cloak = (1 - arm) * ramp(y, 0.156, -0.95)
        reach = arm * ramp(y, 0.535, -0.399)
        sway = walk * np.sin(t + 4 * y)
        X += cloak * (0.079 * sway + 0.035 * rest) + sign * cloak * (
            0.18 * wind + 0.113 * drive
        )
        Y += cloak * (
            walk * (0.16 + 0.08 * np.sin(t - 1.19)) + 0.112 * rest + 0.105 * drive
        )
        Z -= cloak * (0.18 * rest + 0.35 * walk)
        bend(
            q,
            arm,
            (0.585, 0.014),
            -0.18 * rest
            + 0.206 * sway
            + at(-0.09, -0.67, -1.074, -1.37, -0.74, -0.243),
        )
        X += sign * reach * at(-0.048, -0.22, 0.21, 0.078, 0.19, 0)
        Z += reach * (0.165 * walk + 0.042 * rest - 0.22 * drive)
        Y += reach * at(0.047, 0.274, 0.13, -0.114, 0.08, 0.044)
        X += 0.024 * sway
        bend(
            q, ramp(y, -0.6, 0.73), (0.1, 0), 0.08 * rest + 0.176 * walk + 0.314 * drive
        )
        Y += ramp(y, -0.84, 0.53) * at(-0.013, -0.23, -0.048, -0.04, -0.142, -0.03)
        if dead:
            X *= 1.65
            Y[:] = y * 0.087 + 0.071 * np.cos(23 * x)
            Z -= y * 0.57
    elif n == "carrion-stalker":
        hand = limb_mask(ramp(ax, 0.24, 0.49) * ramp(y, 0.39, 0.16))
        foot = (1 - hand) * ramp(y, -0.043, -0.423) * ramp(z, 0.04, -0.24)
        # Alternating foreknuckles, hind toes land a quarter cycle later.
        knuckles = hand * ramp(y, -0.158, -0.546)
        pull = walk * sign * np.cos(t)
        bend(
            q,
            hand,
            (0.18, -0.028),
            0.302 * pull + at(0, 0.224, -0.33, -0.42, -0.158, 0.02),
        )
        Z += foot * 0.176 * walk * sign * np.sin(t)
        Y += foot * 0.113 * np.maximum(0, -pull) + knuckles * 0.167 * np.maximum(
            0, walk * sign * np.sin(t)
        )
        X += sign * knuckles * at(0.016, 0.124, 0.147, -0.20, -0.13, 0.024)
        Z += knuckles * 0.09 * drive
        spine = 1 - knuckles - foot
        Y += spine * (
            0.056 * walk * np.cos(t * 2)
            + 0.046 * rest
            + at(0.026, -0.204, 0.128, 0.091, -0.173, -0.032)
        )
        Z += spine * (0.226 * drive - 0.121 * wind)
        X += spine * 0.064 * walk * np.sin(t)
        skull = ramp(z, 0.37, 0.698) * ramp(ax, 0.308, 0.181)
        X *= 1 + skull * 0.71 * gape
        Y += skull * 0.097 * drive
        Z += skull * 0.151 * drive
        bend(q, skull, (0, 0.39), -0.15 * gape)
        if dead:
            Y[:] *= 0.32
            X *= 1.088
            Z += 0.28 * hand
    else:
        raise ValueError(n)
    # Open the actual lower face, keeping the upper skull and eyes rigid.
    _, _, (_, _eye, _), (mouth, depth, rw, rh) = landmarks[n]
    if rw:
        jaw = (
            ramp(ax, 1.65 * rw, 0.83 * rw)
            * ramp(y, mouth + rh * 0.45, mouth - rh * 0.55)
            * ramp(z, depth - 0.18, depth - 0.052)
        )
        Y -= jaw * gape * rh * 0.54
        Z -= jaw * gape * rh * 0.33
    if hit:
        high = ramp(y, -0.64, 0.61)
        bend(q, high, (0, 0), -0.33 * hit)
        bend(q, high, (0, 0), 0.24 * hit, (0, 1))
        Z -= high * 0.18 * hit
    return q, gape


grips = {
    # Wrist plane, roll at takeoff/contact/follow-through, scale, pitch.
    "zombie-orc": (-0.19, [-1.99, -0.78, -2.8], 1.05, -1.18),
    "husk": (-0.15, [-1.45, -0.62, -2.26], 0.82, -1.26),
    "white-eyed-shadow": (-0.34, [-1.67, -0.92, -2.28], 0.81, -1.29),
    "carrion-stalker": (-0.46, [-2.57, -3.9, -2.84], 1.08, -1.63),
}


def palms(n, k, q, v, arm):
    # Wrist positions are posed in the same coordinates as the sleeves. The talons
    # are solid geometry so a profile sees the curled joints and self-occlusion.
    from details import mesh_tools, strike
    from mathutils import Matrix

    vertices, indices, parts, tube = mesh_tools()

    def hand(pos, side, roll, size, spread, pitch=-1.57):
        basis = (
            Matrix.Translation(pos)
            @ Matrix.Rotation(roll * side, 4, "Z")
            @ Matrix.Rotation(pitch, 4, "X")
        )
        strike(
            tube, False, basis @ Matrix.Diagonal((size * side, size, size, 1)), spread
        )

    i = k - 8
    if n == "ghost":
        for side in [-1, 1]:
            hand(
                (
                    side * [0.48, 0.514, 0.49][i],
                    [0.263, 0.332, 0.19][i],
                    [0.405, 0.708, 0.418][i],
                ),
                side,
                [-1.44, -0.73, -2.2][i],
                [0.67, 1.075, 0.81][i],
                [0.68, 1, 0.64][i],
            )
    else:
        level, roll, scale, pitch = grips[n]
        x, y, _z = v.T
        for side in [-1, 1]:
            sel = (side * x > 0) & (arm > 0.5)
            mount = q[sel & (abs(y - level) < 0.049)].mean(0)
            fade = (ramp(y, level + 0.02, level - 0.1) * sel)[:, None]
            q += (mount - q) * fade * 0.88
            hand(
                mount,
                side,
                roll[i],
                scale * [0.55, 1, 0.53][i],
                [0.56, 1, 0.46][i],
                pitch,
            )
    return np.array(vertices), np.array(indices), np.array(parts)


def bake(src, out, n):
    v, tri, uv = load(src / n / "model.glb")
    _scale, _pitch, (dx, y, z), _mouth = landmarks[n]
    eyes = [[s * dx, y, z] for s in (-1, 1)]
    if n == "spider":
        eyes += [[s * 0.075, -0.041, 0.692] for s in (-1, 1)]
    v = np.vstack([v, eyes])
    leg = spider_legs(v, tri) if n == "spider" else hand_weights(n, v, tri)
    positions, opening = zip(*(pose(n, v, leg, k) for k in range(23)))
    positions = np.array(positions)
    parts = np.zeros(len(tri), "i")
    if n == "bone-slime":
        # Split the collapsed skin along the fracture instead of stretching triangles
        # between the cranium and the puddle. Keep identical UVs while alive.
        chips = tri.ravel()
        positions = np.concatenate(
            (positions[:, chips], positions[:, -len(eyes) :]), axis=1
        )
        tri = np.arange(len(chips), dtype="i").reshape(-1, 3)
        x, y, z = v[chips].reshape(-1, 3, 3).mean(1).T
        shard = np.where(abs(x) + 0.065 * np.sin(z * 13) > 0.42, np.sign(x), 0)
        positions[15, : len(chips), 0] += np.repeat(shard * 0.105, 3)
        positions[15, : len(chips), 2] += np.repeat(shard * 0.11, 3)
    if n == "ghost" or n in grips:
        wrists, faces, part = zip(
            *(palms(n, k, positions[k], v, leg[0] if leg else None) for k in [8, 9, 10])
        )
        extra = np.zeros((23, len(wrists[0]), 3))
        extra[8:11] = wrists
        positions = np.concatenate(
            (positions[:, : -len(eyes)], extra, positions[:, -len(eyes) :]), axis=1
        )
        tri = np.vstack((tri, faces[0] + len(v) - len(eyes))).astype("i")
        uv = np.concatenate((uv, np.zeros((len(faces[0]), 3, 2), uv.dtype)))
        parts = np.concatenate((parts, part[0])).astype("i")
    dest = out / n
    dest.mkdir(exist_ok=True, parents=True)
    np.savez(
        dest / "poses.npz",
        tri=tri,
        uv=uv,
        parts=parts,
        bind=v,
        verts=np.float32(positions),
        gape=opening,
        eyes=len(eyes),
    )


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    args = sys.argv[sys.argv.index("--") + 1 :]
    for n in args[2:]:
        bake(Path(args[0]), Path(args[1]), n)
