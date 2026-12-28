#!/usr/bin/env python3
"""Audit packaged biome enemy atlases and write source provenance.

This check does not run background removal. It reads the packaged RGBA sheets,
checks their fixed layout, records source hashes, and renders each frame over
dark and light backgrounds beside its alpha mask.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import runpy
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
V8_SOURCE = ROOT / "assets-source" / "enemies" / "v8"
V8_RUNTIME = ROOT / "public" / "assets" / "sprites" / "enemies-v8"
ASSIGNMENTS = V8_SOURCE / "source-assignments.json"
RAW_ROOT = V8_SOURCE / "raw" / "strips-biome"
ATLAS_ROOT = V8_RUNTIME / "biomes"
QA_ROOT = ROOT / ".scratch" / "enemies-v8" / "qa" / "published"
MANIFEST = V8_SOURCE / "manifest.json"
PROVENANCE = V8_SOURCE / "source-provenance.json"

CELL = 160
COLS = 4
ROWS = 11
BASE_SHEET_SIZE = (COLS * CELL, ROWS * CELL)
ANIMATION_STATES = ("movement", "attack")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def relative(path: Path) -> str:
    return path.resolve().relative_to(ROOT.resolve()).as_posix()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def resolve_source(
    assignments: dict[str, Any], mood: str, kind: str
) -> tuple[str, Path]:
    source_mood = assignments.get("overrides", {}).get(kind, {}).get(mood, mood)
    folder = RAW_ROOT / source_mood
    source = next(
        (
            candidate
            for candidate in (
                folder / f"{kind}.png",
                folder / f"{kind}.jpg",
                folder / f"{kind}.jpeg",
            )
            if candidate.exists()
        ),
        None,
    )
    if source is None:
        raise FileNotFoundError(f"missing source for {mood}/{kind}")
    return source_mood, source


def alpha_metrics(frame: Image.Image) -> dict[str, Any]:
    alpha = frame.getchannel("A")
    histogram = alpha.histogram()
    total = frame.width * frame.height
    bbox = alpha.point(lambda value: 255 if value >= 8 else 0).getbbox()
    edge_nonzero = 0
    for x in range(frame.width):
        edge_nonzero += int(alpha.getpixel((x, 0)) > 0)
        edge_nonzero += int(alpha.getpixel((x, frame.height - 1)) > 0)
    for y in range(1, frame.height - 1):
        edge_nonzero += int(alpha.getpixel((0, y)) > 0)
        edge_nonzero += int(alpha.getpixel((frame.width - 1, y)) > 0)
    return {
        "bbox": list(bbox or ()),
        "alpha_zero_ratio": round(histogram[0] / total, 6),
        "alpha_partial_ratio": round(sum(histogram[1:255]) / total, 6),
        "alpha_opaque_ratio": round(histogram[255] / total, 6),
        "edge_nonzero": edge_nonzero,
    }


def font(size: int) -> ImageFont.ImageFont:
    path = Path(r"C:\Windows\Fonts\segoeui.ttf")
    return (
        ImageFont.truetype(str(path), size)
        if path.exists()
        else ImageFont.load_default()
    )


def composite(frame: Image.Image, color: tuple[int, int, int]) -> Image.Image:
    background = Image.new("RGBA", frame.size, (*color, 255))
    background.alpha_composite(frame)
    return background.convert("RGB")


TURNS = runpy.run_path(str(ROOT / "skill" / "roster_floor.py"))


def frame_groups(atlas, mood, row):
    """Read the shipped rectangles including every physically stored turn."""
    if mood == "ancient":
        first = row * 23
        for state, count in zip(TURNS["STATES"], (6, 6, 3, 1, 7), strict=True):
            for view in range(8):
                yield (
                    f"{state} {45 * view}°",
                    [
                        TURNS["region"](atlas, *TURNS["slot"](first + i, view))
                        for i in range(count)
                    ],
                )
            first += count
        return
    x, y = 0, row * 320
    for index, state in enumerate(ANIMATION_STATES):
        yield (
            state,
            [
                TURNS["region"](atlas, x + column * CELL, y + index * CELL, CELL, CELL)
                for column in range(COLS)
            ],
        )

        first, count = (0, 6) if index == 0 else (6, 2)
        for side in range(7):
            frames = []
            for pose in range(first, first + count):
                slot = (row * 8 + pose) * 7 + side
                left, top = 640 + slot % 24 * 144, slot // 24 * 144
                frames.append(TURNS["region"](atlas, left, top, 144, 144))
            yield f"{state} {45 * (side + 1)}°", frames


def write_background_review(
    atlas: Image.Image, mood: str, roster: list[str], destination: Path
) -> None:
    thumb = 88
    label = 150
    header = 48
    groups = [
        (kind, state, cells)
        for row, kind in enumerate(roster)
        for state, cells in frame_groups(atlas, mood, row)
    ]
    columns = max(len(cells) for _, _, cells in groups)
    panel_count = columns * 3
    output = Image.new(
        "RGB",
        (label + panel_count * thumb, header + len(groups) * thumb),
        (20, 20, 23),
    )
    draw = ImageDraw.Draw(output)
    body_font = font(13)
    draw.text(
        (8, 7),
        f"{mood}: each frame on dark, light, alpha",
        fill=(245, 245, 242),
        font=body_font,
    )
    for column in range(columns):
        x = label + column * thumb * 3
        draw.text(
            (x + 3, 27), f"f{column} D / L / A", fill=(190, 190, 196), font=body_font
        )
    for review_row, (kind, state, cells) in enumerate(groups):
        y = header + review_row * thumb
        draw.text((8, y + 35), f"{kind} {state}", fill=(245, 245, 242), font=body_font)
        for column, cell in enumerate(cells):
            frame = cell.resize((thumb, thumb), Image.Resampling.LANCZOS)
            alpha = frame.getchannel("A").convert("RGB")
            panels = (
                composite(frame, (8, 8, 10)),
                composite(frame, (238, 238, 232)),
                alpha,
            )
            for panel_index, panel in enumerate(panels):
                x = label + (column * 3 + panel_index) * thumb
                output.paste(panel, (x, y))
    destination.parent.mkdir(parents=True, exist_ok=True)
    output.save(destination, "PNG", optimize=True)


def frame_layout(roster: list[str]) -> dict[str, Any]:
    rows: dict[str, list[dict[str, int]]] = {}
    for row, kind in enumerate(roster):
        rows[kind] = [
            {"x": column * CELL, "y": row * CELL, "w": CELL, "h": CELL}
            for column in range(COLS)
        ]
    return {
        "sheetWidth": BASE_SHEET_SIZE[0],
        "sheetHeight": BASE_SHEET_SIZE[1],
        "cellWidth": CELL,
        "cellHeight": CELL,
        "rows": rows,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit packaged biome enemy atlases")
    parser.add_argument("--atlas-root", type=Path, default=ATLAS_ROOT)
    parser.add_argument("--qa-root", type=Path, default=QA_ROOT)
    parser.add_argument("--write-package-metadata", action="store_true")
    args = parser.parse_args()
    atlas_root = args.atlas_root.resolve()
    qa_root = args.qa_root.resolve()

    assignments = load_json(ASSIGNMENTS)
    moods: list[str] = assignments["moods"]
    roster: list[str] = assignments["roster"]
    issues: list[str] = []
    atlas_reports: dict[str, Any] = {}
    source_entries: list[dict[str, Any]] = []

    for kind in roster:
        resolved = [resolve_source(assignments, mood, kind)[0] for mood in moods]
        if sorted(resolved) != sorted(moods):
            issues.append(f"{kind}: destination mapping is not a source permutation")

    for mood in moods:
        atlas_path = atlas_root / f"{mood}-enemies.webp"
        if not atlas_path.exists():
            issues.append(f"{mood}: missing atlas")
            continue
        with Image.open(atlas_path) as loaded:
            atlas = loaded.convert("RGBA")
        if loaded.mode != "RGBA":
            issues.append(f"{mood}: expected RGBA, got {loaded.mode}")
        expected = TURNS["SIZE"]
        if atlas.size != expected:
            issues.append(f"{mood}: expected {expected}, got {atlas.size}")
            continue

        frames: dict[str, dict[str, list[dict[str, Any]]]] = {}
        for row, kind in enumerate(roster):
            frames[kind] = {}
            source_mood, source = resolve_source(assignments, mood, kind)
            with Image.open(source) as source_image:
                source_dimensions = list(source_image.size)
            source_entries.append(
                {
                    "destination_mood": mood,
                    "kind": kind,
                    "source_mood": source_mood,
                    "source": relative(source),
                    "source_sha256": sha256(source),
                    "source_size_bytes": source.stat().st_size,
                    "source_dimensions": source_dimensions,
                }
            )
            for state, cells in frame_groups(atlas, mood, row):
                frames[kind][state] = []
                for column, frame in enumerate(cells):
                    metrics = alpha_metrics(frame)
                    if not metrics["bbox"]:
                        issues.append(f"{mood}/{kind}/{state}/f{column}: empty alpha")
                    if metrics["edge_nonzero"]:
                        issues.append(
                            f"{mood}/{kind}/{state}/f{column}: alpha touches cell edge"
                        )
                    frames[kind][state].append(metrics)

        review = qa_root / f"{mood}-background-review.png"
        write_background_review(atlas, mood, roster, review)
        atlas_reports[mood] = {
            "path": relative(atlas_path),
            "sha256": sha256(atlas_path),
            "size_bytes": atlas_path.stat().st_size,
            "dimensions": list(atlas.size),
            "background_review": relative(review),
            "frames": frames,
        }

    for mood in moods:
        if mood not in atlas_reports:
            continue
        animation_package = V8_SOURCE / f"{mood}-enemies-animated.json"
        if not animation_package.is_file():
            issues.append(f"{mood}: missing animation package")
            continue
        package = load_json(animation_package)
        if package.get("output_sha256") != atlas_reports[mood]["sha256"]:
            issues.append(f"{mood}: animation package hash does not match atlas")
        if package.get("size") != atlas_reports[mood]["dimensions"]:
            issues.append(f"{mood}: animation package has invalid atlas size")

    report = {
        "version": 1,
        "kind": "published-biome-enemy-atlas-audit",
        "status": "pass" if not issues else "fail",
        "counts": {
            "moods": len(atlas_reports),
            "rows": sum(
                len(states)
                for atlas in atlas_reports.values()
                for states in atlas["frames"].values()
            ),
            "frames": sum(
                len(frames)
                for atlas in atlas_reports.values()
                for states in atlas["frames"].values()
                for frames in states.values()
            ),
            "sources": len(source_entries),
        },
        "issues": issues,
        "source_assignments": relative(ASSIGNMENTS),
        "source_assignments_sha256": sha256(ASSIGNMENTS),
        "atlases": atlas_reports,
    }
    qa_root.mkdir(parents=True, exist_ok=True)
    report_path = qa_root / "audit-report.json"
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    if args.write_package_metadata:
        provenance = {
            "version": 1,
            "kind": "biome-enemy-source-provenance",
            "source_type": "imported-existing-art",
            "raw_sources_are_immutable": True,
            "raw_root": relative(RAW_ROOT),
            "source_assignments": relative(ASSIGNMENTS),
            "source_assignments_sha256": sha256(ASSIGNMENTS),
            "entries": source_entries,
        }
        PROVENANCE.write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")
        base_atlas = V8_RUNTIME / "iron-ash-enemies-v8.webp"
        manifest = {
            "version": 8,
            "kind": "dungeon-enemy-atlas-manifest",
            "base_atlas": {
                "path": f"/assets/sprites/enemies-v8/{base_atlas.name}",
                "sha256": sha256(base_atlas),
                "size_bytes": base_atlas.stat().st_size,
            },
            "biome_atlases": {},
            "frame_layout": frame_layout(roster),
            "animation": {
                "rows": {
                    kind: {"fps": 8, "frames": COLS, "loop": True} for kind in roster
                }
            },
            "processing": {
                "script": "scripts/build-biome-enemy-animation-atlas.py",
                "method": "reviewed-video-candidates",
                "background_model": "egeorcun/lucida",
                "segmentation": "adaptive",
                "cell_margin": 8,
            },
            "source_assignments": relative(ASSIGNMENTS),
            "source_assignments_sha256": sha256(ASSIGNMENTS),
            "source_provenance": relative(PROVENANCE),
            "source_provenance_sha256": sha256(PROVENANCE),
        }
        for mood in moods:
            animation_package = V8_SOURCE / f"{mood}-enemies-animated.json"
            manifest["biome_atlases"][mood] = {
                "path": f"/assets/sprites/enemies-v8/biomes/{mood}-enemies.webp",
                "sha256": atlas_reports[mood]["sha256"],
                "size_bytes": atlas_reports[mood]["size_bytes"],
                "animation_package": relative(animation_package),
                "atlas_size": atlas_reports[mood]["dimensions"],
            }
        MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({"status": report["status"], **report["counts"]}, indent=2))
    print(f"report={report_path}")
    return 0 if not issues else 1


if __name__ == "__main__":
    raise SystemExit(main())
