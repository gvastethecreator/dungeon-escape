"""Compare the exact atlas frames at common 48 Hz. No tweening, audio or movement simulation."""

import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

root = Path(sys.argv[1])
name = root.name
old = Image.open(root / "reference.png").convert("RGBA")
data = {}
images = {}
for fps in (12, 16):
    data[fps] = json.loads((root / str(fps) / "atlas.json").read_text())
    atlas = Image.open(root / str(fps) / "color.webp").convert("RGBA")
    for k, r in data[fps]["framesById"].items():
        x, y, w, h = r["rect"]
        im = Image.new("RGBA", (224, 160))
        im.paste(atlas.crop((x, y, x + w, y + h)), tuple(r["origin"]))
        images[fps, k] = im


def sprite(rate, action, t, j):
    if rate == 8:
        y = 160 if action == "attack" else 0
        x = 160 * min(3, int(t * (10 if y else 8))) if action in ["attack", "move"] else 0
        im = Image.new("RGBA", (224, 160))
        im.paste(old.crop((x, y, x + 160, y + 160)), (32, 0))
        return im
    s = data[rate]["states"][action]
    n = s["count"]
    f = t / s["duration"] if s["duration"] else 0
    if action == "attack":
        cut = s["contact"]
        i = int(2 * f * cut) if f < 0.5 else cut + int((2 * f - 1) * (n - cut))
    else:
        i = int(f * n)
    return images[rate, f"{action}-{min(i, n - 1)}-{j}"]


def paste(board, im, x, y, scale=1):
    if scale != 1:
        im = im.resize((round(224 * scale), round(160 * scale)), 0)
    board.paste(im, (x - im.width // 2, y - im.height // 2), im)


def label(board, x, y, title, size=20):
    font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", size)
    ImageDraw.Draw(board).text((x, y), title, font=font, anchor="mm", fill="#e7e4df")


def sample(frame, turn):
    if turn:
        im = Image.new("RGB", (896, 432), "#151414")
        j = frame // 36
        for i, act in enumerate(["move", "attack"]):
            label(
                im,
                224 + 448 * i,
                40,
                ("Marcha" if not i else "Ataque") + "   ·   " + str(45 * j) + "°",
            )
            t = (frame % 36) / 48
            pose = sprite(16, act, min(t, 0.399) if i else t % 0.5, j)
            paste(im, pose, 224 + 448 * i, 229, 2)
    else:
        im = Image.new("RGB", (1344, 448), "#151414")
        j = [0, 1, 2, 6, 0, 0][frame // 48]
        strike = frame % 96 >= 72
        act = "attack" if strike else "move"
        t = (frame % 24) / 48
        for i, rate in enumerate([8, 12, 16]):
            x = 224 + i * 448
            label(im, x, 42, ["Ancient actual", "12 fps", "16 fps"][i], 24)
            paste(im, sprite(rate, act, min(0.399, t) if strike else t, j), x, 223, 2)
        label(
            im,
            672,
            406,
            name.title()
            + "   /   "
            + ("Ataque" if strike else "Marcha")
            + "   ·   "
            + str(45 * j)
            + "°",
            18,
        )
    return im


def export(turn):
    video = root / ("turn.webm" if turn else "rates.webm")
    w, h = sample(0, turn).size
    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{w}x{h}",
        "-r",
        "48",
        "-i",
        "-",
        "-an",
        "-vcodec",
        "libvpx-vp9",
        "-threads",
        "3",
        "-row-mt",
        "1",
        "-speed",
        "4",
        "-crf",
        "19",
        "-b:v",
        "0",
        "-pix_fmt",
        "yuv420p",
        str(video),
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as ff:
        for i in range(288):
            ff.stdin.write(sample(i, turn).tobytes())
        ff.stdin.close()
        assert ff.wait(timeout=100) == 0
    assert video.stat().st_size < 6000000
    # Untouched decoded cell at 1x. Each pair covers one camera angle or one second.
    ids = (
        [36 * j + k for j in range(8) for k in (6, 16)]
        if turn
        else [48 * j + k for j in range(6) for k in (5, 34)]
    )
    select = "select=" + "+".join("eq(n\\," + str(k) + ")" for k in ids)
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-threads",
            "2",
            "-i",
            str(video),
            "-vf",
            select,
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ],
        timeout=60,
    )
    assert len(raw) == w * h * len(ids) * 3
    board = Image.new("RGB", (1792, 640) if turn else (1344, 960))
    for i, num in enumerate(ids):
        stride = w * h * 3
        im = Image.frombytes("RGB", (w, h), raw[i * stride : (i + 1) * stride])
        top = 69 if turn else 63
        strip = im.crop((0, top, w, top + 320)).resize((w // 2, 160), 0)
        board.paste(
            strip,
            (
                (i % 2) * w // 2 + ((i // 2) % 2) * 896 if turn else (i % 2) * 672,
                (i // (4 if turn else 2)) * 160,
            ),
        )

    board.save(video.with_suffix(".png"))


def compare():
    sheet = Image.new("RGB", (1344, 720), "#242120")
    for i, r in enumerate([8, 12, 16]):
        for a, act in enumerate(["move", "attack"]):
            label(sheet, 100, i * 240 + 40 + 120 * a, str(r) + " fps" if i else "Ancient")
            for j, t in enumerate([0, 0.125, 0.25, 0.375] if not a else [0, 0.11, 0.2, 0.34]):
                pose = sprite(r, act, t, 0)
                paste(sheet, pose, 300 + 210 * j, 60 + i * 240 + a * 120, 0.73)
            for j, d in enumerate((4, 8)):
                metres = 1.55 if name == "goblin" else 0.95
                scale = 336 * metres / (2 * d * math.tan(math.radians(35)) * 160)
                paste(
                    sheet,
                    sprite(r, act, 0.2 if a else 0, 0),
                    1150 + 110 * j,
                    60 + i * 240 + a * 120,
                    scale,
                )
    sheet.save(root / "distance.png")
    poses = Image.new("RGB", (1280, 640), "#242120")
    for a, act in enumerate(["move", "attack"]):
        for i, r in enumerate([8, 16]):
            for j, t in enumerate([0, 0.125, 0.25, 0.375] if not a else [0, 0.11, 0.2, 0.34]):
                pose = sprite(r, act, t, 0).crop((32, 0, 192, 160))
                poses.paste(pose, (i * 640 + j * 160, a * 160), pose)
    for j in range(8):
        for a, act in enumerate(["move", "attack"]):
            pose = sprite(16, act, 0.2, j)
            box = pose.getbbox()
            x = (box[0] + box[2]) // 2
            pose = pose.crop((x - 80, 0, x + 80, 160))
            poses.paste(pose, (j * 160, 320 + a * 160), pose)
    poses.save(root / "comparison.png")
    metrics = {}
    for fps in [12, 16]:
        for act in ["move", "attack"]:
            count = data[fps]["states"][act]["count"]
            steps = []
            for j in range(8):
                frames = [np.asarray(images[fps, f"{act}-{i}-{j}"]) for i in range(count)]
                for a, b in zip(frames, frames[1:] + frames[:1]):
                    ma, mb = a[:, :, 3] > 0, b[:, :, 3] > 0
                    steps.append(float(np.sum(ma ^ mb) / np.sum(ma | mb)))
            metrics[f"{act}-{fps}"] = {"mean": float(np.mean(steps)), "max": max(steps)}
    (root / "motion.json").write_text(json.dumps(metrics, indent=2))


compare()
export(False)
export(True)
