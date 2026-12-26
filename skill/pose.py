"""Blender batch. Pose the imported bones in glTF metres and bake vertices, UVs and probes."""

import json
import sys
from math import pi, sin, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

settings, src, out = sys.argv[-3:]
cfg = json.loads(Path(settings).read_text())
out = Path(out)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == "ARMATURE")
mesh = next(o for o in scene.objects if o.type == "MESH")
rig.animation_data_clear()
# Convert to X right, Y up, Z forward. Bone roll is immaterial in this space.
basis = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
world = basis @ rig.matrix_world

bones = rig.pose.bones
rest = {b.name: world @ b.bone.matrix_local for b in bones}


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


def pose(action, t):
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
    head = rig_names["head"]
    head_t = base @ about(
        origin(head), turn(-lean * 0.75 - recoil - (0.10 if quad else 0), -twist * 0.7, roll * 0.9)
    )
    if quad:
        head_t = (
            translation(0, 0.025 + 0.125 * reach + 0.067 * raise_arm, 0)
            @ head_t
            @ about(origin(head), Matrix.Diagonal((1.24, 1.12, 1, 1)))
        )
    mat[head] = head_t
    anchors = []
    for side, limbs in enumerate(rig_names["limbs"]):
        sign = 1 if side == 0 else -1
        for pair, chain in enumerate(limbs):
            a, b, c = chain
            A, B, C = [origin(j) for j in [a, b, c]]
            swivel = side * 0.5 + (0.5 if pair else 0)
            stride, lift = phase(walk + swivel + 0.25) if walk is not None else (0.0, 0.0)
            length = cfg["speed"] * cfg["duration"]["move"]
            joint = base @ A
            if not pair and not quad:
                # Contralateral arm leads. Closing the elbow brings the claw up.
                lift_arm = stride * 2.1
                swing = lift_arm + (0.43 * raise_arm + 0.94 * reach if side else -0.36 * reach)
                mat[a] = base @ about(
                    A, turn(-swing, 0.165 * reach if side else 0.1 * reach, -sign * 0.075)
                )
                mat[b] = mat[a] @ about(
                    B, turn(-0.15 - raise_arm * 0.67 + (reach * 0.18 if side else -0.12 * reach))
                )
                mat[c] = mat[b] @ about(C, turn(0.16 + reach * 0.39, -reach * 0.79 if side else 0))
                if side:
                    mat[c] = mat[c] @ about(
                        C,
                        Matrix.Diagonal((1 + reach * 1.05, 1 + reach * 0.56, 1 + reach * 0.87, 1)),
                    )
                continue
            ext = 0
            height = lift * (0.08 if pair else 0.125)
            if not pair and side:
                height += raise_arm * 0.162 + reach * 0.216
                ext = reach * 0.109
            spread = sign * 0.04 if quad and not pair else 0
            target = C + Vector(
                (
                    spread + (0.061 * reach if not pair and side else 0),
                    height,
                    stride * length + ext,
                )
            )
            # Two-link IK, with pole towards the original elbow/knee.
            u = target - joint
            d = max(0.001, u.length)
            u.normalize()
            l1 = (B - A).length
            l2 = (C - B).length
            projection = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
            pole = B - (A + C) * 0.5
            pole = (pole - u * pole.dot(u)).normalized()
            mid = joint + u * projection + pole * sqrt(max(0.0001, l1 * l1 - projection**2))
            for bone, x, y, p, q in [(a, A, B, joint, mid), (b, B, C, mid, target)]:
                r = align(y - x, q - p)
                mat[bone] = Matrix.Translation(p) @ r @ Matrix.Translation(-x)
            mat[c] = Matrix.Translation(target - C)
            if not pair:
                mat[c] = mat[c] @ about(
                    C,
                    turn(-0.41 * reach if side else 0)
                    @ Matrix.Scale(1.055 + (0.28 * reach if side else 0), 4),
                )
            anchors.append([*target, 1.0 if lift == 0 and height == 0 else 0.0])
    # Order parents first and resolve the unkeyed fingers, ears and loose clothes.
    for b in sorted(bones, key=lambda k: len(k.parent_recursive)):
        transform = mat.setdefault(b.name, mat[b.parent.name] if b.parent else base)
        parent = mat[b.parent.name] if b.parent else Matrix.Identity(4)
        b.matrix_basis = rest[b.name].inverted() @ parent.inverted() @ transform @ rest[b.name]
    bpy.context.view_layer.update()
    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    data = ev.data
    v = np.empty(len(data.vertices) * 3, "f")
    data.vertices.foreach_get("co", v)
    space = np.array(basis @ ev.matrix_world)
    v = v.reshape(-1, 3) @ space[:3, :3].T + space[:3, 3]
    # Anatomical lower jaw, attached to the local hinge. These imports lack a jaw bone.
    local = rig_names["mandible"]
    y, z, radius = local
    tr = np.array(head_t)
    rest_v = (v - tr[:3, 3]) @ np.linalg.inv(tr[:3, :3]).T
    w = (
        np.clip((y - rest_v[:, 1]) / 0.022, 0, 1)
        * np.clip((rest_v[:, 2] - z) / 0.06, 0, 1)
        * np.clip((radius - abs(rest_v[:, 0])) / 0.045, 0, 1)
    )
    w *= np.clip((rest_v[:, 1] - y + 0.21) / 0.065, 0, 1)
    v += (
        ((rest_v - [0, y, z]) @ (np.array(turn(gape))[:3, :3].T - np.eye(3)))
        @ tr[:3, :3].T
        * w[:, None]
    )
    if quad:
        v[:, 1] -= w * gape * 0.078
    eyes = np.array([[sign * x, y, z] for sign in [-1, 1] for x, y, z in [rig_names["eyes"]]])
    return v.astype("f"), eyes @ tr[:3, :3].T + tr[:3, 3], tr, anchors


def save():
    data = mesh.data
    data.calc_loop_triangles()
    tri = np.array([p.vertices[:] for p in data.loop_triangles], dtype="i")
    uv = data.uv_layers.active.data
    tex = np.array([[uv[i].uv[:] for i in p.loops] for p in data.loop_triangles], dtype="f")
    tex[:, :, 1] = 1 - tex[:, :, 1]
    poses = {}
    for action, dur in cfg["duration"].items():
        for fps in cfg["rates"]:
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
                v, e, h, a = pose(action, t)
                poses[k] = v
                poses["eyes_" + k] = e
                poses["head_" + k] = h
                poses["feet_" + k] = np.array(a)
    np.savez(out / "poses.npz", tri=tri, uv=tex, **poses)


save()
