"""Blender batch. Pose the imported bones in glTF metres and bake vertices, UVs and probes."""

import json
import sys
from math import pi, sin, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

settings, src, out = sys.argv[-3:]
sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
from details import accessories

cfg = json.loads(Path(settings).read_text())
out = Path(out)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == "ARMATURE")
mesh = next(o for o in scene.objects if o.type == "MESH")
rig.animation_data_clear()
for mod in mesh.modifiers:
    if mod.type == "ARMATURE":
        mod.use_deform_preserve_volume = True
# Convert to X right, Y up, Z forward. Bone roll is immaterial in this space.
basis = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
world = basis @ rig.matrix_world

bones = rig.pose.bones
rest = {b.name: world @ b.bone.matrix_local for b in bones}


bind = np.array([list(basis @ mesh.matrix_world @ v.co) for v in mesh.data.vertices])
quad = cfg["legs"] == 4
bx, by, bz = bind.T
# Constrain the snout and jaw to the skull, never to a moving hand or chest.
face = (
    (np.abs(bx) < (0.169 if quad else 0.159))
    & (bz > (0.328 if quad else 0.114))
    & (by > (0.15 if quad else 1.04))
)
lower = face & (by < cfg["rig"]["mandible"][0])
hand_mask = (
    ((bx < -0.18) & (by < 0.21) & (bz > 0.163))
    if quad
    else ((bx < -0.37) & (by < 0.566) & (by > 0.175))
)


def translation(x, y, z):
    return Matrix.Translation(Vector((x, y, z)))


def about(p, rot):
    return Matrix.Translation(p) @ rot @ Matrix.Translation(-p)


def turn(x, y=0, z=0):
    return Euler((x, y, z), "XYZ").to_matrix().to_4x4()


def align(a, b):
    return a.rotation_difference(b).to_matrix().to_4x4()


def phase(t):
    # Stance half travels at the creature speed. Swing lifts the returning foot.
    t %= 1
    if t < 0.5:
        return (0.25 - t, 0.0)
    s = (t - 0.5) * 2
    return (-0.25 + 0.5 * s * s * (3 - 2 * s), sin(pi * s) ** 2)


def pose(action, t, sample):
    events = cfg["curves"][action]
    roll, bob, lean, drive, raise_arm, reach, gape, recoil, twist = [
        float(np.interp(t, events[0], y)) for y in events[1:]
    ]
    walk = t if action == "move" else None
    quad = cfg["legs"] == 4
    rig_names = cfg["rig"]
    mat = {}

    def origin(b):
        return rest[b].translation

    spine = rig_names["spine"]
    base = translation(roll, bob, drive) @ about(origin(spine), turn(lean, twist))
    mat[spine] = base
    delay = (
        sin(2 * pi * (t - 0.13))
        if walk is not None
        else float(np.interp(max(0, t - 0.12), events[0], events[6])) - reach
    )
    upper = rig_names["chest"]
    chest = base @ about(origin(upper), turn(0.048 * delay, twist * 0.44, roll * 0.95))
    mat[upper] = chest
    head = rig_names["head"]
    head_t = chest @ about(
        origin(head),
        turn(-lean * 0.75 - recoil - (0.10 if quad else 0), -twist * 0.7, roll * 0.9),
    )
    if quad and action == "attack":
        head_t = (
            translation(0.03 * reach, 0.023 + 0.096 * reach + 0.033 * raise_arm, 0)
            @ head_t
        )
    elif quad:
        head_t = translation(0, 0.023 + 0.081 * reach + 0.039 * raise_arm, 0) @ head_t
    if action == "attack":
        head_t = head_t @ about(
            origin(head),
            turn(
                -0.12 * reach if quad else -0.04 * reach, -0.68 * twist, -0.09 * reach
            ),
        )
    mat[head] = head_t
    claw = None
    anchors = []
    for side, limbs in enumerate(rig_names["limbs"]):
        sign = 1 if side == 0 else -1
        for pair, chain in enumerate(limbs):
            a, b, c = chain
            A, B, C = [origin(j) for j in [a, b, c]]
            swivel = side * 0.5 + (0.5 if pair else 0)
            stride, lift = (
                phase(walk + swivel + 0.25) if walk is not None else (0.0, 0.0)
            )
            length = cfg["speed"] * cfg["duration"]["move"]
            joint = (base if pair else chest) @ A
            striking = action == "attack" and not pair and side == 1
            if not pair and not quad and not striking:
                # Contralateral arm leads. Closing the elbow brings the claw up.
                back = reach if not side else 0
                wind = raise_arm if side else 0
                swing = (
                    stride * 2.8
                    + 0.41 * wind
                    - (1.09 if action == "attack" else 0.53) * back
                )
                mat[a] = chest @ about(
                    A,
                    turn(
                        -swing,
                        0,
                        sign
                        * (
                            0.14 * wind
                            + 0.045
                            + (0.62 if action == "attack" else 0.21) * back
                        ),
                    ),
                )
                mat[b] = mat[a] @ about(
                    B,
                    turn(
                        -0.16
                        - 0.83 * wind
                        - (1.46 if action == "attack" else 0.48) * back,
                    ),
                )
                mat[c] = mat[b] @ about(C, turn(0.19, 0, sign * 0.14 * wind))
                for i, digit in enumerate(
                    ["Index", "Middle", "Ring", "Pinky", "Thumb"]
                ):
                    parent = mat[c]
                    for n in range(1, 4):
                        finger = c + digit + str(n)
                        angle = 0.09 * wind * (1 if i < 4 else -0.48)
                        parent = parent @ about(
                            origin(finger),
                            turn(angle),
                        )
                        mat[finger] = parent
                continue
            ext = 0
            height = lift * (0.08 if pair else 0.125)
            if not pair and side:
                height += raise_arm * 0.185 + reach * 0.216
                ext = reach * 0.135
            spread = sign * 0.04 if quad and not pair else 0
            target = C + Vector(
                (
                    spread + (-0.018 * reach if not pair and side else 0),
                    height,
                    stride * length + ext,
                )
            )
            if pair and not quad and side and action == "attack":
                target.z += 0.197 * reach
                target.y += 0.061 * raise_arm * (1 - reach)
            if striking:
                x, y, z, rx, ry, rz, spread = cfg["claw"][sample]
                target = Vector((x, y, z))
                claw = (Matrix.Translation(target) @ turn(rx, ry, rz), spread)
            # Two-link IK, with pole towards the original elbow/knee.
            u = target - joint
            d = max(0.001, u.length)
            u.normalize()
            l1 = (B - A).length
            l2 = (C - B).length
            # Shift the shoulder/hip socket at the reach limit, without lengthening a link.
            if d > l1 + l2 - 0.001:
                joint += u * (d - l1 - l2 + 0.001)
                d = l1 + l2 - 0.001
            projection = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
            pole = B - (A + C) * 0.5
            if striking:
                pole = Vector((-1, -0.41, -0.23))
            pole = (pole - u * pole.dot(u)).normalized()
            mid = (
                joint
                + u * projection
                + pole * sqrt(max(0.0001, l1 * l1 - projection**2))
            )
            for bone, x, y, p, q in [(a, A, B, joint, mid), (b, B, C, mid, target)]:
                r = align(y - x, q - p)
                mat[bone] = Matrix.Translation(p) @ r @ Matrix.Translation(-x)
            if striking:
                mat[c] = mat[b]
                continue
            mat[c] = Matrix.Translation(target - C)
            if not pair:
                mat[c] = mat[c] @ about(C, turn(-0.33 * reach if side else 0))
                start = 33 if side else 25
                for i in range(4):
                    finger = f"Bone_{start + 2 * i:03d}"
                    mat[finger] = mat[c] @ about(
                        origin(finger), turn(-height * 0.3, (i - 1.5) * height * 0.32)
                    )
            anchors.append([*target, 1.0 if lift == 0 and height == 0 else 0.0])
    if not quad:
        for i, ear in enumerate(["Bone_034", "Bone_039"]):
            mat[ear] = head_t @ about(
                origin(ear),
                turn(0.085 * delay, 0, (-1 if i == 0 else 1) * 0.136 * delay),
            )
        for cloth in ["Bone_018", "Bone_021"]:
            mat[cloth] = base @ about(
                origin(cloth), turn(0.15 * delay, 0, 0.08 * delay)
            )
    # Order parents first and resolve the unkeyed fingers, ears and loose clothes.
    for b in sorted(bones, key=lambda k: len(k.parent_recursive)):
        transform = mat.setdefault(b.name, mat[b.parent.name] if b.parent else base)
        parent = mat[b.parent.name] if b.parent else Matrix.Identity(4)
        b.matrix_basis = (
            rest[b.name].inverted() @ parent.inverted() @ transform @ rest[b.name]
        )
    bpy.context.view_layer.update()
    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    data = ev.data
    v = np.empty(len(data.vertices) * 3, "f")
    data.vertices.foreach_get("co", v)
    space = np.array(basis @ ev.matrix_world)
    v = v.reshape(-1, 3) @ space[:3, :3].T + space[:3, 3]
    tr = np.array(head_t)
    v[face] = bind[face] @ tr[:3, :3].T + tr[:3, 3]
    y, z, r = rig_names["mandible"]
    jaw = head_t @ about(Vector((0, y, z)), turn(gape))
    mat["_rest"] = rest
    ext, indices, parts = accessories(quad, mat, base, head_t, jaw, reach, delay, claw)
    if claw:
        v[hand_mask] = np.array(claw[0].translation)
    v = np.vstack([v, ext])
    eyes = np.array(
        [[sign * x, y, z] for sign in [-1, 1] for x, y, z in [rig_names["eyes"]]]
    )
    return v.astype("f"), eyes @ tr[:3, :3].T + tr[:3, 3], tr, anchors, indices, parts


def save():
    data = mesh.data
    data.calc_loop_triangles()
    tri = np.array([p.vertices[:] for p in data.loop_triangles], dtype="i")
    uv = data.uv_layers.active.data
    tex = np.array(
        [[uv[i].uv[:] for i in p.loops] for p in data.loop_triangles], dtype="f"
    )
    tex[:, :, 1] = 1 - tex[:, :, 1]
    keep = ~(lower[tri].sum(1) >= 2)
    tri, tex = tri[keep], tex[keep]
    # Cut the original closed hand at the wrist only for the striking poses.
    visible = hand_mask[tri].sum(1) < 2
    poses = {}
    for action, dur in cfg["duration"].items():
        for fps in [cfg["rates"][action]]:
            count = max(1, round(dur * fps))
            for i in range(count):
                t = i / count
                if action == "attack":
                    # The pulse crosses 0.5 at 200 ms. Pin contact on that boundary.
                    contact = count // 2
                    t = (
                        0.5 * i / contact
                        if i < contact
                        else 0.5 + 0.5 * (i - contact) / (count - contact)
                    )
                k = f"{action}_{fps}_{i}"
                v, e, h, a, indices, parts = pose(action, t, i)
                prefix = "strike_" if action == "attack" else ""
                if prefix + "tri" not in poses:
                    faces, coords = (
                        (tri[visible], tex[visible]) if prefix else (tri, tex)
                    )
                    poses[prefix + "tri"] = np.vstack([faces, indices + len(bind)])
                    poses[prefix + "uv"] = np.concatenate(
                        [coords, np.zeros((len(parts), 3, 2), "f")]
                    )
                    poses[prefix + "parts"] = np.r_[
                        np.zeros(len(faces), dtype="i"), parts
                    ]
                poses[k] = v
                poses["eyes_" + k] = e
                poses["head_" + k] = h
                poses["feet_" + k] = np.array(a)
    np.savez(
        out / "poses.npz",
        bind=bind,
        **poses,
    )


save()
