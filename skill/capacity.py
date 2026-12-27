"""Stress-test the eleven-directional-species budget using independent pilot payloads."""

import io
import json
import sys
from math import ceil
from pathlib import Path

import numpy as np
from floor import COLOR, RELIEF, region, slot
from PIL import Image, ImageFilter


# Width 1920 is divisible by 160, 96, 80 and 48. Round each band up independently.
def measure(root, front, side):
    width = 1920
    height = sum(
        ceil(11 * 23 * views / (width // cell)) * cell
        for cell, views in [(front, 1), (side, 7)]
    )
    gpu = width * height * 5
    maps = [Image.open(root / "assets" / p).convert("RGBA") for p in (COLOR, RELIEF)]
    eyes = json.loads((root / "ancient-eyes.json").read_text())
    payload = {}
    for k, name in enumerate(("carrion", "goblin")):
        # Encode separately, so identical copied monsters cannot give a false compression gain.
        sizes = []
        preview = Image.new("RGB", (212 * 8, 320), "#141313")
        for scale, atlas in enumerate(maps, 1):
            for view_count, dim in [(1, front), (7, side)]:
                span = dim // scale
                sheet = Image.new("RGBA", (span * 8, span * ceil(23 * view_count / 8)))
                for i in range(23):
                    for j in range(1, 8) if view_count == 7 else [0]:
                        cell = region(atlas, *[n // scale for n in slot(23 * k + i, j)])
                        tile = cell.resize((span, span), Image.Resampling.LANCZOS)
                        if scale == 1 and span != cell.width:
                            mask = tile.getchannel(3).point(
                                lambda a: 255 if a >= 102 else 0
                            )
                            tile = tile.filter(ImageFilter.UnsharpMask(0.8, 56, 4))
                            tile.putalpha(mask)
                        a = i * view_count + max(0, j - 1)
                        sheet.paste(tile, (a % 8 * span, a // 8 * span))
                if scale == 1 and dim < 96 + (64 if view_count == 1 else 0):
                    alpha = sheet.getchannel(3)
                    sheet = (
                        sheet.convert("RGB")
                        .quantize(96, dither=Image.Dither.NONE)
                        .convert("RGBA")
                    )
                    sheet.putalpha(alpha)
                if scale == 2 and dim < 96 + (64 if view_count == 1 else 0):
                    sheet = Image.fromarray(
                        (np.rint(np.array(sheet) / 17) * 17).astype("B")
                    )
                buffer = io.BytesIO()
                sheet.save(buffer, format="WEBP", lossless=True, method=4)
                sizes.append(buffer.tell())
                if scale == 1:
                    for line, i in enumerate((1, 9)):
                        for j in range(1, 8) if view_count == 7 else [0]:
                            a = i * view_count + max(0, j - 1)
                            tile = region(
                                sheet, a % 8 * span, a // 8 * span, span, span
                            )
                            tile = tile.resize((212 if j else 160, 160), 0)
                            preview.paste(
                                tile, (j * 212 + (0 if j else 26), 160 * line), tile
                            )
        sizes.append(len(json.dumps(eyes[name], separators=(",", ":"))))
        payload[name] = sizes
        preview.save(root / name / f"budget-{front}-{side}.png")
    return {
        "front": front,
        "other": side,
        "size": [width, height],
        "gpu": gpu,
        "bytes": payload,
        "upperSample": 11 * max(sum(x) for x in payload.values()),
    }


if __name__ == "__main__":
    root = Path(sys.argv[1])
    data = [measure(root, f, s) for f, s in [(160, 96), (80, 48), (96, 46)]]
    print(data)
    (root / "projection.json").write_text(json.dumps(data, indent=2))
