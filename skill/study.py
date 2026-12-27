"""Render exactly the same poses through all six conversion methods."""

import json
import sys
from pathlib import Path

import numpy as np
from finish import convert, decorate, render
from ink import albedo, classic, tones
from PIL import Image, ImageDraw, ImageFont


def inputs(cfg, src, d):
    sheet = np.array(Image.open(src.parent / "sheet.png").convert("RGB"))
    return decorate(
        albedo(src).copy(), d["tri"], d["uv"], d["bind"], cfg["legs"] == 4, sheet
    )


def samples(cfg, d, tex, pal, ref, folder):
    """Keep just the six tests so a review needs no Blender scratch or pose archive."""
    m = cfg["legs"] == 4
    board = Image.new("RGB", (8 * 184, 3 * 160), "#141313")
    metrics = []
    rows = []
    for idx, (k, j) in enumerate(
        [
            ("idle_12_0", 0),
            ("attack_16_3", 1 if m else 0),
            ("attack_16_3", 2 if m else 1),
        ]
    ):
        old = Image.new("RGBA", (224, 160))
        old.paste(ref.crop((160, 160, 320, 320) if idx else (0, 0, 160, 160)), (32, 0))
        base = classic(cfg, d, k, j, tex, tones(ref), ref)[0]
        im, eyes, _, variants = render(cfg, d, k, j, tex, pal, True)
        print(cfg["name"], k, j, eyes)
        rows.append([old, base, *variants, im])
    for i, frame in enumerate(convert([r[6] for r in rows])):
        rows[i][6] = frame
    for i, row in enumerate(rows):
        line = []
        for col, im in enumerate(row):
            a = np.array(im)
            colors = a[a[:, :, 3] > 128, :3]
            line.append(
                [
                    len(np.unique(colors, axis=0)),
                    len(colors),
                    round(float(colors.mean(1).std()), 2),
                ]
            )
            board.paste(im, (col * 184 - 20, i * 160), im)
        metrics.append(line)
    board.save(folder / "methods-sheet.png")
    (folder / "tones.json").write_text(json.dumps(metrics))


def compare(root):
    board = Image.new("RGB", (8 * 184, 6 * 160 + 54), "#141313")
    draw = ImageDraw.Draw(board)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 17)
    for i, name in enumerate(
        [
            "Referencia",
            "Ronda 1",
            "Área lineal",
            "Trama",
            "Luz pintada",
            "Detalles",
            "Conversor",
            "Combinada",
        ]
    ):
        draw.text((92 + 184 * i, 26), name, font=font, anchor="mm", fill="#efe4d6")
    metrics = []
    for m, name in enumerate(["goblin", "carrion"]):
        board.paste(Image.open(root / name / "methods-sheet.png"), (0, 54 + 480 * m))
        metrics.extend(json.loads((root / name / "tones.json").read_text()))
    board.save(root / "techniques.png")
    board.resize((board.width * 2, board.height * 2), 0).save(
        root / "techniques-2x.png"
    )
    (root / "tones.json").write_text(json.dumps(metrics))


if __name__ == "__main__":
    compare(Path(sys.argv[1]))
