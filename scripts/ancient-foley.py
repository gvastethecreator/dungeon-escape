"""Ancient foley. The two library roots are the same as enemy-audio-sources.ts.
Render with python scripts/ancient-foley.py from the repository root.
"""
from io import BytesIO
from pathlib import Path
import subprocess
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from audio_render import SR, TAU, BANK, band, export

F = Path("F:/# AUDIO/# SAMPLES/#SFX")
G = Path("G:/#SAMPLES/# SFX")
gun = F/"Weapons/GunsSoundFxPack/12gaPumpShotgun"


def clock(sec):
    return np.arange(round(sec*SR))/SR


def norm(x):
    return x/max(abs(x).max(), 1e-8)


def take(file, duration, start=0, rate=1, lo=70, hi=10000, threshold=.09):
    with sf.SoundFile(file) as f:
        f.seek(int(start*f.samplerate))
        x = f.read(int((duration*rate+.35)*f.samplerate), always_2d=True).mean(axis=1)
        x = resample_poly(x, 100, round(rate*f.samplerate*100/SR))
    x = norm(band(x, lo, hi))
    i = max(0, np.argmax(abs(x)>threshold)-120)
    x = x[i:i+round(duration*SR)]
    n = min(len(x)//3, 2400)
    x[-n:] *= np.linspace(1,0,n)
    return norm(x)


def old(name, *args, **kw):
    audio = subprocess.check_output(["git","show","d330daa:public/assets/audio/dungeon/"+name+".opus"])
    return take(BytesIO(audio), *args, **kw)


def strike(freq, sec, ratios=(1, 1.62, 2.38, 3.81, 5.42), bend=.18):
    # Damped partials. A stiff edge holds higher modes longer than a sole.
    t = clock(sec)
    y = np.zeros_like(t)
    for i,k in enumerate(ratios):
        phase = TAU*freq*k*(t+bend*.024*(1-np.exp(-t/.024)))
        y += np.sin(phase)*np.exp(-(5+i*1.45)*t/sec)/(1+i*.54)
    return norm(y*(1-np.exp(-1600*t)))


def mix(*layers):
    y = np.zeros(max(round(at*SR)+len(x) for at,x,_ in layers))
    for at,x,g in layers:
        i = round(at*SR)
        y[i:i+len(x)] += x*g
    return y


brs = G/"Big Room Sound Essential Foley Sounds"
castle = G/"Field and Foley Medieval Essentials/One_Shots/Foley/Castle"
bell = F/"BELLS/HANDBELL/BELLHand_Handbell Metal Impact Sharp_B00M_ONE.wav"
lock = castle/"FNF_ME_foley_castle_dungeon_lock_deep.wav"
slide = castle/"FNF_ME_foley_castle_dungeon_gate_slide_shut.wav"
keys = brs/"BRS_Keys_Jingle_Generic.wav"
tinkle = brs/"BRS_Ice_Rock_Impact_Small_Tinkle_1.wav"
ice = G/"Glacier Ice/Impacts & Slides/Ice,Crack,Medium,Iceberg,Break_04.wav"
shell = G/"Blastwave FX Bullets, Casings and Impacts/BulletShellDropCement_B_129.wav"


# Keep the attack and body of each recording together. The dynamic tail belongs
# to the listener's room, so these prints only carry very early reflections.
def cue(name, level, *layers):
    dry = mix(*layers)
    reflection = band(dry, 185, 3600)
    y = mix((0, dry, 1), (.018, reflection, .092), (.031, reflection, -.059))
    export(BANK/(name+".opus"), band(y, 38, 14500), level)


boots = next(F.glob("FOOTSTEPS/AllRoundFootsteps/AllRoundFootsteps/*Boots One Step Concrete Close*"))
cloth = next(F.glob("CLOTH/IMPACT/*Jacket Scrape Fast 01*"))
water = next(F.glob("WATER/MISC/*Water Stomp Splash*"))
sole = [take(boots, .31, s, rate, 65, 7300)
        for s, rate in zip([.32, 2.15, 4.05, 5.84], [1.04, .99, 1.12, .89])]
swish = take(cloth, .31, .08, 1.03, 155, 7900)
for i, suffix in enumerate("ab"):
    cue("step-stone-"+suffix, -19, (0, sole[i], 1), (.022, swish, .065),
        (.045+i*.012, sole[i+2], .23))
    cue("step-water-"+suffix, -21, (0, sole[i], .47),
        (.003, take(water, .21, [.65, 1.26][i], 1.08), .92))

# A fixed water edge in the world. Overlap the last two seconds at the seam.
river = F/"WATER/DRIP/WATRDrip_River Underground Cave_B00M_ONE.wav"
stream, rate = sf.read(river, start=96000*7, frames=96000*10)
ripples = band(resample_poly(stream.mean(axis=1), SR, rate), 180, 7600)
overlap = SR*2
fade = np.linspace(0, 1, overlap)
ripples[:overlap] = ripples[:overlap]*fade + ripples[-overlap:]*(1-fade)
export(BANK/"water-edge.opus", ripples[:-overlap], -26, loop=True)


cue("jump", -24, (0, sole[2], .69), (.019, swish, .9))
cue("wall-jump", -22, (0, sole[1], 1), (.062, sole[3], .61),
    (.067, take(cloth, .21, 1.52, 1.3), .31))
cue("land", -20, (0, sole[3], 1), (.048, sole[1], .64), (.067, swish, .31))
cue("dash", -22, (0, sole[2], .63), (.007, take(cloth, .43, .08, .73, 72, 6200), 1),
    (.06, swish, .35))

# The original muzzle transient starts in the first 10 ms. Leave the full
# report and its recorded decay, then send it to the stone room in GameAudio.
cue("shotgun-fire", -16, (0, take(gun/"Gunshots/12ga Pump Shotgun - Gunshot B 003.wav",
    .99, 0, 1, 42, 14100, .03), 1))
for action, index in [("shotgun-pump", 2), ("shotgun-last", 1)]:
    mechanism = gun/f"Foley/12ga Pump Shotgun - Pump {index:03}.wav"
    # Separate the pull from the return to preserve both metal stops.
    cue(action, -22, (0, take(mechanism, .213, .11, 1, 95, 10900), 1),
        (.286, take(mechanism, .32, .425, 1 if index == 2 else .93, 95, 9900),
         .86 if index == 2 else .63))
cue("shotgun-dry", -24, (0, take(gun/"Foley/12ga Pump Shotgun - Dry Trigger 001.wav",
    .115, 0, 1, 125, 10500), 1))
# Use the hard brass contact first and two quieter bounces. These offsets
# follow the casing's nominal floor contacts at 1120, 1570 and 1740 ms.
cue("shotgun-shell", -23, (0, take(shell, .19, .225, .91, 170, 9900, .47), 1),
    (.45, take(shell, .117, 0, .97, 230, 8900, .38), .51),
    (.62, take(shell, .15, .343, 1.06, 310, 8100, .26), .27))

cue("pickup-shotgun-v2", -21, (0, take(gun/"Foley/12ga Pump Shotgun - Load Shells 001.wav",
    .77, 0, 1, 90, 10100), 1), (.022, swish, .24))
cue("pickup-stone-v2", -20, (0, take(keys, .56, .25, .81, 320, 8800), .88),
    (.62, take(lock, .61, 0, 1.21), 1))
cue("portal-open", -18, (0, take(lock, .75, 0, .91), 1),
    (.23, take(slide, 1.65, .02, .73), .73),
    (1.39, old("portal-open", 1.04, .11, .93, 55, 850), .29))

for i in range(3):
    for attack in [False,True]:
        name = "enemy-ratling-"+("attack-" if attack else "")+f"v{i}"
        voice = old(name,.87 if attack else 1.64,0,[.76,.83,.71][i],125,6400,.07)
        # Keep the breath of the call. The bite starts on contact.
        if attack:
            onset = max(0,np.argmax(abs(voice)>.46)-960)
            voice = voice[onset:]
        throat = resample_poly(band(voice,480,3800),2,1)[:len(voice)]
        cue(name, -18 if attack else -21, (0, band(voice,230,3900), 1),
            (.006, throat, .58), (.009, swish, .22 if attack else .035))

# Two uneven strokes on the same real handbell, reinforced by a heavy latch.
cue("pursuer", -19, (0, take(bell, .79, .01, .52, 95, 3800), .64),
    (0, take(lock, .46, 0, .79, 70, 920), .61),
    (.247, take(bell, 1.22, .01, .39, 90, 3200), .71),
    (.25, take(lock, .64, 0, .58, 70, 850), .86))

# Recorded ice carries the attacks. Only the suspended magic has a pitched halo.
cue("pickup-time-freeze-v2", -20, (0, take(ice, .58, 0, 1.24), .88),
    (.026, take(tinkle, .68, .17, 1.12), .55),
    (.07, strike(739.99, 1.75, (1, 1.003, 2.71), -.17), .16))
cue("ice-tick", -23, (0, take(tinkle, .19, .17, .84, 280, 5300), 1))
cue("ice-break", -21, (0, take(ice, .72, 0, .9, 95, 7400), 1),
    (.053, take(brs/"BRS_Ice_Rock_Impact_Small_Tinkle_2.wav", .44, .11, .8), .46))
