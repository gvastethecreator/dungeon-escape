"""Review the deployed cells beside the drawn poses, decoded from the final floor."""

import subprocess
import sys
from functools import cache
from pathlib import Path

from floor import COLOR
from PIL import Image, ImageDraw, ImageFont
from roster_floor import RESOLUTION, ROSTER, region, slot


def encode(path, size, frames, fps=60):
    with subprocess.Popen(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{size[0]}x{size[1]}",
            "-r",
            str(fps),
            "-i",
            "-",
            "-an",
            "-c:v",
            "libvpx-vp9",
            "-pix_fmt",
            "yuv420p",
            "-threads",
            "3",
            "-row-mt",
            "1",
            "-speed",
            "5",
            "-crf",
            "16",
            "-b:v",
            "0",
            str(path),
        ],
        stdin=subprocess.PIPE,
    ) as p:
        for frame in frames:
            p.stdin.write(frame.tobytes())
        p.stdin.close()
        if p.wait():
            raise RuntimeError(path)


@cache
def title_font(sz):
    return ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", sz)


def label(im, x, y, title, sz=22):
    ImageDraw.Draw(im).text(
        (x, y), title, font=title_font(sz), anchor="mm", fill="#eee9e6"
    )


def review(folder, atlas):
    name = folder.name
    base = 23 * ROSTER.index(name)
    old = Image.open(folder / "reference.png").convert("RGBA")

    def pose(index, view):
        sprite = region(atlas, *slot(base + index, view))
        scale = RESOLUTION if view else sprite.height
        sprite = sprite.resize(
            (round(160 * sprite.width / scale), round(160 * sprite.height / scale)), 0
        )
        plane = Image.new("RGBA", (sprite.width, 160))
        plane.paste(sprite, (0, 148 - sprite.getbbox()[3]))
        return plane

    def put(bg, im, x, y, scale):
        frame = im.resize((im.width * scale, 160 * scale), 0)
        bg.paste(frame, (x - frame.width // 2, y - frame.height // 2), frame)

    def draw():
        for tick in range(720):
            board = Image.new("RGB", (960, 480), "#111111")
            t = tick % 72
            view = min(7, tick // 72)
            if tick < 576:
                strike = 36 <= t < 60
                index = (
                    9 + max(-3, min(2, (t - 48) * 16 // 60))
                    if strike
                    else (t // 5) % 6
                    if t < 36
                    else 16
                )
                old_index = (
                    min(3, (t - 36) // 6)
                    if strike
                    else (t % 30) * 4 // 30
                    if t < 36
                    else 0
                )
                label(board, 240, 45, "Dibujo original")
                label(
                    board,
                    720,
                    45,
                    name.replace("-", " ").title() + f"   /   {view * 45}°",
                )
                put(
                    board,
                    region(old, old_index * 160, 160 if strike else 0, 160, 160),
                    240,
                    232,
                    2,
                )
                put(board, pose(index, view), 720, 232, 2)
                label(
                    board,
                    480,
                    432,
                    "Ataque" if strike else "Marcha" if t < 36 else "Reposo",
                )
            else:
                offset = tick - 576
                index = (
                    16 + min(offset // 5, 6)
                    if offset < 48
                    else 12 + (offset - 48) // 5
                    if offset < 63
                    else 16
                    if offset < 78
                    else 15
                )
                label(board, 240, 45, "Dibujo original")
                label(board, 720, 45, name.title().replace("-", " "))
                put(board, region(old, 0, 0, 160, 160), 240, 232, 2)
                put(board, pose(index, 0), 720, 232, 2)
                label(
                    board,
                    480,
                    432,
                    "Reposo" if index >= 16 else "Impacto" if index < 15 else "Muerte",
                )
            yield board

    board = Image.new("RGB", (1440, 852), "#111")
    label(board, 720, 30, name.replace("-", " ").title() + "    /    Ataque", 26)
    for i, tag in enumerate(
        ["Preparación", "Carga", "Impulso", "Contacto · 200 ms", "Barrido", "Vuelta"]
    ):
        x = 120 + i * 240
        label(board, x, 74, tag, 19)
        put(board, region(old, [0, 0, 1, 1, 2, 3][i] * 160, 160, 160, 160), x, 172, 1)
        for y, j in enumerate([0, 7, 1]):
            put(board, pose(i + 6, j), x, 388 + y * 166, 1)
    label(
        board,
        720,
        274,
        "Dibujo original arriba    /    Frente y diagonales del juego abajo",
        17,
    )
    board.save(folder / "attack.png")
    encode(folder / "turn.webm", (960, 480), draw())


if __name__ == "__main__":
    root = Path(sys.argv[1])
    atlas = Image.open(root / "assets" / COLOR).convert("RGBA")
    for name in sys.argv[2:]:
        review(root / name, atlas)
