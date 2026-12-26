"""Build every non-musical runtime cue from the game's live asset catalog."""
import argparse
import json
import subprocess
import zlib
from pathlib import Path

import numpy as np

from audio_render import BANK, ROOT, SR, TAU, band, export


def clock(seconds):
    return np.arange(round(SR * seconds)) / SR


def noise(rng, n, low, high):
    x = band(rng.normal(size=n), low, high)
    return x / x.std()


class Sound:
    def __init__(self, name):
        self.rng = np.random.default_rng(zlib.crc32(name.encode()))
        self.samples = np.zeros(SR * 4)
        self.end = 0

    def layer(self, start, x, volume, attack=.002, decay=5):
        t = np.arange(len(x)) / len(x)
        env = (1 - np.exp(-t * len(x) / (attack * SR))) * np.exp(-decay*t)
        env *= np.minimum(1, (1-t) * 12)
        i = round(start * SR)
        self.samples[i:i+len(x)] += volume * env * x
        self.end = max(self.end, i + len(x))

    def air(self, start, length, low, high, volume, **shape):
        self.layer(start, noise(self.rng, round(SR*length), low, high), volume, **shape)

    def tone(self, start, length, hz, volume, bend=0, **shape):
        t = clock(length)
        phase = hz*t + bend * length * (1-np.exp(-8*t/length)) / 8
        self.layer(start, np.sin(TAU*phase), volume, **shape)

    def brass(self, start, length, hz, volume):
        for k, amp, tail in [(1, 1, 1), (2.014, .34, .72), (3.87, .12, .3), (5.21, .07, .24)]:
            self.tone(start, length*tail, hz*k, amp*volume, hz*.02)

    def impact(self, at, pitch, volume):
        self.tone(at, .19, pitch, volume, pitch*1.7)
        self.air(at, .08, 220, 2500, volume*.36)
        self.air(at+.006, .25, 70, 310, volume*.28)

    def latch(self, at, pitch):
        self.air(at, .065, 850, 5600, .48)
        self.brass(at, .105, pitch, .53)
        self.impact(at+.013, pitch*.25, .65)


# Fundamental, vocal formant, tremolo, breath. A separate envelope for lunges
# keeps the attack legible even when the presence call is already playing.
VOICES = {
    "carrion": (113, 790, 24, .36), "goblin": (191, 1250, 13, .18),
    "ghost": (275, 890, 5, .69), "ratling": (376, 1980, 31, .31),
    "husk": (87, 490, 16, .6), "imp": (257, 1390, 19, .3),
    "zombie-orc": (65, 360, 23, .32), "spider": (198, 2600, 46, .96),
    "bone-slime": (92, 690, 9, .22), "white-eyed-shadow": (74, 1090, 6, .74),
    "carrion-stalker": (103, 575, 29, .52), "growl": (79, 420, 18, .34),
}


def creature(s, name):
    attack = "attack" in name
    kind = name.removeprefix("enemy-").replace("-attack", "").rsplit("-", 1)[0]
    base, formant, rate, breath = VOICES.get(kind, VOICES["growl"])
    rand = s.rng.uniform
    length = rand(.31, .56) if attack else rand(.76, 1.41)
    t = clock(length)
    u = t / length
    wobble = np.sin(TAU * t * rate * rand(.86, 1.14))
    pitch = base * rand(.84, 1.17) * (1 + .08*wobble + .17*np.sin(u*TAU*rand(.6, 2)))
    pitch *= (1.65 - .92*u) if attack else (1.04 - .26*u)
    phase = TAU*np.cumsum(pitch)/SR
    throat = np.tanh(2.6*np.sin(phase) + np.sin(.502*phase) + .19*np.sin(phase*3.03))
    hiss = noise(s.rng, len(t), formant*.6, formant*1.8)
    vowel = band(throat, formant*.75, formant*1.32)
    x = (.46*throat + 1.7*vowel + breath*hiss) * (.7 + .29*wobble)
    if attack:
        s.impact(0, 112, .9)
    if kind in ("spider", "bone-slime", "ratling"):
        for i in range(4):
            s.tone(.04*i, .095, formant*.46, .36, -formant*.28)
    s.layer(0, x, 1, attack=.008 if attack else .067, decay=2.9 if attack else 1.9)
    return -20 if attack else -24


# Pitch centre, upper air cutoff, resonant detail. Every bed is circular
# crossfaded, including the tails of incidental drops, chains and embers.
ROOMS = {
    "cave": (55, 730, 442), "ancient": (73, 490, 588), "molten": (41, 1330, 169),
    "frost": (92, 1970, 1480), "grim": (65, 590, 209), "verdant": (98, 2380, 793),
    "ash": (58, 1430, 469), "iron": (73, 840, 299), "obsidian": (104, 1180, 833),
    "sunken": (82, 380, 659), "fungal": (92, 650, 366), "backrooms": (60, 325, 240),
}


def room(s, name):
    key = name.removeprefix("ambience-").removesuffix("-accent")
    base, top, note = ROOMS[key]
    if name.endswith("-accent"):
        s.air(0, 2.5, base*2, top, .3, attack=.24, decay=3)
        for i in range(3):
            s.brass(.1 + i*.27, 1.45, note*s.rng.choice([.5, 1, 1.5]), .11/(1+i))
        return -27
    t = clock(17)
    x = np.zeros_like(t)
    for i, (low, high, gain) in enumerate([(38, 146, .53), (110, top, .28), (top, top*2, .07)]):
        drift = np.sin(t * s.rng.uniform(.24, .89) + 2*i)
        x += noise(s.rng, len(t), low, high) * gain * (.76 + .24*drift)
    hum = .52 if key == "backrooms" else .16
    x += hum * np.sin(TAU*base*t + .12*np.sin(t)) + .1*np.sin(TAU*base*2.003*t)
    for i in range(8):
        k = int(SR*s.rng.uniform(0, 15))
        u = clock(.83)
        if key in ("sunken", "cave", "fungal", "verdant"):
            sound = np.sin(TAU*note*u*(1+.25*np.exp(-u*29)))
        elif key in ("ash", "molten", "backrooms"):
            sound = noise(s.rng, len(u), top, top*2.4)
        else:
            sound = np.sin(TAU*note*u) + .3*np.sin(TAU*note*1.507*u)
        x[k:k+len(u)] += sound * (1-np.exp(-u*110))*np.exp(-u*10)*.49
    fade = np.linspace(0, 1, SR)
    x[:SR] = x[:SR]*fade + x[-SR:]*(1-fade)
    s.samples, s.end = x[:-SR], len(x)-SR
    return -29


CHIMES = {
    "stone": (587, [0, 7, 12]), "resolve": (330, [0, 4, 7, 11]),
    "time-freeze": (988, [7, 2, 0]), "ward": (392, [0, 7, 9]),
    "luminous-ward": (440, [0, 7, 14, 16]), "map": (370, [0, 2, 9]),
    "mobility": (494, [0, 3, 10, 15]), "clarity": (659, [0, 5, 12, 19]),
    "annihilation-pulse": (196, [12, 7, 0]), "cull-brand": (247, [0, 6, 12]),
    "shotgun": (147, [7, 0]), "hand-torch": (293, [0, 7]),
    "phoenix-egg": (349, [0, 2, 7, 14, 16]), "swarm-curse": (233, [8, 7, 6, 0]),
    "slow-curse": (220, [0, -2, -7]), "frenzy-curse": (294, [0, 6, 1, 6]),
    "gloom-curse": (147, [6, 0, -1]), "mirror-curse": (523, [0, 6, 0]),
    "spin-curse": (330, [0, 3, 6, 9, 6]), "chest-reward": (523, [0, 7, 14]),
    "portal-open": (196, [0, 7, 12, 15, 19]), "win": (392, [0, 4, 7, 14, 16, 19]),
    "lose": (196, [7, 3, 2, -5]), "power-phoenix-revive": (392, [0, 4, 7, 12, 16, 24]),
}


def chime(s, name):
    key = name.removeprefix("pickup-").removesuffix("-v2")
    freq, notes = CHIMES[key]
    dark = "curse" in key or key == "lose"
    broad = key in ("win", "lose", "portal-open", "power-phoenix-revive")
    gap = .125 if broad else .045 if "v2" in name else .07
    start = .095 if key == "chest-reward" else 0
    if key in ("stone", "shotgun", "portal-open"):
        s.latch(0, 520 if key == "stone" else 385)
    if key in ("hand-torch", "phoenix-egg", "power-phoenix-revive"):
        s.air(0, .62, 340, 3600, .57, attack=.027)
    s.air(start, .42, 180, 1270, .27, attack=.014)
    for i, note in enumerate(notes):
        hz = freq*2**(note/12)
        at = start + i*gap
        tail = 1.36 if broad else .46
        s.brass(at, tail, hz, .53)
        if dark:
            s.tone(at, tail, hz*.49, .78, hz*.27, decay=3.4)
        else:
            s.tone(at+.014, tail*1.15, hz*1.003, .26, attack=.03)
    return -20 if not broad else -21


def design(s, name):
    if name.startswith("enemy-"):
        return creature(s, name)
    if name.startswith("ambience-"):
        return room(s, name)
    if name.startswith("pickup-") or name in CHIMES:
        return chime(s, name)
    if name.startswith("ui-"):
        pitches = {"back": [600, 400], "select": [530, 795], "hover": [720],
                   "deny": [303, 285], "click": [485], "toggle": [670, 840],
                   "metal": [370, 740], "tick": [960]}
        s.air(0, .027, 650, 3450, .34)
        for i, f in enumerate(pitches[name[3:]]):
            s.brass(i*.047, .065 if name in ("ui-hover", "ui-tick") else .14, f, .67)
        return -34 if name == "ui-hover" else -31
    if name in ("jump", "dash"):
        for i in range(7):
            low = 180 + (6-i if name == "dash" else i)*95
            s.air(i*.016, .14, low, low*2.5, .34, attack=.018)
        s.tone(0, .16, 94 if name == "dash" else 191, .52, 160 if name == "dash" else -103)
        return -24
    if name.startswith("step-") or name == "land":
        pitch = 87 if name == "land" else (142 if name.endswith("a") else 120)
        s.impact(0, pitch, .78)
        s.air(.039, .115, 400, 2900, .21)
        if "water" in name:
            for i in range(9):
                s.tone(.012*i, .11, s.rng.uniform(520, 1240), .14, -311)
            s.air(.029, .28, 1400, 5400, .33, attack=.022)
            return -31
        return -25 if name == "land" else -29
    if name == "torch-crackle":
        s.air(0, 1.27, 110, 850, .25, attack=.08, decay=2.7)
        for i in range(22):
            s.air(s.rng.uniform(0, 1), s.rng.uniform(.02, .09), 800, 4900, .13)
        return -25
    if name.startswith("door-") or name == "chest-open":
        s.latch(0, 446)
        s.air(.035, .47, 84, 660, .32, attack=.048)
        t = clock(.33)
        hz = 133 if name == "door-close" else 274 if name == "chest-open" else 164
        s.layer(.037, np.tanh(2*np.sin(TAU*t*hz+.58*np.sin(122*t))), .19, .04, 2)
        s.impact(.33, 76, 1 if name == "door-close" else .47)
        return -23
    if name == "shotgun-fire":
        s.air(0, .13, 400, 6800, .66, attack=.0004)
        s.air(.006, .45, 74, 810, .93)
        s.tone(0, .38, 63, 1.25, 142)
        for delay in (.067, .116, .19):
            s.air(delay, .55, 105, 1560, .025/delay)
        return -18
    if name in ("shotgun-pump", "shotgun-dry"):
        s.latch(0, 764)
        if name.endswith("pump"):
            s.air(.016, .205, 270, 3300, .45, attack=.038, decay=2.4)
            s.latch(.137, 412)
        return -23
    if name in ("damage", "power-cull-brand-kill", "power-annihilation-pulse"):
        s.impact(0, 72, .92)
        s.air(.008, .24, 350, 2700, .42)
        if name == "damage":
            s.tone(.045, .245, 74, .53, 79)
        elif name.endswith("kill"):
            s.brass(.023, .28, 352, .64)
        else:
            s.air(.054, .92, 120, 2200, .56, attack=.06)
            s.tone(.028, .81, 58, 1, 468)
        return -20
    raise KeyError(name)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=BANK)
    parser.add_argument("--prefix", default="")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    catalog = subprocess.check_output([
        "bun", "-e", 'import {listAudioAssets} from "./src/audio/AudioAssetCatalog";'
        'console.log(JSON.stringify(listAudioAssets().map(([,a])=>a.file)))'
    ], cwd=ROOT)
    for file in sorted(set(json.loads(catalog))):
        if file.endswith(".opus") and file.startswith(args.prefix):
            name = Path(file).stem
            sound = Sound(name)
            target = design(sound, name)
            loop = name.startswith("ambience-") and not name.endswith("-accent")
            export(args.out / file, sound.samples[:sound.end], target, loop)


if __name__ == "__main__":
    main()
