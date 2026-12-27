"""Bake stepped surface relief and silhouette normals. Run with numpy, scipy and Pillow."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

ASSETS = Path(__file__).resolve().parents[1] / "public/assets"
# Mortar percentile, bevel radius, relief, pitting, wet threshold,
# roughness of polished patches and dry faces, measured before runtime lift.
FINISH = {
    "molten": (17, 3, 0.55, 0.038, 0.73, 0.36, 0.94),
    "grim": (20, 4.8, 0.43, 0.021, 1.14, 0.44, 0.96),
    "verdant": (15, 5.3, 0.41, 0.045, 0.41, 0.37, 0.89),
    "ash": (23, 3.1, 0.32, 0.028, 1.47, 0.47, 0.98),
    "iron": (14, 2.5, 0.49, 0.014, 0.15, 0.31, 0.79),
    "obsidian": (11, 2.7, 0.34, 0.009, -1.1, 0.14, 0.68),
    "sunken": (13, 3.7, 0.37, 0.019, -0.83, 0.13, 0.75),
    "fungal": (14, 5.8, 0.38, 0.033, 0.07, 0.32, 0.87),
}
BIOMES = ("ancient", "frost", "backrooms", *FINISH)


def save(path, pixels):
    Image.fromarray(np.rint(pixels.clip(0, 1) * 255).astype("uint8")).save(
        path, lossless=True, method=4
    )


def levels(x, steps):
    return np.rint(x * steps) / steps


def normals(h, strength):
    dx = np.roll(h, 1, 1) - np.roll(h, -1, 1)
    dy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    n = np.stack((dx * strength, dy * strength, np.ones_like(h)), -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return levels(n * .5 + .5, 40)


def surface(folder, layer):
    base = folder / layer
    mood = folder.name
    luma = np.asarray(Image.open(base.with_suffix(".webp")).convert("L")) / 255
    y, x = np.indices(luma.shape)
    rng = np.random.default_rng(137)
    # Pitted faces and broad patches of damp, seamless across tile boundaries.
    def noise(size):
        return gaussian_filter(rng.normal(size=x.shape), size, mode="wrap") * size * 3.5

    wear = noise(2) + noise(8) * .74
    grain = luma - gaussian_filter(luma, 2, mode="wrap")
    if layer == "door":
        center = abs(x - 127.5)
        if mood == "backrooms":
            brace = (center > 117) | (center < 5) | (y < 9) | (y > 246)
        elif mood == "frost":
            brace = (abs(y - 128) < 10) | (abs(y - 128) > 106) | (abs(abs(y - 128) - center * .81) < 10)
        elif mood == "molten":
            t = abs(y - 128)
            brace = (center < 9) | (abs(t - 39) < 7) | (t > 113) | (abs(t - 41 - center * .52) < 6)
        elif mood == "grim":
            brace = (abs(y - 128) < 10) | (abs(abs(y - 128) - 99) < 10)
        elif mood == "verdant":
            brace = (abs(y - 110) < 10) | (abs(y - 23) < 11) | (abs(y - 230) < 11) | (abs(y - 207) < 6)
        elif mood == "ash":
            brace = abs(abs(y - 125) - 81) < 7
        elif mood == "iron":
            brace = (abs(y - 128) < 6) | (abs(abs(y - 128) - 99) < 7) | (abs(center - 44) < 5) | (abs(center - 94) < 5)
        elif mood == "obsidian":
            brace = luma > .32
        elif mood == "sunken":
            brace = (abs(y - 119) < 7) | (abs(y - 19) < 6) | (abs(y - 237) < 7)
        elif mood == "fungal":
            brace = (luma > .48) & (grain > .014)
        else:
            brace = (abs(y - 128) < 9) | (abs(abs(y - 128) - 99) < 10) | (center < 7)
        h = .43 + brace * .34 + grain * .52 - (center < 2) * .39
        h = gaussian_filter(h, .8)
        rough = np.where(brace, .43, .81) + wear * .05
        if mood in FINISH:
            # Lift raised fittings and cut the fine highlights into the plate.
            bevel = distance_transform_edt(brace)
            h += np.minimum(bevel / 3, 1) * .09 + grain * .36
            rough = np.where(brace, .38, FINISH[mood][-1]) + wear * .055
        if mood == "ancient":
            # Raised iron straps cross the plank seams. Cut the grooves only
            # in the wood, using the actual board boundaries in the plate.
            dx = np.min(abs(center[..., None] - np.array([.5, 14.5, 31.5, 51.5, 71.5, 91.5, 109.5])), axis=2)
            joints = np.clip(1 - dx / 2.5, 0, 1)
            iron = gaussian_filter(brace.astype(float), .65)
            fibres = gaussian_filter(noise(.6), (4, .3), mode="wrap")
            h += (1 - iron) * (grain * .78 + fibres * .092 - joints * .22)
            rough += (1 - iron) * (.19 * joints - .12 * fibres)
            save(folder / "door-metalness.webp", .02 + iron * (.75 + wear * .035))
        if mood == "backrooms":
            # Dented enamel. The paint chips follow the actual scrapes, with
            # fine surface texture on the panels and smoother rolled borders.
            chips = np.clip((.49 - luma) * 6, 0, 1)
            peel = (.022 * noise(.8) + .036 * wear) * (1 - .7 * brace)
            h += peel - chips * .16
            rough = np.clip(rough + peel - .31 * chips, .28, .98)
        # The red channel holds cavity visibility. Green is Three's roughness.
        save(folder / "door-roughness.webp", np.stack((h, levels(rough, 12), h), -1))
        save(folder / "door-normal.webp", normals(h, 2.1))
        return

    if mood == "backrooms":
        # Stains are not holes. Emboss panel seams and rails, damp the carpet pile.
        h = .65 + grain * (.14 if layer == "floor" else .27)
        if layer == "wall":
            h -= .31 * (luma < .13)
        elif layer == "ceiling":
            h -= .26 * (luma < .18)
        rough = .98 - (layer == "ceiling") * .15 + wear * .026
    elif mood in FINISH:
        percentile, radius, rise, pits, threshold, polish, dry = FINISH[mood]
        pooled = layer == "floor" and mood in ("sunken", "fungal")
        relief = gaussian_filter(luma, 1.25, mode="wrap") if pooled else luma
        seam = relief < np.percentile(relief, percentile + (layer == "wall") * 3)
        if mood == "obsidian" and layer != "wall":
            # Purple fissures are brighter than the glass, unlike mortar.
            seam = luma > np.percentile(luma, 94)
        span = distance_transform_edt(np.pad(~seam, 12, mode="wrap"))[12:-12, 12:-12]
        edge = np.minimum(1, span / radius)
        # Rolled edges, shallow grain over flat facets and islands of damp.
        face = np.sqrt(edge * (2 - edge))
        h = .66 - rise * (1 - face) + grain * .24 + wear * pits
        damp = np.clip(.5 + (wear * .61 + noise(16) - threshold) * 1.6, 0, 1)
        if pooled:
            # Gentle basins cut across the grain. Keep the raised lips dry,
            # with a flat reflective film between them instead of pinpricks.
            basin = noise(20) - .32 * noise(9)
            damp = np.clip(.5 + (basin - threshold * .54) * 1.25, 0, 1)
            h = .66 - rise * (1 - face) + wear * pits * .48
            h = gaussian_filter(h, 1.05, mode="wrap")
            polish = .22 if mood == "sunken" else .44
        rough = dry - (dry - polish) * damp * face
        if mood == "obsidian" and layer == "floor":
            # Glass plates reflect at slightly different angles. The lips
            # of the bright fissures scatter the image instead of carrying it.
            plate = gaussian_filter(span, 2, mode="wrap")
            h += .012 * np.minimum(plate, 13)
            rough = .19 + .48 * np.clip(1 - plate / 7, 0, 1) + .1 * noise(18)
        if layer == "ceiling":
            rough = np.maximum(rough, .76)
    else:
        # Measure the distance to mortar on a torus. The bevel stops inside
        # each block so its broad face can catch broken reflections.
        seam = luma < np.percentile(luma, 19 if layer == "wall" else 15)
        span = distance_transform_edt(np.pad(~seam, 16, mode="wrap"))[16:-16, 16:-16]
        h = .21 + .48 * np.minimum(1, span / 4) ** .58 + grain * .31
        h += wear * (.024 if mood == "ancient" else .04)
        ice = mood == "frost"
        wet = wear + noise(17) * .85 > (.36 if ice else .78)
        wet &= span > 1
        rough = np.where(wet, .4 if ice else .41, .85 if ice else .94)
        if ice and layer == "floor":
            # Polished centres with rough, frosted lips. Vary the polish
            # gradually across slabs instead of cutting two-tone islands.
            h = .21 + .44 * np.minimum(1, span / 5) ** .68 + grain * .18 + wear * .014
            rough = np.clip(.48 - wear * .08 - noise(17) * .09, .28, .74)
            rough += .24 * np.maximum(0, 1 - span / 4)
        if layer == "ceiling":
            rough = np.maximum(rough, .72)
    h = levels(h, 32)
    save(folder / f"{layer}-depth.webp", levels(h, 16))
    save(folder / f"{layer}-rough.webp", levels(rough, 16))
    save(folder / f"{layer}-normal.webp", normals(h, 2.4))


def relief(tile, radius, strength):
    alpha = tile[:, :, 3] > .32
    distance = distance_transform_edt(np.pad(alpha, 1))[1:-1, 1:-1]
    # Rounded silhouette with a second, tighter bevel for thin claws, bars and links.
    body = np.minimum(distance / radius, 1)
    body = np.sqrt(body * (2 - body)) * .69 + np.minimum(distance / 3, 1) * .21
    value = tile[:, :, :3].mean(2)
    planes = gaussian_filter(value, .72) - gaussian_filter(value, 3)
    h = levels(np.where(alpha, body + planes * .49, 0), 20)
    normal = normals(gaussian_filter(h, .6), strength)
    normal[~alpha] = [.5, .5, 1]
    # Keep the transparent border's normal intact when decoded by a browser.
    return np.dstack((normal, .25 + .75 * h))


def atlas(src, size, family):
    image = Image.open(src).convert("RGBA")
    image.thumbnail(size, Image.Resampling.BOX)
    a = np.asarray(image) / 255
    step = {"enemies": 80, "props": 128, "items": 222}[family]
    packed = np.empty_like(a)
    for y in range(0, len(a), step if family != "items" else len(a)):
        for x in range(0, a.shape[1], step):
            region = np.s_[y:y+step, x:x+step]
            # Slime, spiders and spectral shrouds have distinct cross sections.
            if family == "enemies":
                kind = y // (step * 2)
                radius = {2: 13, 7: 6, 8: 14, 9: 15}.get(kind, 10)
                strength = 2.3 if kind in (2, 9) else 4.1
            else:
                radius, strength = (11, 2.4) if family == "props" else (22, 4)
            packed[region] = relief(a[region], radius, strength)
    save(ASSETS / "textures/relief" / src.name, packed)


if __name__ == "__main__":
    (ASSETS / "textures/relief").mkdir(exist_ok=True)
    for biome in sys.argv[1:] or BIOMES:
        if biome not in BIOMES:
            raise ValueError(biome)
        for name in ("floor", "wall", "ceiling", "door"):
            surface(ASSETS / "textures/biomes" / biome, name)
        # Ancient mixes two sprite sizes. skill/floor.py writes relief alongside colour.
        if biome != "ancient":
            atlas(ASSETS / f"sprites/enemies-v8/biomes/{biome}-enemies.webp", (320, 1760), "enemies")
        atlas(ASSETS / f"sprites/biome-props-v2/{biome}-props.webp", (896, 512), "props")
    if not sys.argv[1:]:
        atlas(ASSETS / "sprites/iron-ash-items.webp", (887, 443), "items")
