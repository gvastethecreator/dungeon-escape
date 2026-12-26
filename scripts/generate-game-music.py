"""Render the original 16-bar score for the menu, campaign and open gates."""
import argparse
from functools import lru_cache

import numpy as np

from audio_render import BANK, SR, TAU, export

# Scale steps relative to the tonic. A shared cell ties the two versions of each
# floor together. The bass plan lasts eight bars with a second ending on return.
MODES = {
    "dorian": (0, 2, 3, 5, 7, 9, 10), "phrygian": (0, 1, 3, 5, 7, 8, 10),
    "aeolian": (0, 2, 3, 5, 7, 8, 10), "ionian": (0, 2, 4, 5, 7, 9, 11),
    "lydian": (0, 2, 4, 6, 7, 9, 11), "mixolydian": (0, 2, 4, 5, 7, 9, 10),
}
# Filename, cue id, MIDI tonic, mode, BPM, eighths/bar, solo, call, bass degrees
SCORES = [
    ("menu", "threshold_ember", 62, "dorian", 72, 6, "piano", (0,3,2,1,4), (0,3,2,-1,0,5,3,4)),
    ("hall", "names_in_stone", 57, "aeolian", 56, 8, "piano", (4,2,3,0,-1), (0,2,5,3,0,-1,3,4)),
    ("biome-select", "choose_the_descent", 64, "dorian", 76, 10, "glass", (0,1,5,4,2), (0,-1,3,4,0,2,5,-1)),
    ("win", "open_air", 67, "ionian", 84, 8, "flute", (2,4,7,8,4), (0,3,5,4,2,3,4,0)),
    ("lose", "last_wick", 62, "aeolian", 54, 6, "piano", (4,3,0,-1,-3), (0,5,3,0,-1,-2,3,4)),
    ("ancient", None, 62, "phrygian", 62, 10, "reed", (1,0,4,2,-1), (0,1,0,-2,3,2,1,-1)),
    ("molten", None, 64, "phrygian", 70, 8, "wire", (0,-1,1,4,3), (0,-1,1,0,3,1,-2,1)),
    ("frost", None, 66, "dorian", 58, 6, "flute", (7,4,1,2,5), (0,3,2,5,0,-1,4,3)),
    ("grim", None, 60, "aeolian", 64, 6, "reed", (2,-1,0,4,3), (0,5,-1,0,3,2,-2,-1)),
    ("verdant", None, 67, "dorian", 68, 6, "flute", (0,2,5,7,4), (0,2,3,5,2,4,3,0)),
    ("ash", None, 58, "aeolian", 60, 8, "piano", (4,1,0,2,-2), (0,2,0,3,5,-1,-2,4)),
    ("iron", None, 62, "mixolydian", 72, 8, "wire", (0,4,3,6,2), (0,-1,3,0,-1,2,3,4)),
    ("obsidian", None, 68, "lydian", 66, 10, "glass", (3,4,0,6,5), (0,1,2,4,-2,1,4,0)),
    ("sunken", None, 64, "dorian", 58, 12, "reed", (4,0,-1,2,1), (0,-1,0,3,5,2,4,-1)),
    ("fungal", None, 66, "aeolian", 64, 7, "glass", (0,3,1,5,2), (0,3,-2,0,4,2,3,-1)),
    ("backrooms", None, 60, "mixolydian", 70, 8, "wire", (4,6,4,1,0), (0,0,-1,3,0,-1,1,4)),
]


@lru_cache(maxsize=128)
def voice(midi, timbre, length):
    hz = 440 * 2**((midi-69)/12)
    t = np.arange(length, dtype=np.float32) / SR
    phase = TAU*hz*t
    attack = .004
    if timbre in ("piano", "wire", "glass"):
        overtone = {"piano": 2.004, "wire": 3.02, "glass": 4.015}[timbre]
        x = np.sin(phase) + .35*np.sin(phase*overtone)*np.exp(-t*6)
        x += .12*np.sin(phase*1.004) + .17*np.sin(phase*5.07)*np.exp(-t*18)
        x *= np.exp(-t*(1.65 if timbre == "glass" else 2.8))
    elif timbre == "drum":
        x = np.sin(phase + 19*(1-np.exp(-t*42)))*np.exp(-t*15)
        x += .24*np.sin(phase*6.31)*np.exp(-t*60)
    elif timbre == "bass":
        x = (np.sin(phase) + .35*np.sin(2*phase) + .14*np.sin(3*phase))*np.exp(-t*1.2)
        attack = .014
    elif timbre == "bow":
        x = (.47*np.sin(.998*phase) + .48*np.sin(1.002*phase) + .11*np.sin(phase*2))
        attack = .21
    else:
        phase += .16*np.sin(t*30)*np.minimum(1, t*3)
        x = np.sin(phase) + .18*np.sin(phase*2)
        x += (.28 if timbre == "reed" else .045)*np.sin(phase*3)
        attack = .043 if timbre == "reed" else .072
    fade = np.minimum(1, (length/SR-t)/min(length/SR*.38, .32))
    return x * (1-np.exp(-t/attack)) * fade**2


def arrange(score, gate):
    name, _, tonic, mode, tempo, meter, lead, cell, bass = score
    step = 30*SR/(tempo + 16*gate)
    mix = np.zeros((round(16*meter*step), 2), dtype=np.float32)

    def note(at, duration, degree, instrument, level, pan=0):
        octaves, index = divmod(degree, 7)
        midi = tonic + 12*octaves + MODES[mode][index]
        signal = voice(midi, instrument, round(duration*step))
        start = round(at*step) % len(mix)
        # Wrap release tails onto the start for an uninterrupted loop.
        count = min(len(mix)-start, len(signal))
        for channel, gain in enumerate((1-pan, 1+pan)):
            mix[start:start+count, channel] += signal[:count]*(level*gain)
            if count < len(signal):
                mix[:len(signal)-count, channel] += signal[count:]*(level*gain)

    for bar in range(16):
        at = bar*meter
        root = bass[bar%8] if bar != 15 else 0
        bridge = 8 <= bar < 12
        # Keep a pedal under the last phrase. Moving upper voices carry the harmony.
        note(at, meter*.94, root-14, "bass", .43)
        for offset, pan in [(2, -.32), (4, .32)]:
            degree = (root+offset+3) % 7 - 3
            note(at+.1, meter+1, degree-7, "bow", .155, pan)
        if bar % 4 != 3:
            # Call, reply, variation, then a bar of space for the room and footsteps.
            phrase = (cell[:3], cell[3:], (cell[1], cell[3], cell[2]))[bar%4]
            for i, degree in enumerate(phrase):
                beat = (0, 1 if meter == 7 else 2, meter*.6)[i]
                if bar%4 == 1:
                    beat += 1
                if bridge:
                    degree = 4-degree
                elif bar == 14:
                    degree = (cell[2], 1, 0)[i]
                note(at+beat, 2.8 if i == len(phrase)-1 else 1.9, degree,
                     "glass" if bridge else lead, (.37, .25, .32)[i], -.14)
        if bar in (3, 7, 11, 15):
            note(at+1, 3, root-3, "piano", .21, .38)
            note(at+3, 3, 1 if bar != 15 else 0, "glass", .14, .25)
        if name not in ("lose", "hall"):
            note(at, .8, -14, "drum", .26 if gate else .15)
            for i in range(1, meter, 1 if gate else 2):
                if (bar%4 == 3 and i > meter-3) or (not gate and i == 3):
                    continue
                degree = root-7 + (0, 4, 2, 7)[(i+bar)%4]
                note(at+i+.025, 1.6, degree, "wire" if lead == "glass" else "piano",
                     .18 if gate else .115, .28)
        if gate:
            note(at+meter//2, .75, -14, "drum", .23)
            note(at+meter-1.5, 1.35, root-10, "bass", .26)
            if bar%2:
                note(at+.5, 2, cell[2]+7, "glass", .12, .36)
    # Reflections cross the stereo field. All delay taps respect the loop boundary.
    dry = mix.copy()
    for delay, gain in [(.035, .14), (.087, .09), (.178, .065), (.302, .04), (.461, .03)]:
        mix += np.roll(dry[:, ::-1], round(delay*SR), axis=0)*gain
    return mix


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cue", action="append", help="Render specific cue IDs only.")
    args = parser.parse_args()
    cues = {}
    for score in SCORES:
        name, screen = score[:2]
        if screen:
            cues[screen] = (name, score, False)
        else:
            cues[name+"_explore"] = ("biome-"+name, score, False)
            cues[name+"_portal"] = ("biome-"+name+"-portal", score, True)
    for cue in args.cue or cues:
        file, score, gate = cues[cue]
        export(BANK / f"music-{file}.ogg", arrange(score, gate), -16, loop=True)


if __name__ == "__main__":
    main()
