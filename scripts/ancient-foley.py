"""Ancient foley. The two library roots are the same as enemy-audio-sources.ts.
Render with python scripts/ancient-foley.py from the repository root.
"""
from io import BytesIO
from pathlib import Path
import subprocess
import numpy as np
import soundfile as sf
from scipy.signal import fftconvolve, resample_poly
from audio_render import SR, TAU, BANK, band, export

F = Path("F:/# AUDIO/# SAMPLES/#SFX")
G = Path("G:/#SAMPLES/# SFX")
gun = F/"Weapons/GunsSoundFxPack/12gaPumpShotgun"
rng = np.random.default_rng(4126)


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


def grit(sec, lo, hi, decay=6, rise=.001):
    t = clock(sec)
    return norm(band(rng.normal(size=len(t)),lo,hi)*np.exp(-decay*t/sec)*(1-np.exp(-t/rise)))


def mix(*layers):
    y = np.zeros(max(round(at*SR)+len(x) for at,x,_ in layers))
    for at,x,g in layers:
        i = round(at*SR)
        y[i:i+len(x)] += x*g
    return y


def print_cue(name, level, space, *layers):
    dry = mix(*layers)
    t = clock(.18+space*.62)
    ir = band(rng.normal(size=len(t)),165,4100)*np.exp(-7*t/t[-1])
    ir[:850] = 0
    ir /= np.linalg.norm(ir)
    for time,g in [(.021,.48),(.037,-.32),(.064,.21)]:
        ir[round(SR*time)] += g
    wet = fftconvolve(dry, ir)
    y = mix((0,dry,1),(0,wet,.09+.25*space))
    # Keep the room decay but trim the inaudible end of the impulse.
    y = band(y,38,14500)
    end = np.flatnonzero(abs(y)>abs(y).max()*.002)[-1]+1200
    export(BANK/(name+".opus"),y[:end],level)


def chips(count, base, span, metal=False):
    return mix(*[(rng.uniform(0,span),strike(base*rng.uniform(.65,1.7),
                  rng.uniform(.035,.17 if metal else .075),bend=.006),
                  rng.uniform(.18,.73)) for _ in range(count)])


boots = next(F.glob("FOOTSTEPS/AllRoundFootsteps/AllRoundFootsteps/*Boots One Step Concrete Close*"))
cloth = next(F.glob("CLOTH/IMPACT/*Jacket Scrape Fast 01*"))
water = next(F.glob("WATER/MISC/*Water Stomp Splash*"))
sole = [take(boots,.24,s,rate,65,7300) for s,rate in zip([.32,2.15,4.05,5.84],[1.04,.99,1.12,.89])]
for i,suffix in enumerate("ab"):
    heel = strike(137-14*i,.12)
    print_cue("step-stone-"+suffix,-19,.08,(0,sole[i],1),(.002,heel,.43),
              (.045+i*.012,sole[i+2],.27),(.02,chips(7,930,.075),.125))
    print_cue("step-water-"+suffix,-21,.14,(0,heel,.59),(.003,take(water,.155,[.65,1.26][i],1.08),.89),
              (.04,grit(.2,570,6900,4,.015),.19),(.06,chips(6,530,.1),.09))

swish = take(cloth,.31,.08,1.03,155,7900)
print_cue("jump",-24,.13,(0,sole[2],.63),(.019,swish,.74),(.006,strike(159,.11),.3),
          (.028,grit(.22,410,2800,4,.04),.3))
print_cue("wall-jump",-22,.27,(0,sole[1],1),(.008,strike(198,.17),1.08),
          (.022,grit(.19,410,5300),.57),(.05,chips(18,840,.18),.29),(.062,strike(295,.11),.66),
          (.062,take(cloth,.21,1.52,1.3),.31))
print_cue("land",-20,.22,(0,sole[3],1),(.004,strike(86,.255,bend=.73),.94),
          (.048,sole[1],.64),(.067,swish,.31),(.073,chips(13,750,.105),.23))
print_cue("dash",-22,.28,(0,sole[2],.45),(0,grit(.38,95,1170,6,.02),1),
          (.007,take(cloth,.37,3.09,.79),.67),(.045,strike(73,.3,bend=1.6),.32),
          (.06,grit(.29,640,4800,6,.027),.25))
print_cue("shotgun-fire",-15,.84,(0,take(gun/"Gunshots/12ga Pump Shotgun - Gunshot B 003.wav",.81,.16,.92),1),
          (.001,grit(.105,290,8000),.62),(.004,strike(74,.35,bend=1.8),1.05),
          (.029,grit(.64,57,640),.95),(.076,grit(.79,125,2400,6,.012),.39))
print_cue("shotgun-pump",-22,.21,(0,take(gun/"Foley/12ga Pump Shotgun - Pump 002.wav",.51,0,1.12,140,3900),.64),
          (.005,strike(366,.073),.52),(.139,strike(233,.146),.95),(.012,grit(.17,330,1750),.47),(.24,chips(4,1720,.13,True),.18))

# The lock and the score share D and A. The tooth engages at 620 ms.
print_cue("pickup-stone-v2",-20,.53,(0,strike(587.33,.55,bend=.006),.75),
          (.012,chips(6,1810,.08,True),.29),(.097,strike(880,.46,bend=.004),.45),
          (.212,strike(1174.66,.55,bend=0),.31),(.42,grit(.2,610,4200)[::-1],.23),
          (.62,strike(248,.14),.96),(.625,grit(.065,805,7600),.51),
          (.643,strike(146.83,.64,(1,2,4,6),.01),.53))
print_cue("portal-open",-17,.95,(0,strike(92,.54,bend=.45),.95),
          (.012,old("portal-open",2.05,.11,.88,55,940),.73),
          (.068,chips(15,610,.21,True),.37),(.15,grit(1.09,400,2400,1.8,.22),.31),(.1,grit(1.72,43,320,2,.33),.69),
          *[(.23+.174*j,strike(327-9*j,.17),.6) for j in range(6)],
          (1.36,strike(71,.81,bend=.78),1),(1.372,grit(.59,105,2800),.54),
          (1.43,strike(293.66,1.8,(1,2,3,4),0),.2))
for i in range(3):
    for attack in [False,True]:
        name = "enemy-ratling-"+("attack-" if attack else "")+f"v{i}"
        voice = old(name,.87 if attack else 1.64,0,[.76,.83,.71][i],125,6400,.07)
        # Keep the breath of the call. The bite starts on contact.
        if attack:
            onset = max(0,np.argmax(abs(voice)>.46)-960)
            voice = voice[onset:]
        rasp = np.tanh(voice*4.3)
        throat = resample_poly(band(voice,480,3800),2,1)[:len(voice)]
        print_cue(name,-18 if attack else -21,.34,(0,band(voice,230,3500),.83),(.006,throat,.85),
                  (.003,band(rasp,980,3200),.09),(.001,strike(262,.166),.42 if attack else .08),
                  (.009,swish if attack else grit(.33,370,2900,5,.024),.18 if attack else .08))
# Asymmetric bronze tolls, separate from the spatial creature voice.
print_cue("pursuer",-19,.69,(0,strike(146.83,.85,(1,2.01,3.12,4.27),.03),.83),
          (.008,grit(.16,460,3700),.35),(.247,strike(103.83,1.21,(1,2,3.14,5.08),.09),1),
          (.27,grit(.98,95,810,4,.03),.39),(.019,strike(440,.62,bend=.008),.42),(.26,strike(311.13,.81,bend=.024),.53))
print_cue("pickup-time-freeze-v2",-20,.54,(0,strike(366,.15),.95),(.005,grit(.22,720,8600),.68),
          (.009,chips(28,1290,.44,True),.29),(.015,grit(.465,330,5500,4,.07),.46),
          (.07,strike(739.99,1.75,(1,1.003,2.71),-.17),.31),
          (.19,strike(1108.73,1.42,(1,1.006,3.12),-.08),.19))
print_cue("ice-tick",-23,.06,(0,strike(774,.093,bend=.002),.83),(.009,chips(4,1270,.032),.29))
print_cue("ice-break",-21,.42,(0,strike(138,.28,bend=.61),.73),(.004,grit(.36,380,5200),.79),
          (.018,chips(46,1020,.33,True),.39),(.105,grit(.52,190,1700,4,.018),.39))
