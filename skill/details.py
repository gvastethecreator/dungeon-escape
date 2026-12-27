"""Solid teeth, cloth, talons and tufts in bind space. All tips travel with a joint."""

import math

import numpy as np

# Extra part IDs also drive the selective ink pass.
MATERIALS = [
    (0, 0, 0),
    (206, 166, 111),
    (44, 19, 15),
    (124, 43, 32),
    (67, 46, 37),
    (110, 78, 54),
    (177, 136, 87),
    (46, 34, 29),
    (92, 71, 57),
    (98, 76, 54),
    (150, 114, 74),
    (30, 15, 15),
    (84, 53, 37),
    (114, 104, 63),
    (134, 73, 46),
    (179, 140, 84),
]


def accessories(quad, mat, base, head, jaw, reach, delay, claw=None):
    from mathutils import Matrix, Vector

    vertices, indices, parts = [], [], []

    def tube(transform, rings, color, sides=7):
        # Elliptical sections transverse to the local path.
        prev = None
        for i, (x, y, z, rx, rz) in enumerate(rings):
            center = Vector((x, y, z))
            axis = (
                Vector(rings[min(i + 1, len(rings) - 1)][:3])
                - Vector(rings[max(i - 1, 0)][:3])
            ).normalized()
            h = Vector((1, 0, 0)) if abs(axis.x) < 0.88 else Vector((0, 0, 1))
            v = axis.cross(h).normalized()
            h = v.cross(axis).normalized()
            idx = len(vertices)
            for j in range(sides):
                a = 2 * math.pi * j / sides
                vertices.append(
                    tuple(
                        transform
                        @ (center + h * (rx * math.cos(a)) + v * (rz * math.sin(a)))
                    )
                )
                if prev is not None:
                    l = (j + 1) % sides
                    indices.extend(
                        [(prev + j, idx + j, idx + l), (prev + j, idx + l, prev + l)]
                    )
                    parts.extend((color, color))
            prev = idx

    def tooth(transform, x, y, z, r, length, col=1):
        tube(
            transform,
            [
                (x, y, z, r, r),
                (x, y + length * 0.63, z + 0.006, r * 0.58, r * 0.66),
                (x, y + length, z + 0.001, 0.0004, 0.0004),
            ],
            col,
        )

    y, z, r = (0.287, 0.464, 0.081) if quad else (1.167, 0.234, 0.071)
    # A separate pad and dark gum line close the two open surfaces.
    tube(
        jaw,
        [
            (0, y - 0.024, z - 0.116, 0.039, 0.026),
            (0, y - 0.028, z - 0.039, r, 0.037),
            (0, y - 0.025, z + 0.007, r * 0.75, 0.03),
            (0, y - 0.022, z + 0.035, 0.001, 0.002),
        ],
        9,
        12,
    )
    tube(
        jaw,
        [
            (0, y, z - 0.114, 0.035, 0.009),
            (0, y, z - 0.02, r, 0.013),
            (0, y, z + 0.022, r * 0.64, 0.008),
            (0, y, z + 0.026, 0.001, 0.001),
        ],
        3,
        12,
    )
    tube(
        head,
        [
            (0, y + 0.019, z - 0.11, r * 0.86, 0.024),
            (0, y + 0.009, z - 0.019, r, 0.02),
            (0, y + 0.012, z + 0.035, 0.003, 0.01),
        ],
        2,
        12,
    )
    # Recessed throat behind the fangs.
    tube(
        head,
        [
            (0, y + 0.024, z - 0.049, r * 0.82, 0.045),
            (0, y - 0.032, z - 0.054, r * 0.81, 0.049),
            (0, y - 0.048 - 0.067 * reach, z - 0.064, r * 0.68, 0.033),
        ],
        11,
        12,
    )
    for i in range(-2, 3):
        tooth(
            head,
            i * 0.018,
            y + 0.014,
            z + 0.022 - abs(i) * 0.004,
            0.009,
            -0.031 + 0.003 * (i % 2),
        )
        tooth(
            jaw,
            i * 0.017,
            y - 0.009,
            z + 0.016 - abs(i) * 0.005,
            0.008,
            0.022 + 0.004 * (i % 2),
        )
    for s in [-1, 1]:
        tooth(
            head, s * r * 0.83, y + 0.036, z - 0.007, 0.016, -(0.129 if quad else 0.067)
        )
        tooth(jaw, s * r * 0.8, y - 0.02, z + 0.004, 0.012, 0.044)
    if quad:
        for sign, hand in [(1, 25), (-1, 33)]:
            for i, (x, z0) in enumerate(
                []
                if claw and sign < 0
                else [(0.245, 0.427), (0.33, 0.489), (0.401, 0.502), (0.473, 0.457)]
            ):
                finger = mat[f"Bone_{hand + 2 * i:03d}"]
                dx = (i - 1.5) * 0.012
                tube(
                    finger,
                    [
                        (sign * x, 0.078, z0 - 0.038, 0.024, 0.026),
                        (sign * x, 0.069, z0, 0.018, 0.019),
                        (sign * (x + dx), 0.049, z0 + 0.04, 0.009, 0.011),
                        (sign * (x + dx), 0.014, z0 + 0.078, 0.001, 0.001),
                    ],
                    1,
                )
            for i in range(3):
                x = sign * (0.203 + 0.042 * i)
                tooth(
                    mat["Bone_014" if sign > 0 else "Bone_019"],
                    x,
                    0.653 - 0.022 * i,
                    0.083,
                    0.026,
                    0.105 - i * 0.013,
                    10,
                )
        for i in range(-10, 11):
            for row in range(4):
                x = i * 0.019 + 0.008 * math.sin(i * 18 + row)
                y = 0.855 - 3.9 * x * x - 0.018 * row
                z = 0.279 - 0.12 * row - 1.51 * x * x
                tip = y + 0.095 + 0.043 * math.cos(i * 11 + row * 4)
                dx = x * 0.41 + 0.034 * math.sin(i + row)
                tube(
                    base,
                    [
                        (x * 0.58, y - 0.115, z - 0.01, 0.024, 0.017),
                        (x * 0.86, y + 0.01, z, 0.023, 0.024),
                        (
                            x + dx * 0.48,
                            tip - 0.025 + delay * 0.02,
                            z - 0.054,
                            0.008,
                            0.012,
                        ),
                        (
                            x + dx,
                            tip + delay * 0.023,
                            z - 0.117 + 0.036 * delay,
                            0.0005,
                            0.0005,
                        ),
                    ],
                    (4, 7, 5, 7, 9)[(i + row) % 5],
                    5,
                )
    else:
        for s, side in [(1, "Left"), (-1, "Right")]:
            for digit in [] if claw and s < 0 else ["Index", "Ring", "Middle", "Thumb"]:
                bone = "mixamorig:" + side + "Hand" + digit + "3"
                x, y, z = mat["_rest"][bone].translation
                tooth(mat[bone], x, y - 0.016, z, 0.012, -0.048)
            # Frayed shoulder panels, open centre with a crossed leather harness.
            for i in range(6):
                x = s * (0.075 + i * 0.031)
                tip = 0.94 + 0.048 * math.sin(i * 5 + s)
                tube(
                    base,
                    [
                        (x, 1.075, -0.193, 0.021, 0.028),
                        (x, 1.17 - 0.011 * i, -0.073, 0.029, 0.035),
                        (x, 1.108, 0.023, 0.026, 0.022),
                        (x, 1.057, 0.069 - 0.006 * i, 0.021, 0.021),
                        (
                            x + 0.015 * delay,
                            tip,
                            0.087 - 0.009 * i + 0.014 * delay,
                            0.001,
                            0.001,
                        ),
                    ],
                    7 + i % 2,
                )
            for i in range(4):
                x = s * (0.025 + i * 0.046)
                tube(
                    base,
                    [
                        (x, 0.687, 0.023, 0.045, 0.026),
                        (x, 0.571, 0.061, 0.038, 0.019),
                        (
                            x + 0.023 * delay,
                            0.36 + 0.054 * i,
                            0.067 + 0.036 * delay,
                            0.001,
                            0.001,
                        ),
                    ],
                    7 + i % 2,
                )
        for s in [-1, 1]:
            tube(
                base,
                [
                    (s * 0.171, 1.137, -0.027, 0.038, 0.027),
                    (s * 0.143, 1.074, 0.073, 0.035, 0.021),
                    (s * 0.042, 0.944, 0.111, 0.036, 0.019),
                    (-s * 0.088, 0.817, 0.089, 0.033, 0.02),
                    (-s * 0.177, 0.76, 0.016, 0.032, 0.024),
                ],
                4,
            )
        for cx, cy, cz, rad in [(0, 0.677, 0.088, 0.041), (0.105, 1.004, 0.112, 0.031)]:
            tube(
                base,
                [
                    (
                        cx + rad * math.cos(i * 0.523599),
                        cy + rad * math.sin(i * 0.523599),
                        cz,
                        0.008,
                        0.009,
                    )
                    for i in range(13)
                ],
                6,
            )
            tube(
                base,
                [(cx, cy, cz, 0.007, 0.007), (cx + rad, cy + 0.009, cz, 0.007, 0.007)],
                6,
            )
    if claw:
        wrist, spread = claw
        # A separate striking hand avoids the welded webs between the original digits.
        flesh = 14 if quad else 13
        w = 1.02 if quad else 1.0
        if quad:
            wrist = wrist @ Matrix.Scale(0.87, 4)
        tube(
            wrist,
            [
                (0, 0, -0.075, 0.025, 0.028),
                (0, 0, -0.024, 0.082 if quad else 0.055, 0.062),
                (0, -0.004, 0.04, 0.092, 0.064),
                (0, -0.007, 0.119, 0.122 * w, 0.049),
                (0, -0.01, 0.16, 0.113 * w, 0.04),
                (0, -0.024, 0.182, 0.015, 0.016),
            ],
            flesh,
            12,
        )
        # Flex each phalanx about its own pivot, including the opposed inner hook.
        for i in range(4):
            lateral = i - 1.5
            scale = (0.94, 1.01, 0.97, 0.87)[i]
            pad = 0.035 if quad else 0.028
            joint = wrist @ Matrix.Translation(
                (lateral * 0.064 * w, -0.018 * abs(lateral), 0.115)
            )
            yaw = lateral * (0.16 + 0.293 * spread)
            bend = [0.09, 0.02, 0.23, 0.52][i] + 0.55 * (1 - spread)
            root = joint @ Matrix.Rotation(yaw, 4, "Y")
            tube(
                root,
                [
                    (0, -0.01, -0.082, 0.022, 0.014),
                    (0, 0.032, 0, pad, pad * 0.77),
                    (0, 0.03, 0.033, pad * 0.65, pad * 0.4),
                ],
                flesh,
            )
            for m, flex in enumerate((bend, 0.53 + 0.19 * (i % 2), 0.59, 0.58)):
                joint = (root if m == 0 else joint) @ Matrix.Rotation(flex, 4, "X")
                length = (0.091, 0.064, 0.044, 0.089)[m] * scale
                r = pad * (1.09, 0.93, 0.78, 0.64)[m]
                tube(
                    joint,
                    [
                        (0, 0, -r, r * 0.48, r * 0.5),
                        (0, 0, 0.004, r, r),
                        (0, 0, length * 0.52, r * (0.48 if m == 3 else 0.83), r * 0.84),
                        (
                            0,
                            -0.013 if m == 3 else 0,
                            length,
                            0.0006 if m == 3 else r * 0.94,
                            0.0008 if m == 3 else r * 0.86,
                        ),
                    ],
                    15 if m == 3 else flesh,
                    9,
                )
                joint = joint @ Matrix.Translation((0, 0, length))
    return (
        np.array(vertices, dtype="f"),
        np.array(indices, dtype="i"),
        np.array(parts, dtype="i"),
    )
