"""Run in a private Blender process, -b --factory-startup -t 4 --python-exit-code 1 -P ... -- DIR."""

import json
import math
import sys
import time
from pathlib import Path

import bpy as bp
from mathutils import Vector

root = Path(sys.argv[-1])
ops = bp.ops


def fixture():
    ops.wm.read_factory_settings(use_empty=True)
    ops.object.armature_add()
    rig = bp.context.object
    parts = [
        ("Body", (0, 0, 0.58), (0, 0, 1.17), (0.25, 0.18, 0.34)),
        ("Head", (0, 0, 1.17), (0, 0, 1.52), (0.22, 0.20, 0.2)),
        ("LArm", (0.28, 0, 1.1), (0.36, 0, 0.54), (0.09, 0.1, 0.31)),
        ("RArm", (-0.28, 0, 1.1), (-0.36, 0, 0.54), (0.09, 0.1, 0.31)),
        ("LLeg", (0.14, 0, 0.59), (0.14, 0, 0.05), (0.11, 0.14, 0.30)),
        ("RLeg", (-0.14, 0, 0.59), (-0.14, 0, 0.05), (0.11, 0.14, 0.30)),
    ]
    ops.object.mode_set(mode="EDIT")
    bones = rig.data.edit_bones
    bones.remove(bones[0])
    for name, a, b, _ in parts:
        bone = bones.new(name)
        bone.head, bone.tail = a, b
        if name != "Body":
            bone.parent = bones["Body"]
    ops.object.mode_set(mode="OBJECT")
    ops.object.select_all(action="DESELECT")
    meshes = []
    for name, a, b, r in parts:
        ops.mesh.primitive_ico_sphere_add(subdivisions=2, location=(Vector(a) + Vector(b)) / 2)
        obj = bp.context.object
        obj.scale = r
        obj.vertex_groups.new(name=name).add(list(range(len(obj.data.vertices))), 1, "REPLACE")
        meshes.append(obj)
    for m in meshes:
        m.select_set(True)
    ops.object.join()
    obj.parent = rig
    obj.modifiers.new("Armature", "ARMATURE").object = rig
    rig.animation_data_create()
    for clip in ["Walking", "Attack"]:
        action = bp.data.actions.new(clip)
        action.use_fake_user = True
        rig.animation_data.action = action
        for i, v in enumerate([1, 0, -1, 0, 1] if clip == "Walking" else [0, -0.6, 1, 0.3, 0]):
            for name, scale in [("LArm", -1), ("RArm", 1), ("LLeg", 1), ("RLeg", -1)]:
                bone = rig.pose.bones[name]
                rot = v * scale * 0.58 if clip == "Walking" else (v * 1.6 if name == "RArm" else 0)
                bone.rotation_mode = "XYZ"
                bone.rotation_euler = (rot, 0, 0)
                bone.keyframe_insert(data_path="rotation_euler", frame=i * 3)
    ops.export_scene.gltf(
        filepath=str(root / "basic.glb"), export_animation_mode="ACTIONS", export_frame_range=False
    )


def compare(name):
    ops.wm.read_factory_settings(use_empty=True)
    scene = bp.context.scene
    ops.import_scene.gltf(filepath=str(root / (name + ".glb")))
    rig = next(o for o in scene.objects if o.type == "ARMATURE")
    mesh = next(o for o in scene.objects if o.type == "MESH")
    info = {
        "bones": len(rig.data.bones),
        "groups": len(mesh.vertex_groups),
        "weighted": sum(bool(v.groups) for v in mesh.data.vertices),
        "clips": {a.name: list(a.frame_range) for a in bp.data.actions},
    }
    print("RIG", name, info, flush=True)
    rig.animation_data.use_nla = False
    ops.object.camera_add()
    cam = scene.camera = bp.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.05
    scene.world = bp.data.worlds.new("World")
    scene.world.color = (0.24, 0.24, 0.24)
    ops.object.light_add(type="SUN", rotation=(0.9, -0.45, -0.35))
    bp.context.object.data.energy = 3
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 2
    scene.cycles.max_bounces = 0
    scene.cycles.use_denoising = False
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = scene.render.resolution_y = 160
    scene.render.film_transparent = True
    scene.view_layers[0].use_pass_normal = True
    scene.view_layers[0].use_pass_z = True
    scene.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
    scene.render.image_settings.color_depth = "32"
    scene.render.use_persistent_data = True
    timings = []
    for clip in ["Walking", "Attack"]:
        action = next(a for a in bp.data.actions if clip in a.name)
        rig.animation_data.action = action
        rig.animation_data.action_slot = action.slots[0]
        lo, hi = action.frame_range
        for i in range(4):
            scene.frame_set(round(lo + (hi - lo) * i / 4))
            ev = mesh.evaluated_get(bp.context.evaluated_depsgraph_get())
            pts = [ev.matrix_world @ v.co for v in ev.data.vertices]
            target = Vector(
                [(max(v[d] for v in pts) + min(v[d] for v in pts)) / 2 for d in range(3)]
            )
            ops.object.select_all(action="DESELECT")
            frozen = bp.data.objects.new("Pose", bp.data.meshes.new_from_object(ev))
            scene.collection.objects.link(frozen)
            frozen.matrix_world = ev.matrix_world.copy()
            frozen.location += Vector((0, 0, 0.8)) - target
            frozen.select_set(True)
            ops.export_scene.gltf(
                filepath=str(root / f"{name}-{clip}-{i}.glb"),
                use_selection=True,
                export_apply=True,
                export_skins=False,
                export_animations=False,
            )
            bp.data.objects.remove(frozen, do_unlink=True)
            for j in range(9 if not i and clip == "Walking" else 8):
                angle = math.pi * (j % 8) / 4
                cam.location = target + Vector((4 * math.sin(angle), -4 * math.cos(angle), 0.35))
                cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
                scene.render.filepath = str(root / f"{name}-{clip}-{i}-{j}.exr")
                start = time.perf_counter()
                ops.render.render(write_still=True)
                timings.append(time.perf_counter() - start)
    info["seconds"] = sum(timings)
    info["frames"] = len(timings)
    (root / f"{name}-blender.json").write_text(json.dumps(info))


fixture()
for name in ["basic", "goblin"]:
    compare(name)
