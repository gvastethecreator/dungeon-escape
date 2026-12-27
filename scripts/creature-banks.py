"""Render compact biome performances from the approved Ancient banks and game Foley."""
from pathlib import Path
import json
import subprocess
import numpy as np
import pyloudnorm as pyln
import scipy.signal as signal
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "public/assets/audio/dungeon"
RATE = 48000
KINDS = ("carrion goblin ghost ratling husk imp zombie-orc spider bone-slime "
         "white-eyed-shadow carrion-stalker").split()
# Speed, throat resonance (Hz), material weight, two alternating contacts.
MATERIALS = {
    "molten": (.89, 320, .32, "hurt-fire", "torch-crackle"),
    "frost": (1.13, 1310, .27, "ice-tick", "step-ice-b"),
    "grim": (.82, 485, .18, "hurt-breath", "step-stone-b"),
    "verdant": (1.05, 730, .27, "step-moss-a", "step-moss-b"),
    "ash": (.94, 980, .33, "step-sand-b", "torch-crackle"),
    "iron": (.87, 630, .34, "pursuer-chain", "step-metal-b"),
    "obsidian": (.78, 1090, .22, "ice-break", "hurt-claw"),
    "sunken": (.91, 360, .35, "step-water-a", "hurt-flood"),
    "fungal": (1.08, 545, .36, "hurt-slime", "hurt-toxin"),
    "backrooms": (1.02, 870, .24, "step-carpet-a", "ui-toggle"),
}
# Anatomical exceptions to the roster. Keep the original kind as a quieter
# second register where the appearance departs from its Ancient counterpart.
CAST = {
    "frost": {"carrion":"carrion-stalker", "goblin":"spider", "ghost":"bone-slime",
              "husk":"imp", "bone-slime":"spider", "ratling":"imp"},
    "grim": {"ratling":"imp","imp":"carrion-stalker"},
    "verdant": {"carrion":"bone-slime","ratling":"goblin","zombie-orc":"carrion-stalker"},
    "ash": {"ratling":"imp","goblin":"white-eyed-shadow"},
    "iron": {"husk":"zombie-orc","imp":"ghost"},
    "sunken": {"ratling":"goblin","husk":"bone-slime"},
    "fungal": {"ratling":"imp","bone-slime":"husk"},
    "backrooms": {"carrion":"husk","ratling":"spider","ghost":"white-eyed-shadow",
                  "carrion-stalker":"zombie-orc"},
}
TARGET = [-23.3, -21, -22, -19.6, -21, -21.2, -23.5]
# Per-performance trim in dB for transient overshoot measured after Opus.
HEADROOM = {
    ("molten-imp",16):4, ("grim-ratling",16):4, ("frost-bone-slime",9):2.7,
    ("verdant-carrion",5):2.5, ("ash-imp",16):2.5, ("ash-spider",14):2.1,
    ("iron-ghost",13):2.1, ("iron-imp",13):3, ("obsidian-ghost",12):2.4,
    ("fungal-goblin",15):2.1, ("fungal-bone-slime",15):2.1,
}


def read(name):
    x, rate = sf.read(AUDIO / (name + ".opus"), always_2d=True)
    assert rate == RATE
    return x.mean(axis=1)


def trim(x):
    q = np.flatnonzero(abs(x) > .018 * abs(x).max())
    return x[max(0, q[0]-400):q[-1]+1500]


def fit(x, n, speed):
    return np.interp(np.arange(n)*speed, np.arange(len(x)), x, right=0)


def norm(x):
    return x/max(np.sqrt(np.mean(x*x)), 1e-8)


def render(mood, kind, index, voices, surfaces):
    speed, freq, amount, _, _ = MATERIALS[mood]
    action, variant = divmod(index, 3)
    body = CAST.get(mood, {}).get(kind, kind)
    original = voices[body][index]
    species = KINDS.index(kind)
    speed *= (.94 + .022*((species*5 + list(MATERIALS).index(mood)) % 7))
    if kind != body:
        speed *= [1.13,.87,.95,1.21,.76,1.31,.78,1,.69,1,.9][species]
    n = int(len(original)/speed)
    x = norm(fit(original, n, speed))
    # The throat follows the amplitude of the performance. It never loops.
    b, a = signal.iirpeak(freq*(.84 + species*.036), 1.75, fs=RATE)
    resonant = norm(signal.lfilter(b, a, x))
    throat = voices[kind][3*action+(variant+1)%3] if body != kind else original
    lower = norm(fit(throat, n, speed*(.69 if mood in ("grim","obsidian") else .81)))
    x += .31*resonant + (.43 if body != kind else .22)*lower
    if mood in ("iron","frost","obsidian","backrooms"):
        lag = {"iron":503, "frost":199, "obsidian":321, "backrooms":746}[mood]
        x[lag:] += .28*x[:-lag]
    if mood in ("sunken","fungal","molten","ash"):
        x = np.tanh(x*.73) if mood in ("molten","ash") else x*(1+.24*np.sin(np.arange(n)*(.005+species*.0006)))
    material = surfaces[(index+species)%2]
    start = (variant*len(material))//9
    contact = fit(material[start:], n, speed*(.72+.13*variant))
    envelope = signal.lfilter([.004],[1,-.996],abs(x))
    x = norm(x) + amount*(1.6 if action==6 else 1)*norm(contact*envelope)
    x = signal.sosfilt(signal.butter(3,[56, 3250 if mood=="sunken" else 7400],fs=RATE,btype="bandpass",output="sos"),x)
    for _ in range(4):
        f,p = signal.welch(x,RATE,nperseg=1024)
        if p[(f>=2000)&(f<5000)].sum()<.20*p.sum() and p[f>=5000].sum()<.09*p.sum():
            break
        x = signal.lfilter(*signal.butter(2,1450,fs=RATE),x)
    x = trim(x)
    fade = min(650,len(x)//5)
    x[:150] *= np.linspace(0,1,150)
    x[-fade:] *= np.linspace(1,0,fade)
    meter = pyln.Meter(RATE,block_size=min(.4,len(x)/RATE*.87))
    for _ in range(5):
        x *= 10**((TARGET[action]-meter.integrated_loudness(x))/20)
        if abs(x).max()<.29:
            break
        x=.29*np.tanh(x/.29)
    # Store offsets as integer milliseconds with a short guard for Opus.
    x *= 10**(-HEADROOM.get((mood+"-"+kind,index),0)/20)
    return np.pad(x,(384,576+(-len(x))%48))


def main():
    voices = {v:[trim(x) for x in np.split(read("ancient-"+v),21)] for v in KINDS}
    cuts = {}
    for mood, settings in MATERIALS.items():
        surfaces = list(map(read, settings[-2:]))
        for kind in KINDS:
            name = mood+"-"+kind
            parts = [render(mood,kind,i,voices,surfaces) for i in range(21)]
            cuts[name] = np.cumsum([0]+[len(x)//48 for x in parts]).tolist()
            subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(RATE),"-ac","1",
                            "-i","pipe:0","-map_metadata","-1","-c:a","libopus","-b:a","32k",
                            "-vbr","constrained",str(AUDIO/(name+".opus"))],
                           input=np.concatenate(parts).astype("<f4").tobytes(),check=True)
        print(mood,flush=True)
    (ROOT/"src/audio/CreatureCuts.generated.json").write_text(
        json.dumps(cuts, separators=(",",":"))+"\n",encoding="utf-8")


if __name__ == "__main__":
    main()
