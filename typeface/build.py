"""Compile Hierro from square-cell drawings. Run from the repository root."""
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.ttProgram import Program

HERE = Path(__file__).parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / ".scratch/build/typeface"
EM = 1200


def read(name):
    drawings = {}
    for block in (HERE / f"{name}.txt").read_text(encoding="utf8").strip().split("\n\n"):
        key, *rows = block.splitlines()
        char = key[0]
        assert char not in drawings and rows, key
        assert all(len(row) == len(rows[0]) and set(row) <= set(".#") for row in rows), key
        bottom = -int(key[2:]) if len(key) > 1 else 0
        drawings[char] = {(x, bottom + y) for y, row in enumerate(reversed(rows))
                          for x, cell in enumerate(row) if cell == "#"}
    return drawings


def outline(cells, unit):
    # Cancel interior edges, then walk clockwise. At diagonal contacts
    # turn right to keep the two touching corners separate.
    edges = defaultdict(set)
    for x, y in sorted(cells):
        a, b, c, d = (x, y), (x, y+1), (x+1, y+1), (x+1, y)
        for p, q in ((a, b), (b, c), (c, d), (d, a)):
            if p in edges[q]:
                edges[q].remove(p)
            else:
                edges[p].add(q)
    pen = TTGlyphPen(None)
    for start in sorted(edges):
        while edges[start]:
            p = start
            path = []
            while True:
                path.append(p)
                q = min(edges[p]) if len(path) == 1 else None
                if q is None:
                    dx, dy = p[0] - path[-2][0], p[1] - path[-2][1]
                    turn = (p[0]+dy, p[1]-dx)
                    q = turn if turn in edges[p] else min(edges[p])
                edges[p].remove(q)
                p = q
                if p == start:
                    break
            first = True
            for i, point in enumerate(path):
                before, after = path[i-1], path[(i+1) % len(path)]
                if before[0] != after[0] and before[1] != after[1]:
                    (pen.moveTo if first else pen.lineTo)(tuple(v * unit for v in point))
                    first = False
            pen.closePath()
    return pen.glyph()


def enlarge(drawings):
    return {c: {(2*x + i, 2*y + j) for x, y in cells for i in (0, 1) for j in (0, 1)}
            for c, cells in drawings.items()}


def latin(drawings, display):
    scale = 2 if display else 1
    marks = read("marks")
    if display:
        marks = enlarge(marks)
        marks["\u0301"] = {(2 - y + i, 2 - y) for y in range(3) for i in (0, 1)}
        marks["\u0300"] = {(y + i, 2 - y) for y in range(3) for i in (0, 1)}
        marks["\u030a"] = {(x, y) for x in range(5) for y in range(4)
                           if x in (0, 4) or y in (0, 3)}
    drawings["Đ"] = drawings["Ð"]
    drawings["\u00ad"] = drawings["-"]
    drawings[" "] = drawings["\u00a0"] = set()
    for code in range(0xC0, 0x180):
        char = chr(code)
        if char in drawings:
            continue
        base, accent = unicodedata.normalize("NFD", char)
        cells = drawings["ı" if base == "i" else base]
        if base == "j":
            cells = {(x, y) for x, y in cells if y < (12 if display else 5)}
        mark = marks[accent]
        width = max(x for x, y in cells) + 1
        height = max(y for x, y in cells) + 1
        dx = (width - 1 - max(x for x, y in mark)) // 2
        # Center an acute over the stem, leaning right on odd widths.
        if not display and accent == "\u0301" and width % 2:
            dx += 1
        dy = height + 1
        if accent in ("\u0327", "\u0328"):
            dy = -2 * scale
            if accent == "\u0328":
                dx = width - 2 * scale
        elif accent == "\u030c" and base in "dltL":
            mark = {(x, y) for x in range(scale) for y in range(2 * scale)}
            dx, dy = width + scale, height - 2 * scale
        drawings[char] = cells | {(x + dx, y + dy) for x, y in mark}


def fit_display(font, glyphs):
    # At 36 and 60 ppem the carved half-cells span 1.5 and 2.5 pixels.
    # Snap both axes only at those sizes on renderers that honor TT hints.
    limits = font["maxp"]
    limits.maxStackElements = 3
    for glyph in glyphs.values():
        if not glyph.numberOfContours:
            continue
        points = " ".join(f"PUSH[] {i} MDAP[1]" for i in range(len(glyph.coordinates)))
        glyph.program = Program()
        glyph.program.fromAssembly(
            "MPPEM[] PUSH[] 36 EQ[] MPPEM[] PUSH[] 60 EQ[] OR[] IF[] "
            f"SVTCA[0] {points} SVTCA[1] {points} EIF[]"
        )
        limits.maxSizeOfInstructions = max(limits.maxSizeOfInstructions, len(glyph.program.getBytecode()))


def build(cut):
    display = cut == "display"
    family = "Hierro " + cut.title()
    unit = EM // (24 if display else 12)
    signs = read("signs")
    drawings = (enlarge(signs) if display else signs) | read(cut)
    latin(drawings, display)
    cmap = {ord(c): f"uni{ord(c):04X}" for c in sorted(drawings)}
    glyphs = {".notdef": outline({(x, y) for x in range(5) for y in range(7)
                                  if x in (0, 4) or y in (0, 6)}, unit)}
    metrics = {".notdef": (600, 0)}
    for code, name in cmap.items():
        c = chr(code)
        cells = drawings[c]
        origin = min((x for x, y in cells), default=0)
        cells = {(x-origin, y) for x, y in cells}
        width = max((x for x, y in cells), default=-1) + 1
        advance = width + (2 + width % 2 if display else 1)
        if c.isdecimal():
            advance = 14 if display else 6
        elif not width:
            advance = 6 if display else 4
        left = (advance - width) // 2
        glyphs[name] = outline({(x + left, y) for x, y in cells}, unit)
        metrics[name] = (advance * unit, min((x+left for x, y in cells), default=0) * unit)
    fb = FontBuilder(EM, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=1000, descent=-200)
    fb.setupNameTable(dict(familyName=family, styleName="Regular", fullName=family,
                           uniqueFontIdentifier=family + " Regular 1.000",
                           psName=family.replace(" ", "") + "-Regular", version="Version 1.000"))
    fb.setupOS2(sTypoAscender=1000, sTypoDescender=-200, usWinAscent=1200, usWinDescent=200,
                fsSelection=0xC0, version=4, sxHeight=600 if display else 500,
                sCapHeight=900 if display else 700)
    fb.setupPost()
    if display:
        fit_display(fb.font, glyphs)
    pairs = ["To", "Ta", "Te", "Yo", "Ya", "Ye", "LT"]
    if display:
        pairs.extend(["AV", "VA", "Vo", "Ve"])
    rules = [f"pos {cmap[ord(a)]} {cmap[ord(b)]} -100;" for a, b in pairs]
    addOpenTypeFeaturesFromString(fb.font, "feature kern { " + " ".join(rules) + " } kern;")
    fb.font.recalcTimestamp = False
    fb.font["head"].created = fb.font["head"].modified = 3880915200
    for fmt in ("ttf", "woff2"):
        fb.font.flavor = None if fmt == "ttf" else fmt
        fb.save(OUT / f"hierro-{cut}.{fmt}")


OUT.mkdir(parents=True, exist_ok=True)
for style in ("text", "display"):
    build(style)
