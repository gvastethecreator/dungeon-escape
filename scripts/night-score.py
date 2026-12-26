"""Write the night score with the calibrated Game Music Composer samples and room recordings."""
from functools import cache
from pathlib import Path
import json
import sys

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy.signal import fftconvolve, resample_poly

composer, work = map(Path, sys.argv[1:3])
sys.path.insert(0, str(composer / "scripts"))
import render_mix_v4 as neo

neo.init_worker(composer / "resources/original-sample-bank", composer / "data/instrument-calibration.json")
bank = Path(__file__).resolve().parents[1] / "public/assets/audio/dungeon"
work.mkdir(parents=True, exist_ok=True)
sr = neo.SR
meter = pyln.Meter(sr)
foley = Path("F:/# AUDIO/# SAMPLES/#SFX")
ice = Path("G:/#SAMPLES/# SFX/Glacier Ice/Impacts & Slides")
textures = {
    "wind": (foley / "AMBIENCE/Roomtones", "Heavy Wind Outside"),
    "stone": (foley / "FOLEY/CinematicStone", "Long Crackles, Rock And Tile Impact"),
    "split": (ice, "Ice,Crack,Medium,Iceberg,Break_04"),
    "slide": (ice, "Ice,Block,Slide,Medium_02"),
    "flame": (foley / "Fire/CinematicFire", "Outside Fireplace, Big Fire"),
    "tube": (foley / "AMBIENCE/Roomtones", "Light Buzzing, Constant"),
}


@cache
def recording(name):
    folder, text = textures[name]
    path = next(p for p in sorted(folder.rglob(f"*{text}*.wav")) if not p.name.startswith("._"))
    with sf.SoundFile(path) as f:
        y = f.read(12 * f.samplerate, dtype="float32", always_2d=True).mean(axis=1)
        y = resample_poly(y, sr, f.samplerate)
    return y / np.max(abs(y))


# Ratios, relative radiation and decay for each resonating body.
modes = {
    "spore": [(1, .75, 1), (1.93, .5, .92), (2.94, .28, .51), (4.1, .2, .31)],
    "bronze": [(1, 1, 1), (2.01, .42, 1.2), (2.76, .32, .8), (4.08, .18, .5), (5.4, .19, .23)],
    "glass": [(1, 1, 1), (1.007, .43, .72), (2.67, .3, .48), (4.21, .15, .2)],
    "anvil": [(1, .61, .8), (1.46, 1, .4), (2.92, .56, .33), (4.9, .3, .22), (9.8, .34, .1)],
    "mains": [(1, .54, 1), (2, 1, 1), (3, .32, 1), (4, .35, 1), (6, .15, 1), (10, .07, 1)],
    "skin": [(1, 1, .6), (1.97, .62, .37), (3.1, .31, .3), (4.28, .17, .18)],
    "bow": [(1, 1, 1), (2, .62, 1), (3.004, .37, 1), (4, .3, 1), (5.98, .18, 1), (7, .1, 1)],
}


def resonate(body, pitch, seconds, bend):
    t = np.arange(round(seconds * sr), dtype=np.float32) / sr
    f = 440 * 2 ** ((pitch - 69) / 12)
    cycles = f * (t + .5 * (2 ** (bend / 12) - 1) * t * t / seconds)
    if body in ("anvil", "skin"):
        cycles += f * .008 * (1 - np.exp(-110 * t))
    if body == "bow":
        cycles += .025 * np.sin(23 * t) + .06 * np.sin(6.4 * t)
    y = np.zeros_like(t)
    for ratio, weight, decay in modes[body]:
        wave = np.sin((2 * np.pi * ratio) * cycles)
        if body not in ("mains", "bow"):
            wave *= np.exp(-4 * t / (decay * seconds))
        y += weight * wave
    return y * .12


class Room:
    def __init__(self, name, bpm, beats, decay, wet, seed):
        self.name, self.beat, self.events = name, 60 / bpm, []
        self.n = round(sr * beats * self.beat)
        self.bpm = bpm
        self.layers = {"": np.zeros((self.n, 2), np.float32)}
        rng = np.random.default_rng(seed)
        # Early reflections share the pulse of the room. Diffuse tails wrap through zero.
        t = np.arange(round(sr * decay)) / sr
        ir = rng.normal(size=(len(t), 2)) * (np.exp(-6 * t / decay) * np.minimum(1, t * 55))[:, None]
        ir = neo.circular_filter(ir, 130, 2850)
        ir *= wet / np.sqrt((ir ** 2).sum(axis=0))
        for i, delay in enumerate((.037, .071, .16, .29)):
            ir[int(delay * sr), i % 2] += wet * (.8 - .14 * i)
        self.ir = ir

    def play(self, part, voice, at, pitch, beats, level, pan=0, attack=.008, bend=0):
        seconds = self.beat * beats
        if voice in modes:
            y = resonate(voice, pitch, seconds, bend)
        elif voice in textures:
            # Pitch here is playback speed. Negative rates pull air into the attack.
            raw = recording(voice)
            if voice in ("wind", "flame", "tube"):
                start = round((at % 4) * sr)
            else:
                start = max(0, np.argmax(abs(raw) > .16) - 480)
            y = neo.resample_rate(raw[start:start + round(seconds * sr * abs(pitch))], abs(pitch))
            y = neo.circular_filter(y, 95, 3200)
            y *= .06 / max(.001, np.sqrt(np.mean(y * y)))
            if pitch < 0:
                y = y[::-1]
        else:
            y = neo.make_note(neo.SAMPLES[voice], neo.METAS[voice], pitch, seconds, attack, .18)
        release = min(len(y) / sr * .28, .62)
        y *= neo.envelope(len(y), attack, release)
        if part not in self.layers:
            self.layers[part] = np.zeros_like(self.layers[""])
        neo.put_circular(self.layers[part], neo.pan_stereo(level * y, pan),
                         round(at * self.beat * sr) % self.n)
        self.events.append((part, at, voice, pitch, beats, level, pan, attack, bend))

    def export(self, part):
        (work / f"{self.name}.json").write_text(json.dumps(dict(
            bpm=self.bpm, frames=self.n, events=sorted(self.events, key=lambda e: e[1])
        )), encoding="utf8")
        for suffix, x in self.layers.items():
            if part is not None and suffix != part:
                continue
            tail = fftconvolve(x, self.ir, axes=0)
            x += tail[:self.n]
            x[:len(tail)-self.n] += tail[self.n:]
            x = neo.circular_filter(x, 41, 4600)
            x = neo.compressor(x, -19, 1.85)
            x *= neo.dbamp(-17 - meter.integrated_loudness(x))
            x = .76 * np.tanh(x / .76)
            x *= neo.dbamp(-17 - meter.integrated_loudness(x))
            filename = "music-" + ("biome-" if self.name in biomes else "") + self.name + suffix + ".ogg"
            # Bound writes as in audio_render.py for the Windows Vorbis stack.
            with sf.SoundFile(work / filename, "w", sr, 2, format="OGG", subtype="VORBIS",
                              compression_level=.38) as stream:
                for i in range(0, len(x), 4096):
                    stream.write(x[i:i+4096])
            y, rate = sf.read(work / filename, dtype="float32")
            if rate != sr or y.shape != x.shape or not 0 < abs(y).max() < 1:
                raise ValueError(filename)
            (bank / filename).write_bytes((work / filename).read_bytes())
            print(filename, flush=True)


near, chase, gate = "-near", "-chase", "-portal"
piano, choir, bass = "prepared_piano_A3", "choir_ah_A3", "bowed_contrabass_A1"


def menu():
    # The first complete statement waits until the doors part.
    r = Room("menu", 60, 60, 5.3, .32, 1201)
    p = r.play
    for t, note, length in [(0, 38, 7), (12, 34, 6), (17, 33, 4),
                            (24, 38, 6), (32, 39, 4), (36, 35, 4), (42, 31, 6), (50, 33, 4)]:
        p("", bass, t, note - 5, length, .47, -.1, .47)
        p("", "bow", t + .45, note - 4.92, length, .82, .22, 1.1, -.19)
    for t, line in [(0, [(1, 50), (3, 57), (4, 53)]), (8, [(0, 49), (1.5, 50)]),
                    (13, [(0, 57), (1, 58), (4, 53), (5, 52)]),
                    (23, [(0, 38), (3, 45), (4, 41)]), (31, [(0, 51), (2, 50), (3, 45)]),
                    (41, [(0, 50), (2, 57), (3, 53), (5.5, 52)]),
                    (50, [(0, 62), (1, 61), (4, 57)])]:
        for j, (off, note) in enumerate(line):
            p("", piano, t + off, note, 2.8, 1 - .13 * j, -.2)
            p("", "bronze", t + off + .04, note + 12, 3.7, .29, .35)
    for t, n, length in [(14, 53, 6), (25, 50, 3), (28, 51, 5),
                         (31, 57, 7), (39, 53, 6), (45, 52, 5), (50, 49, 6)]:
        p("", choir, t, n, length, .3, .15, 1.35)
    for t in (1, 23, 41):
        p("", "wind", t - 4, -.67, 4.2, .39, -.35, .9)
        p("", "skin", t, 33, 2.4, .98)
        p("", "ritual_bell_A4", t + .08, 45, 4.8, .65, -.23, .12)
    for t, note in ((7.5, 68), (19, 64), (34, 63), (48, 64), (55, 61)):
        p("", "glass", t, note, 2.7, .46, .39, .21, -.24)
    # The chain takes up slack under the incomplete call, then cuts out for the return.
    for j, t in enumerate((30, 31.5, 32.75, 34, 35, 35.75, 36.5, 37, 37.5, 38)):
        p("", "skin", t, 38 if j % 2 else 33, 1.12, .59 + .05 * j)
        p("", "bronze", t + .06, 57 if j % 2 else 56, .78, .33, -.24)
    return r


def ancient():
    r = Room("ancient", 96, 128, 3.4, .33, 4126)
    p = r.play
    # Keep the owner's opening pitches, durations and syncopation. Hollow out the answers.
    call = [(0, 62, .7), (1.5, 69, .4), (2, 65, .8), (3.25, 64, .48), (4, 62, 1.5)]
    for t, line in [(0, call), (8, [(1, 65, .45), (1.5, 69, .8), (3, 71, .65), (4, 67, 1.25)]),
                    (16, [(0, 62, .6), (1.5, 69, .38), (2, 71, .95), (5, 64, 1.2), (7, 61, .85)]),
                    (32, [(.5, 69, .6), (2, 74, .46), (2.5, 72, .42), (3, 69, .72), (4, 68, 1.65)]),
                    (40, [(0, 59, 1.1), (1.5, 62, .5), (2, 65, 1.4)]),
                    (48, call[:3]), (66, [(0, 56, .41), (.5, 60, .44), (1, 62, .7)]),
                    (72, [(0, 65, 2.25), (3, 64, .8), (4, 60, 1.7)]),
                    (80, [(0, 71, .7), (1.5, 69, .7), (2.5, 65, .6), (4, 64, 2.5)]),
                    (96, call), (108, [(0, 67, 1.2), (2, 72, .6), (3, 76, .75)]),
                    (112, [(0, 74, 1.9), (2.5, 71, .72), (4, 69, 1.5), (6, 64, .6), (7, 61, .8)])]:
        for j, (off, note, d) in enumerate(line):
            p("", "vibraphone_A4" if t in (0, 16, 96) else piano, t + off,
              note - (12 if 32 <= t < 96 else 0), d, .73 - .06 * j, -.17)
            p("", "bronze", t + off + .02, note - 12, d + 2, .64, .19)
    for i, root in enumerate([38, 34, 38, 37, 33, 35, 38, 32, 33, 36, 34, 37, 38, 31, 33, 37]):
        t = 8 * i
        if i not in (3, 7, 11, 15):
            p("", bass, t, root, 7.6, .77, 0, .21)
            p("", choir, t + 2, root + (19 if i % 2 else 18), 5.7, .43, .29, .81)
        p("", "stone", t + (5.5 if i % 2 else -.11), .47, 1.7, .36, -.4)
        p(near, "bow", t, root + 12, 6.82 if i % 2 else 7.6, .51, -.12, .48, .25)
        p(near, "bow", t + 1.4, root + 12.31, 6, .45, .21, .72, -.19)
        p(near, "stone", t + 5, -.68, 2.5, .47, .32, .37)
        if i % 4 != 3:
            p(near, "bow", t + 3.7, root + 13, 3.2, .33, -.31, .59, .47)
        for j, off in enumerate([0, 1.5, 3, 4, 5.5, 6.25, 7] if i % 4 != 3 else [0, 1.5, 3, 5, 6.5]):
            p(chase, "skin", t + off, root + (7 if j % 3 else 0), 1.05, .92 if j % 3 else 1.4)
            p(chase, "pizz_string_A3", t + off + .48, root + [12, 19, 13][j % 3], .33, .6, .25)
        # A running second tread crosses the original 3+3+2 figure.
        for j in range(16):
            if j in (5, 13) or (i % 4 == 3 and j > 11):
                continue
            p(chase, "skin", t + j / 2, root + (0, 12, 7, 12)[j % 4], .94, 1.54 if j % 2 else 1.96)
            if j % 4 == 0:
                p(chase, "bow", t + j / 2, root, 1.72, .53, -.1, .06, -.46)
        for j, note in enumerate([(57, 65, 64), (53, 62, 60), (62, 69, 65), (57, 64, 61)][i % 4]):
            p(gate, choir, t + [0, 3, 5][j], note - (12 if i % 4 in (1, 2) else 0), [3.2, 1.7, 2.6][j], (.75, .43, .56)[j], -.19, .24)
            p(gate, "bronze", t + [0, 3, 5][j], note - 12, 3.75, 1.06, .38)
    return r


def frost():
    # The fracture runs along a five-beat fault, then comes back across three.
    r = Room("frost", 72, 72, 4.6, .29, 923)
    p = r.play
    for t, note, length in [(0, 74, 4), (2.5, 73, 2), (5, 80, 3), (11, 69, 4),
                            (16, 62, 5), (18.5, 61, 3), (21, 68, 2), (22, 69, 2),
                            (28, 81, 4), (32, 77, 4), (36, 76, 2), (38, 74, 2),
                            (44, 73, 5), (49, 67, 3), (53, 68, 3), (56, 74, 4),
                            (58.5, 73, 2), (61, 80, 3), (64, 81, 4), (67, 77, 3)]:
        p("", "glass", t, note + 12, length, 1.13, -.32, .011, -.28)
        p("", "glass", t + .38, note - .16, length, .8, .44, .07, .18)
    for i, n in enumerate([38, 37, 33, 39, 41, 37, 32, 38, 33]):
        t = 8 * i
        if i not in (1, 5):
            p("", "bow", t + .1, n, 6.3, .28, 0, 1.4, -.36)
        p("", "split", t + (4.93 if i % 2 else -.08), .57 + .11 * (i % 4), 1.7, .34, (-1)**i * .48)
        p(near, "slide", t + .17, -.38, 4.65, .67, -.26, .64)
        for shift in (0, .21):
            p(near, "bow", t + 2 * shift, n + 24 + shift, 4.8, .33, shift * 3 - .3, .84, -.35)
        p(near, "glass", t + 5.24, n + 31.12, 3.2, .47, .33)
        for j, off in enumerate([0, .75, 1.5, 2, 3.5, 4, 5, 5.75, 6.5, 7] if i % 3 != 2 else
                                [0, 1, 2.5, 3, 4, 4.5, 5, 6.5]):
            p(chase, "glass", t + off, n + (36, 31, 25, 24)[j % 4], .73, 1.18, (-1)**j * .24)
            if j % 3 == 0:
                p(chase, "split", t + off, .49 + j * .055, .42, .35, .17)
                p(chase, "skin", t + off, n + 7, .71, .72)
        for j in range(12):
            if i % 3 == 2 and j in (6, 7):
                continue
            p(chase, "skin", t + j * 2 / 3, n + (0, 7, 12)[j % 3], .8, 1.55)
            p(chase, "glass", t + j * 2 / 3 + .31, n + (19 if j % 3 else 24), .39, .65, -.22)
        for j, note in enumerate([(62, 69, 65), (61, 64, 69), (57, 64, 68)][i % 3]):
            p(gate, "glass", t + (0, 2.5, 5)[j], note + (12 if j == 1 else 0), 4, 1.1 - j * .2, -.21)
            p(gate, "string_ensemble_A3", t + (0, 2.5, 5)[j], note - 12, (3.4, 2.1, 1.25)[j], .41 if i % 3 else .21, .22, .48)
    return r


def molten():
    # Five strokes of the press. The bellows move half as often, out of phase.
    r = Room("molten", 120, 100, 1.65, .24, 710)
    p = r.play
    for i, root in enumerate([29, 30, 29, 35, 32, 30, 29, 28, 35, 30]):
        t = 10 * i
        p("", "bow", t + 1.6, root + 7, 7.8, .19, -.12, 1.21, -.48)
        if i not in (3, 7):
            p("", "flame", t - 3.7, -.68, 4, .7, .29, .53)
            p("", "bow", t - 3.25, root + 12, 6.3, .39, 0, .96, -.81)
        for j, off in enumerate([(0, 3, 5.5), (0, 1, 6.5), (0, 3), (5, 7.5)][i % 4]):
            note = root + (12, 19, 15)[j]
            p("", "anvil", t + off, note + 12, 3.8, 1.04 - .16 * j, -.22)
            p("", "anvil", t + off + .037, note + 24.16, 1.86, .82 - .17 * j, .36)
            p("", "muted_brass_A3", t + off + .04, note, 1.7, .61, .2, .09)
        p(near, "flame", t + .4, .59, 5.5, .52, -.37, .58)
        for off in (0, 5):
            p(near, "bow", t + off, root + 12.39, 4.7, .67, 0, .37, .62)
            p(near, "muted_brass_A3", t + off + .64, root + 18, 3.52, .51, .26, .74)
        for j, off in enumerate([0, .75, 1.5, 2, 3, 3.5, 4.5, 5, 6.5, 7, 8, 8.5, 9.5]):
            if i in (2, 5, 9) and 3 <= off < 5:
                continue
            if off in (0, 1.5, 5, 8):
                p(chase, "anvil", t + off, root + (24 if j % 2 else 30), 1.86, 1.78, -.22)
            p(chase, "skin", t + off, root + [0, 12, 7][j % 3], .83, .79)
            p(chase, "picked_bass_A2", t + off + .05, root + [12, 13, 19][j % 3], .49, .62, .21)
            if off in (2, 7, 9.5):
                p(chase, "muted_brass_A3", t + off, root + 24, .62, .69, .26)
        for j in range(10):
            p(chase, "bow", t + j, root + (0, 7, 0, 12, 1)[j % 5], .87, .52, -.12, .05, -.37)
            p(chase, "skin", t + j + .5, root + 7, .76, 1.37 if j % 5 in (1, 4) else .83)
        for j, note in enumerate([(53, 60, 56, 55), (54, 61, 60, 53), (53, 56, 60, 64)][i % 3]):
            at = t + (0, 3, 5, 7.5)[j]
            p(gate, "muted_brass_A3", at, note, (2.4, 1.3, 2.4, .9)[j], .84 - .11 * j, .26, .23)
            p(gate, "bronze", at + .08, note + 12, 2.9, .78 if j % 2 == 0 else .43, -.24)
    return r


def backrooms():
    # A failing 60 Hz circuit, then the same corridor a quarter beat shorter.
    r = Room("backrooms", 90, 96, .78, .14, 311)
    p = r.play
    for i, shift in enumerate([0, 0, -.3, 0, 1, 1, 0, -1, 0, .4, 0, 0]):
        t = i * 8
        line = 34.506 + shift
        if i in (3, 7, 11):
            p("", "tube", t + 3.25, -.58, 2.51, .17, -.27, .36)
            p("", "mains", t + 4.25, line + 24.18, 2.13, .17, .31, .04, -1.21)
        if i in (1, 3, 5, 7, 9, 11):
            p("", "mains", t + 5.75, line + 19.07, 2.14, .087, .17, .2)
        if i == 7:
            p("", piano, t + 1.25, 46.5, 1.6, .27, .36)
        if i != 7:
            length = [7.7, 5.75, 7.5, 3][i % 4]
            p("", "mains", t, line, length, .59, -.18, .06, .06)
            p("", "mains", t + .27, line + .19, length, .44, .23, .22, -.14)
            p("", "tube", t + .16, .92, length, .14, .42, .11)
        for j, off in enumerate([(1, 2.75, 3.5), (1, 2.75), (1, 2.5, 3.25, 6), ()][i % 4]):
            note = (58.5, 65.5, 61.5, 60.5)[j] - (12 if 4 <= i < 8 else 0)
            p("", piano, t + off, note, .88 if j < 2 else 1.9, .79, -.16)
            p("", piano, t + off + .21, note - .36, .54, .36, .42)
        for off in (0, 3.75):
            p(near, "mains", t + off, line + 12.46, 3.57, .68, .13, .55, -.47)
            p(near, "tube", t + off + 1, -.73, 2.44, .46, -.32, .4)
        # Relay and piano go out of sync every second circuit.
        for j in range(16):
            if j in ((4, 9, 14) if i % 2 else (3, 10, 11, 15)):
                continue
            at = t + j / 2
            p(chase, "mains", at, line + (12, 19, 12, 13)[j % 4], .38, .61, .08, .013)
            if j % 3 == 0:
                p(chase, piano, at + (i % 3) * .125, line + 24, .31, .68, -.23)
        for j in range(16):
            p(chase, "mains", t + j * .5, line + (0, 7, 0, 1)[j % 4], .47, .7, -.09, .02, -.7)
            if j % 4 in (0, 3):
                p(chase, "skin", t + j * .5 + .015, line + 5, .78, 1.14)
        for j, note in enumerate([(58.5, 65.5, 61.5, 60.5), (58.5, 60.5, 65.5, 64.5)][i % 2]):
            p(gate, "small_organ_A3", t + j * 2, note, (2.2, 1.77, 1.36, 1.62)[j], .62 - .08 * j, .23, .27)
            p(gate, piano, t + j * 2 + .18, note + (12 if i % 2 else 0), 1.5, .58, -.24)
        p(gate, "mains", t + 4, line + 12, 4.15, .15, -.36, .31, .21)
    return r



def grim():
    # The organ stops two bars before the choir. The answering vault keeps counting.
    r = Room("grim", 90, 96, 5.6, .34, 225)
    p = r.play
    for i, note in enumerate([40, 40, 41, 35, 40, 39, 34, 35, 40, 43, 41, 35]):
        t = i * 8
        if i not in (3, 7, 11):
            p("", "small_organ_A3", t, note - 5, 7.5, .78, -.1, .25)
            p("", "small_organ_A3", t + 1, note + 2.13, 5.5, .42, .16, .74)
        for j, pitch in enumerate([(64, 63), (59, 53), (60, 59), (53, 52)][i % 4]):
            at = t + (1 if i % 2 else 0) + j * 3.5
            p("", choir, at, pitch + (0 if 4 <= i < 8 else 7), 3.1, .63, .23, .6)
            if j == 0:
                p("", "bronze", at + .14, pitch - 24, 5.7, .52, -.36)
        p(near, choir, t, note + 19.17, 6.6, .52, -.21, 1.47)
        p(near, "bow", t + .8, note + 18, 6, .46, .3, .97, 1.04)
        for j in range(8):
            p(chase, "skin", t + j, note - 5, 1.3, 1.7 if j % 3 else 2.2)
            p(chase, "small_organ_A3", t + j + .43, note + (7, 12, 13)[j % 3], .43, .44, -.14)
            if j % 2 == 0:
                p(chase, "bronze", t + j + .73, note + 7, .92, .76, .26)
        p(gate, "small_organ_A3", t, note + 12, 5.5, .52, .2, .31)
        for j, pitch in enumerate([(64, 71, 67), (66, 67, 64), (60, 64, 71)][i % 3]):
            p(gate, choir, t + (0, 2, 4.5)[j], pitch, 3, .69, -.22, .34)
    return r


def verdant():
    # Roots knot in six. A seed pod lands one pulse early on each return.
    r = Room("verdant", 108, 72, 1.42, .29, 616)
    p = r.play
    for i, root in enumerate([48, 48, 49, 43, 48, 54, 55, 49, 48, 48, 46, 43]):
        t = 6 * i
        for j, interval in enumerate([(12, 19, 13, 12), (19, 18, 12), (24, 23), (7,)][i % 4]):
            at = t + (0, 1.66, 2, 4.5)[j]
            p("", "harp_A4", at, root + interval, 1.89, .84 - .11 * j, (-1)**j * .32)
            p("", "glass", at + .09, root + interval + .14, 1.4, .39, .27)
        if i % 4 != 3:
            p("", "wood_flute_A4", t + 2.4, root + 11.84, 3.3, .32, -.19, .62)
        p("", "wind", t + 4.7 - (i % 3) * .5, -.77, 1.38, .31, -.35, .22)
        p(near, "wood_flute_A4", t, root + 6.71, 4.8, .43, .22, .86)
        p(near, "bow", t + .67, root - .22, 4.9, .43, -.14, 1.1, .64)
        for j in range(12):
            if i % 4 == 3 and j in (7, 8, 9):
                continue
            at = t + j / 2
            p(chase, "pizz_string_A3", at, root + (0, 7, 1, 12, 7)[j % 5], .38, .57, (-1)**j * .18)
            p(chase, "skin", at + .06, root - (12 if j % 3 == 0 else 5), .9, 1.73 if j % 3 == 0 else .94)
        for j, step in enumerate((0, 7, 15, 14) if i % 2 else (7, 12, 19, 18)):
            p(gate, "harp_A4", t + (0, 1, 1.5, 3.5)[j], root + step, 2.5, .71, -.24)
        p(gate, "wood_flute_A4", t + 2, root + 19, 3.5, .44, .24, .41)
    return r


def ash():
    # A funeral march missing its downbeat. Breath closes on the dry reed.
    r = Room("ash", 84, 70, 2.32, .16, 875)
    p = r.play
    for i, pitch in enumerate([58, 57, 52, 58, 59, 52, 51, 46, 52, 55, 58, 57, 52, 51]):
        t = 5 * i
        p("", "wind", t - .65, .48, 3.9, .32, -.28, .49)
        if i not in (3, 8, 13):
            p("", "dark_reed_A3", t + .76, pitch, 2.74, .74, -.19, .19)
            p("", "bow", t + .83, pitch + .19, 2.3, .41, .19, .42, -.53)
        if i % 2 == 0:
            p("", "bronze", t + 3.74, 46, 3.6, .35, .26)
        p(near, "wind", t, -.55, 4.3, .48, .2, .38)
        p(near, bass, t + .54, 34 + i % 2, 3.39, .65, -.22, .56)
        for j, off in enumerate((0, .5, 1.5, 2.25, 2.5, 3, 4, 4.5)):
            p(chase, "skin", t + off, (34, 41, 46, 35)[j % 4], 1.04, 1.82 - .32 * (j % 3))
            if j % 2:
                p(chase, "dark_reed_A3", t + off, pitch - 12, .47, .52, .19, .05)
            else:
                p(chase, "stone", t + off + .11, .73, .57, .4, -.24)
        p(gate, choir, t + .5, (58, 65, 61, 60)[i % 4], 4.1, .58, .12, .68)
        p(gate, "bronze", t + 2.25, pitch + 12, 3, .47, -.32)
    return r


def iron():
    # Nine teeth on the wheel. The counterweight slips at the seventh.
    r = Room("iron", 120, 108, .89, .2, 408)
    p = r.play
    for i, n in enumerate([42, 42, 43, 41, 36, 35, 36, 41, 42, 42, 48, 43]):
        t = 9 * i
        for j, off in enumerate([(0, 2, 6.5), (0, 2, 6.25, 7.75), (0, 4, 6), (2, 6.5)][i % 4]):
            p("", "anvil", t + off, n + (31, 38, 34, 33)[j], 3.1, .7 - .09 * j, (-1)**j * .3)
            p("", "clav_A4", t + off + .12, n + 29, .81, .44, -.16)
        p("", "mains", t + 2.1, n - 7, 6.72, .34, -.14, .78, -1.34)
        p(near, "mains", t, n, 7.8, .44, .17, .85, .76)
        p(near, "bow", t + 1.2, n + 12.64, 6.5, .48, -.21, 1.02, -.51)
        for j in range(18):
            if j in (5, 13, 16):
                continue
            at = t + j / 2
            p(chase, "skin", at, n + (0, 7, -5)[j % 3], .73, 1.38)
            p(chase, "clav_A4", at + .08, n + (0, 1, 12, 7)[j % 4], .31, .41, -.24)
            if j % 4 == 0:
                p(chase, "anvil", at, n + 12, 1.59, .88, .21)
        for j, interval in enumerate((12, 19, 15, 14)):
            p(gate, "bronze", t + j * 2, n + interval, 3.7, .76, .26)
            p(gate, "muted_brass_A3", t + j * 2 + .2, n + interval - 12, 1.6, .5, -.21, .13)
    return r



def obsidian():
    # A reflected note arrives first. Two faces of the same blade move apart.
    r = Room("obsidian", 108, 90, 2.15, .21, 558)
    p = r.play
    for i, n in enumerate([49, 50, 56, 55, 49, 43, 44, 43, 49, 50, 56, 55, 54, 50, 48]):
        t = i * 6
        for j, off in enumerate([(0, 1.5, 2), (1, 2.5, 3.5), (0, 4), (2,)][i % 4]):
            v = (0, 6, 5)[j] * (-1 if 4 <= i < 8 else 1)
            p("", "glass", t + off - .34, 86 - v, 1.24, .32, .42, .21, -.29)
            p("", "harpsichord_A4", t + off, n + v + 12, .73, .67, -.28)
        if i % 3 != 1:
            p("", "bow", t + 1.36, n + 18.15, 4.2, .32, .31, .41, -.6)
        p(near, "bow", t, n + 6.2, 5.6, .47, .18, .76, -.51)
        p(near, "bow", t + .81, n + 5.54, 4, .43, -.2, 1.06, .52)
        for j in range(12):
            at = t + .5 * j
            p(chase, "skin", at, n - (12 if j % 2 == 0 else 6), .91, 1.69 if j % 4 == 0 else 1.14)
            if j not in (3, 9):
                p(chase, "harpsichord_A4", at + .22, n + (6, 5, 0, 1)[j % 4], .28, .39, (-1)**j * .21)
        for j, step in enumerate((0, 7, 15) if i % 2 else (12, 7, 2)):
            p(gate, "glass", t + (0, 2, 3.5)[j], n + step, 3.7, .91, .33)
        p(gate, "string_ensemble_A3", t + .5, n + 7, 4.6, .59, -.26, .32)
    return r


def sunken():
    # Two swells of different length pass beneath one another. The surface is above us.
    r = Room("sunken", 80, 72, 4.71, .36, 118)
    p = r.play
    for i, n in enumerate([31, 31, 36, 32, 38, 36, 31, 30, 31]):
        t = i * 8
        p("", "bow", t - 1, n, 7.4, .53, -.08, 1.59, .52)
        p("", "mains", t + 1.4, n + 12.21, 5.7, .31, .22, .94, -.31)
        for j, step in enumerate([(19, 20), (26, 24), (19,)][i % 3]):
            at = t + (1, 4.75)[j]
            p("", "ocarina_A4", at, n + step, 2.32, .46, -.27, .46)
            p("", "glass", at + .62, n + step - .36, 1.84, .4, .35, .09, -.7)
        p(near, "ocarina_A4", t + .29, n + 12.47, 6.1, .59, .29, 1.08)
        p(near, "bow", t + 1, n + 13, 5.8, .49, -.11, 1.36, -1.14)
        for j in range(12):
            at = t + j * 2 / 3
            p(chase, "skin", at, n + (12, 7, 5)[j % 3], 1.29, 1.67 if j % 3 else 2)
            if j % 3 != 1:
                p(chase, "glass", at + .28, n + (19 if j % 2 else 24), .83, .82, -.16, .011, -1.32)
        for j, step in enumerate((19, 26, 22, 21)):
            p(gate, "harp_A4", t + j * 1.75, n + step, 2.6, .7, -.28)
        p(gate, choir, t + 2, n + 31, 5.6, .43, .3, .86)
    # Attenuate the air above the submerged instruments, except at the exit.
    for part in ("", near, chase):
        r.layers[part] = neo.circular_filter(r.layers[part], lp=690)
    return r


def fungal():
    # Four voices pass the same infection around a ring of seven eighths.
    r = Room("fungal", 120, 84, 1.87, .21, 991)
    p = r.play
    for i, n in enumerate([51, 52, 58, 51, 47, 46, 45, 46, 51, 58, 52, 50]):
        t = i * 7
        for j, off in enumerate([(0, 1, 2.5, 4), (1, 2.5, 4), (2.5, 4), (4, 5.5, 6)][i % 4]):
            pitch = n + (0, 1, 7, 6)[j]
            p("", "pizz_string_A3", t + off, pitch, .64, .53, -.28)
            p("", "spore", t + off + .12, pitch, 1.48, .87, .32, .048, 1.56)
        p("", "spore", t + 5.17, n - 12, 2.84, .29, .07, .22, .46)
        p("", "bow", t + 1.21, n - 5.2, 5.92, .14, .08, 1.17, .71)
        if i % 4 != 2:
            p("", "spore", t + 4.6, n + 12, 3.7, .58, -.24, .24, -1.12)
        p(near, "bow", t, n + .41, 5.8, .43, .21, 1.03, -.61)
        for j in range(3):
            p(near, "spore", t + 1 + .88 * j, n + 1, 3.4, .44, -.27, .29, 1.4)
        for j in range(14):
            at = t + j * .5
            if j % 7 in (0, 2, 4, 5):
                p(chase, "skin", at, n - 12, 1.12, 1.79)
            p(chase, "spore", at + .06, n + (0, 7, -5)[j % 3], .67, .93, (-1)**j * .19, .013, -.73)
        for j, step in enumerate((0, 7, 15, 14)):
            p(gate, "spore", t + (0, 1, 3.5, 5)[j], n + step, 2.88, .83, .24, .08, -.14)
        p(gate, "wood_flute_A4", t + 1.5, n + 12, 4.4, .42, -.26, .36)
    return r



def picker():
    # A needle finds three stops on the dial before the weight drops.
    r = Room("biome-select", 90, 72, 2.6, .29, 258)
    p = r.play
    for i, n in enumerate((38, 34, 33, 37, 38, 39, 35, 33, 38, 31, 33, 37)):
        t = 6 * i
        p("", "bow", t, n, 5, .39, -.13, .77, .26)
        for j, note in enumerate([(62, 69, 65, 64), (62, 60, 57), (53, 52), (49,)][i % 4]):
            at = t + (0, 1.5, 2, 4)[j]
            p("", "harp_A4", at, note, 2, .84, .27)
            p("", "bronze", at + .1, note - 12.11, 3, .53, -.21)
        if i in (2, 4, 5, 8, 9):
            p("", choir, t + 1, n + 19, 4.6, .41, -.17, .85)
    return r


def hall():
    # A second procession answers the first from a gallery one floor down.
    r = Room("hall", 72, 64, 4.8, .38, 334)
    p = r.play
    for i, n in enumerate((38, 35, 34, 33, 38, 41, 34, 37)):
        t = 8 * i
        if i != 3:
            p("", "small_organ_A3", t, n, 7.6, .58, -.16, .84)
        for j, note in enumerate([(50, 57, 53, 52), (50, 48, 47), (46, 53, 58), (57, 49)][i % 4]):
            at = t + (0, 2.5, 4, 5.75)[j]
            p("", choir, at, note, 2.65, .55, .19, .41)
            p("", "bronze", at + 1, note + (12 if i >= 4 else 0), 3.78, .44, -.32)
        if i % 2 == 0:
            p("", "stone", t + 7.3, -.5, 1.25, .47, -.3, .17)
    return r


def descent():
    # Two overlapping registers trade octaves. There is no cadence to wait for.
    r = Room("descent", 80, 48, 3.4, .29, 764)
    p = r.play
    for i, note in enumerate((62, 57, 53, 52, 50, 45, 41, 40)):
        t = i * 6
        p("", "bow", t - 1, note, 8.1, .41 + .1 * (i % 2), -.16, 1.22, -.84)
        p("", "bow", t + 1, note + (12 if i > 3 else -12), 6.9, .37, .18, 1.11, -.87)
        p("", "stone", t + 2.8, -.54, 2.5, .31, -.24, .54)
        p("", "bronze", t, note, 4.1, .48, .28, .06)
    return r


def pause():
    # Only the after-image of the call moves in the frozen room.
    r = Room("pause", 60, 28, 5.9, .41, 170)
    p = r.play
    for t, note in [(0, 62), (3, 69), (5, 65), (9, 64), (14, 50), (18, 57), (21, 53), (25, 52)]:
        p("", "glass", t, note, 4.6, .64, -.21, .31, -.23)
        p("", piano, t + .37, note - 12, 2.7, .42, .22, .24)
    for t, n in ((-1, 38), (7, 37), (13, 34), (21, 33)):
        p("", "bow", t, n, 8.1, .27, 0, 1.36, .28)
    return r


def defeat():
    # No low pulse before full red. Only the distant tail will loop under the panel.
    r = Room("lose", 60, 36, 3.8, .27, 975)
    p = r.play
    p("", "wind", 0, -.58, 2.69, .64, .21, .39)
    p("", "bow", 0, 50, 2.69, .6, -.13, .27, -10)
    for t, n in ((.11, 62), (.81, 69), (1.22, 65), (1.94, 64)):
        p("", piano, t, n, .72, .45, -.2)
    p("", "skin", 2.7, 34, 2.49, 2.12)
    p("", "bronze", 2.7, 38, 4.35, .95, .12)
    p("", "stone", 2.7, .37, 1.32, .83, -.16)
    for t, n in ((9, 50), (16, 45), (23, 41), (27, 40)):
        p("", "bow", t, n, 4.1, .014, 0, 1.2, -.21)
    return r


def victory():
    # The minor third finally opens. The lowest instrument leaves before the return.
    r = Room("win", 80, 48, 4.4, .33, 469)
    p = r.play
    for i, n in enumerate((38, 34, 31, 33, 38, 43, 45, 38)):
        t = 6 * i
        if i < 6:
            p("", bass, t, n, 5.6, .46, 0, .47)
        for j, pitch in enumerate([(62, 69, 65, 64), (62, 60, 57), (55, 62, 64), (61, 64),
                                   (62, 69, 66, 64), (67, 71, 74), (73, 69), (66, 64, 62)][i]):
            at = t + (0, 2, 3, 4.5)[j]
            p("", "small_piano_A4", at, pitch, 2.84, .73 - j * .08, -.19)
            p("", "harp_A4", at + .11, pitch - 12, 2.7, .39, .28)
        p("", "string_ensemble_A3", t + .7, n + 19, 4.96, .43, .12, .72)
    return r


biomes = {fn.__name__: fn for fn in (ancient, frost, molten, backrooms, grim, verdant, ash,
                                    iron, obsidian, sunken, fungal)}
cues = {**biomes, "menu": menu, "biome-select": picker, "hall": hall, "descent": descent,
        "pause": pause, "lose": defeat, "win": victory}
for name in sys.argv[3:] or cues:
    cue, _, part = name.partition(":")
    if part not in ("", "bed", "near", "chase", "portal"):
        raise ValueError(name)
    cues[cue]().export({"": None, "bed": ""}.get(part, "-" + part))
