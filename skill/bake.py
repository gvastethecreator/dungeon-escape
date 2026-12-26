"""Build the two rates for one creature. No network or game writes."""

import argparse
import base64
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image

here = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path.home() / ".agents/skills/spritesheet-expert/scripts"))
from check_frame_alignment import alpha_center, frame_bbox, make_onion
from compose_sprite_atlas import composite_with_extrusion
from convert_pixel_art import sheet


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_stance(poses, fps, speed):
    feet = np.array([poses[f"feet_move_{fps}_{i}"] for i in range(fps // 2)])
    world = feet[:, :, :3].copy()
    world[:, :, 2] += np.arange(len(world))[:, None] * speed / fps
    planted = feet[:, :, 3] > 0
    drift = np.linalg.norm(np.diff(world, axis=0), axis=2)[planted[1:] & planted[:-1]]
    assert drift.size and drift.max() < 1e-5 and planted.any(axis=1).all()
    return float(drift.max())


def check_soles(poses, fps, cfg):
    """Compare the same sole vertices in consecutive planted samples, including wrap."""
    n = round(cfg["duration"]["move"] * fps)
    rest = poses[f"idle_{fps}_0"]
    anchors = poses[f"feet_idle_{fps}_0"][:, :3]
    nearest = np.linalg.norm(rest[:, None, :] - anchors[None, :, :], axis=2).argmin(axis=1)
    points = np.array([poses[f"move_{fps}_{i % n}"] for i in range(n + 1)], dtype=float)
    points[:, :, 2] += np.arange(n + 1)[:, None] * cfg["speed"] / fps
    contact = np.array([poses[f"feet_move_{fps}_{i % n}"][:, 3] for i in range(n + 1)], dtype=bool)
    worst = []
    for leg in range(len(anchors)):
        region = nearest == leg
        sole = region & (rest[:, 1] <= rest[region, 1].min() + 0.016)
        steps = np.diff(points[:, sole], axis=0)[contact[1:, leg] & contact[:-1, leg]]
        worst.append(float(np.linalg.norm(steps, axis=2).max() * cfg["scale"]))
    if max(worst) >= 1:
        raise ValueError(f"Planted feet move by a pixel or more: {worst}")
    return worst


def package(frames, out):
    # Preserve logical pivots. Only the unoccupied part of a cell may disappear.
    x = y = h = 0
    width = 2048
    records = {}
    for key, (im, rel, eyes, box) in sorted(
        frames.items(), key=lambda kv: -kv[1][3][3] + kv[1][3][1]
    ):
        l, t, r, b = box
        w, rh = r - l, b - t
        if x + w + 4 > width:
            x, y, h = 0, y + h, 0
        records[key] = {"rect": [x + 2, y + 2, w, rh], "origin": [l, t], "eyes": eyes}
        x += w + 4
        h = max(h, rh + 4)
    size = (width, y + h)
    assert max(size) <= 4096
    images = []
    for channel, kind in enumerate(["color", "relief"]):
        atlas = Image.new("RGBA", size)
        for key, record in records.items():
            left, top, w, h = record["rect"]
            src = frames[key][channel].crop(frames[key][3])
            composite_with_extrusion(atlas, src, left, top, 0)
        f = out / (kind + ".webp")
        atlas.save(f, lossless=True, method=2, exact=True)
        saved = Image.open(f).convert("RGBA")
        assert saved.size == size
        for key, record in records.items():
            l, t, w, h = record["rect"]
            expected = frames[key][channel].crop(frames[key][3])
            assert saved.crop((l, t, l + w, t + h)).tobytes() == expected.tobytes(), key
        images.append({"file": f.name, "sha256": digest(f), "bytes": f.stat().st_size})
    return records, size, images


def review(out, cfg, manifest):
    src = base64.b64encode((out / "color.webp").read_bytes()).decode()
    page = (here / "turn.html").read_text(encoding="utf8").replace("ATLAS_DATA", src)
    page = page.replace("FRAME_DATA", json.dumps(manifest)).replace("SPECIES", cfg["name"].title())
    (out / "turn.html").write_text(page, encoding="utf8")


def build(args, work):
    start = time.perf_counter()
    cfg_path = args.species.resolve()
    cfg = json.loads(cfg_path.read_text())
    src = args.model.resolve()
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    reference = args.reference
    y = cfg["row"] * 160
    ref = Image.open(reference).convert("RGBA").crop((0, y, 640, y + 320))
    ref.save(out / "reference.png")
    subprocess.run(
        [
            args.blender,
            "-b",
            "--factory-startup",
            "-t",
            "3",
            "--python-exit-code",
            "1",
            "-P",
            str(here / "pose.py"),
            "--",
            str(cfg_path),
            str(src),
            str(work),
        ],
        check=True,
        timeout=240,
    )
    from ink import albedo, paint, tones

    data = np.load(work / "poses.npz")
    tex = albedo(src)
    pal = tones(ref)
    report = {}
    for fps in cfg["rates"]:
        folder = out / str(fps)
        folder.mkdir(exist_ok=True)
        frames = {}
        states = {}
        eyes_count = [set() for i in range(8)]
        worst = 160
        for act, dur in cfg["duration"].items():
            n = max(1, round(dur * fps))
            states[act] = {
                "count": n,
                "duration": dur,
                "contact": n // 2 if act == "attack" else None,
            }
            for i in range(n):
                key = f"{act}_{fps}_{i}"
                for j in range(8):
                    im, rel, eyes, margin = paint(cfg, data, key, j, tex, pal, ref)
                    box = frame_bbox(im)
                    label = f"{act}-{i}-{j}"
                    if not box or margin < 1:
                        raise ValueError(f"{label} clipped at {margin:.2f}")
                    assert box == frame_bbox(rel)
                    if (j == 0 and len(eyes) != 2) or (j in [3, 4, 5] and eyes):
                        raise ValueError(f"{label} eyes {eyes}")
                    worst = min(worst, margin)
                    eyes_count[j].add(len(eyes))
                    frames[label] = (im, rel, eyes, box)
            front = [frames[f"{act}-{i}-0"][0] for i in range(n)]
            if n > 1:
                make_onion(
                    act,
                    front,
                    [frame_bbox(f) for f in front],
                    [alpha_center(f) for f in front],
                    cfg["base"],
                ).save(folder / (act + "-onion.png"))
            contact = sheet(
                [frames[f"{act}-{i}-{j}"][0] for i in range(n) for j in range(8)], (8, n)
            )
            bg = Image.new("RGB", contact.size, "#24201e")
            bg.paste(contact, mask=contact.getchannel(3))
            bg.save(folder / (act + "-views.png"))
        records, size, images = package(frames, folder)
        summary = {
            "fps": fps,
            "frames": len(records),
            "size": size,
            "images": images,
            "rgbaBytes": size[0] * size[1] * 8,
            "trimmedPixels": sum(v["rect"][2] * v["rect"][3] for v in records.values()),
            "eyeCounts": [sorted(t) for t in eyes_count],
            "minMargin": worst,
            "stanceTargetDrift": check_stance(data, fps, cfg["speed"]),
        }
        manifest = dict(
            **summary, states=states, cell=[224, 160], pivot=[112, cfg["base"]], framesById=records
        )
        (folder / "atlas.json").write_text(json.dumps(manifest, separators=(",", ":")))
        review(folder, cfg, manifest)
        report[fps] = dict(**summary, soleMotionPixels=check_soles(data, fps, cfg))
        print(cfg["name"], fps, summary, flush=True)
    data.close()
    report.update(
        model=digest(src),
        reference=digest(reference),
        settings=digest(cfg_path),
        seconds=time.perf_counter() - start,
    )
    (out / "audit.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    parse = argparse.ArgumentParser()
    parse.add_argument("species", type=Path)
    parse.add_argument("model", type=Path)
    parse.add_argument("out", type=Path)
    parse.add_argument("--scratch", type=Path, required=True)
    parse.add_argument(
        "--reference",
        type=Path,
        default=here.parent / "public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp",
    )
    parse.add_argument(
        "--blender", default="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
    )
    args = parse.parse_args()
    args.scratch.mkdir(parents=True, exist_ok=True)
    os.environ["NUMBA_CACHE_DIR"] = str(args.scratch / "cache")
    with tempfile.TemporaryDirectory(prefix="bake-", dir=args.scratch) as tmp:
        build(args, Path(tmp))
