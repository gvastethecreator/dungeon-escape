"""Render the recorded bank. Requires the local libraries and October game archive."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
import argparse
import json
import subprocess
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from audio_render import SR, BANK, ROOT, band, export

args = argparse.ArgumentParser()
args.add_argument("--prefix", default="")
args.add_argument("--out", type=Path, default=BANK)
options = args.parse_args()
options.out.mkdir(exist_ok=True, parents=True)
BANK = options.out
archive = ZipFile(BytesIO(subprocess.check_output([
    "git", "archive", "--format=zip", "d330daa", "public/assets/audio/dungeon"
], cwd=ROOT)))


def find(folder, text):
    return next(p for p in sorted(folder.rglob("*"+text+"*.wav")) if not p.name.startswith("._"))

F = Path("F:/# AUDIO/# SAMPLES/#SFX")
G = Path("G:/#SAMPLES/# SFX")
gun = F/"Weapons/GunsSoundFxPack/12gaPumpShotgun"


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
    return take(BytesIO(archive.read("public/assets/audio/dungeon/"+name+".opus")), *args, **kw)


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
    if not name.startswith(options.prefix):
        return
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
if "water-edge".startswith(options.prefix):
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
    (.62, take(lock, .449, 0, 1.21), 1))
cue("portal-open", -18, (0, take(lock, .75, 0, .91), 1),
    (.09, take(slide, 1.75, .02, .73), .73),
    (.64, take(brs/"BRS_Dust_Debris_Falls_Rocks_Dirt.wav", 1.429, 0, .67), .29))

# Only use raw performances from the Animal Hyperrealism sessions. The
# October animal compilation has no identifiable game licence.
raw1 = G/"Animal Hyperrealism Vol I/Raw Section"
raw2 = G/"A Sound Effect Animal Hyperrealism Vol II WAV/Animal Hyperrealism Vol II -192KHz Resampled/Raw Section"


def animal(which, number):
    folder = raw1 if which in ("Bobcat","Small-Clawed Otter") else raw2
    pool = sorted(folder.glob(which+" - *.wav"))
    if which == "Slender Tailed Meerkat":
        pool.extend(sorted(raw1.glob(which+" - *.wav")))
    return pool[number]


for i in range(3):
    for attack in [False,True]:
        name = "enemy-ratling-"+("attack-" if attack else "")+f"v{i}"
        if not name.startswith(options.prefix):
            continue
        source = animal("Peruvian Guinea Pig",i+3) if attack else animal("Roborovski Hamster",i)
        voice = take(source,.87 if attack else 1.36,0,[.76,.83,.71][i],125,4800,.07)
        if attack:
            voice = voice[max(0,np.argmax(abs(voice)>.46)-960):]
        throat = resample_poly(band(voice,480,3800),2,1)[:len(voice)]
        cue(name, -18 if attack else -21, (0, band(voice,230,3900), 1),
            (.006, throat, .68), (.009, swish, .22 if attack else .035))

# Two uneven strokes on the same real handbell, reinforced by a heavy latch.
cue("pursuer", -19, (0, take(bell, .79, .01, .52, 95, 3800), .64),
    (0, take(lock, .46, 0, .79, 70, 920), .61),
    (.247, take(bell, 1.22, .01, .39, 90, 3200), .71),
    (.25, take(lock, .64, 0, .58, 70, 850), .86))

# A real contact under the heel, then the loose material under the toes.
feet = F/"FOOTSTEPS/AllRoundFootsteps/AllRoundFootsteps"
glacier = ice.parent
latch = brs/"BRS_Latch_Briefcase_Metal_Open_1.wav"
grit = brs/"BRS_Dust_Fall_Sand_Grit_Lite.wav"
dust = brs/"BRS_Dust_Debris_Falls_Rocks_Dirt.wav"
drag = brs/"BRS_Concrete_Drag_Bumpy_Drop_01.wav"
creak = brs/"BRS_Creaks_Wood_Low_Shifting.wav"
paper = brs/"BRS_Book_Bible_Handling_Page_Turns.wav"
bone = find(F/"Horror/BodyHorrorSoundFxPack", "Bone Twist A")
links = brs/"BRS_Dog_Leash_Metal_Rattles_Chink_2.wav"
rock = find(F/"FOLEY/CinematicStone","Long Crackles, Rock And Tile Impact")
punch = find(F/"Big_Room_Sound_Combat", "Punch,Body,Cloth 02")
leather = find(F/"FOLEY/LEATHER","Leather Backpack Rolled Hit Hand 01")
flames = F/"Fire/CinematicFire"
hearth = find(flames,"Outside Fireplace, Big Fire")
pop = find(flames,"Inside Fireplace, Transient Pops")
flare = find(flames,"Quick Torch Whoosh")
rooms = F/"AMBIENCE/Roomtones"
draft = find(rooms,"Heavy Wind Outside")
hum = find(rooms,"Light Buzzing, Constant")
drip = find(rooms,"Bathroom, Water Dripping")
fan = find(rooms,"Sound Of Ventilation Shaft")
lake = find(F/"AMBIENCE/LAKESIDE","Channel Water Flow Into Lake Distance")
air = find(rooms,"Constant Hiss")
cave = find(F/"AMBIENCE/FantasyAmbiences","Opressing Cave, Heavy Wind")
metal = find(feet,"Boots One Step Metal Close")
ratchet = find(F/"METAL/MISC","Metal Train Ratchet")

for i, side in enumerate("ab"):
    at = (.04, 2.04)[i]
    for surface, source, texture, weight in [
        ("metal", metal, ratchet, .11),
        ("carpet", find(feet,"Sneakers One Step Carpet"), cloth, .19),
        ("moss", find(feet,"Sneakers One Step Grass"),find(feet,"Boots One Step Dirt and Leaves"),.32),
        ("sand",find(feet,"Boot One Step Wet Sand"),grit,.49),
        ("ice",boots,glacier/f"Ice,Block,Crack,Distant,Medium_0{i+1}.wav",.68),
    ]:
        foot = take(source,.335,at,.97+i*.05,70,7800)
        cue(f"step-{surface}-{side}",-20,(0,foot,1),(.024,take(texture,.24,0,.88+i*.1),weight),
            (.04,swish,.06))

cue("pursuer-chain",-23,(0,take(links,.29,0,.67,160,5200),1),(.026,take(latch,.2,0,.74),.42))
cue("torch-crackle",-25,(0,old("torch-crackle",2.7,0,.94),1),(.16,take(pop,1.5),.25))
cue("door-open",-23,(0,take(lock,.25),.61),(.047,take(creak,1.05),1),(.63,take(drag,.38),.53))
cue("door-close",-22,(0,take(creak,.54,.16,.89),.47),(.19,take(slide,.57,0,.94),.72),
    (.29,take(lock,.52),.89))
cue("chest-open",-22,(0,take(latch,.22),1),(.085,old("chest-open",.83),.85),(.37,take(leather,.23),.39))
cue("chest-reward",-23,(.149,take(links,.44),.8),(.23,take(keys,.43,.12,1.16),.45))
cue("damage",-20,(0,take(punch,.33,0,.9),1),(.018,take(bone,.26),.41),(.07,swish,.29))

# Player contacts. Keep the source bite or slash separate from the centred body.
body = F/"Horror/BodyHorrorSoundFxPack"
lungs = G/"Blastwave FX Body Noises"
heart = G/"HUMAN/HEARTBEAT/HMNHart_Heartbeat Slow_B00M_ONE.wav"
wet = take(find(body, "Little Squelch A"), .36, 0, .91)
winded = take(lungs/"BreathHeavyMale_SFXB.1980.wav", 1.45, 0, .92, 110, 4600)
cue("hurt-claw", -20, (0, take(find(body,"Bloody Whip"),.41),1), (.045,swish,.45))
cue("hurt-bite", -20, (0, take(bone,.19,0,1.22),1), (.048,wet,.8))
cue("hurt-slime", -20, (0,wet,1), (.05,take(water,.55,.65,.74),.81))
cue("hurt-frost", -21, (0,take(ice,.62,0,.96),1), (.03,take(tinkle,.34),.47))
cue("hurt-spikes", -20, (0,take(ratchet,.35,0,1.23),.75),
    (.017,take(metal,.36),1), (.048,wet,.64), (.085,take(links,.49),.41))
cue("hurt-fire", -21, (0,take(flare,.52,0,1.31),.72),
    (.013,take(pop,.47,0,.85),.63), (.05,take(hearth,.62,.3,1.2),.71))
cue("hurt-toxin", -22, (0,take(water,.41,1.26,.54,100,1450),.57),
    (.064,take(find(body,"Little Squelch B"),.47,0,.7,110,2200),.65), (.1,winded[:20200],.47))
cue("hurt-air", -22, (0,take(lungs/"BreathInhaleExhale_SFXB.198.wav",1.12,0,.94),1),(.02,swish,.21))
cue("hurt-breath", -23, (0,winded,1),(.18,band(winded,140,920),.38))
cue("hurt-heart", -23, (0,take(heart,.64,0,1,40,560),1),(.015,take(punch,.14,0,.57,44,210),.17))
cue("hurt-flood", -21, (0,take(find(body,"Blood Shower"),1.26,0,.79),.87),
    (.32,take(water,1.09,.65,.58,80,3600),.68),(.55,wet,.4))

cue("lose",-22,(0,take(leather,.41,0,.65),.75),(.19,take(drag,.9,0,.76),1),(.34,take(grit,.93),.24))
cue("win",-22,(0,take(lock,.5),.83),(.21,take(slide,1.2,0,.8),.71),(.44,take(draft,1.8),.31))
for name, source, start, rate, length in [
    ("click",latch,0,1.13,.107), ("tick",links,.02,1.21,.07),
    ("hover",paper,.11,1.3,.09), ("select",lock,0,1.34,.26),
    ("back",leather,0,1.17,.19), ("toggle",ratchet,.06,.85,.17),
    ("metal",links,0,.91,.25), ("deny",drag,0,1.32,.24),
]:
    cue("ui-"+name,-34 if name=="hover" else -31,(0,take(source,length,start,rate,155,5500),1),
        (.016,take(leather,length*.7),.25))


# Use the October game recordings for non-animal voices. Recast the
# four unverified insect/blob cuts and the Triune parts from the same roster.
cast = {
    "spider-grim":"spider-v2","bone-slime-grim":"bone-slime-ash",
    "goblin-frost":"spider-frost","husk-frost":"carrion-v1",
    "ghost-frost":"ghost-v1","ghost-grim":"ghost-v2","ghost-sunken":"ghost-v0",
    "ghost-fungal":"ghost-ash","ghost-backrooms":"ghost-iron",
    "imp-v0":"imp-grim","imp-v1":"imp-ash","imp-v2":"imp-iron","imp-fungal":"spider-v1",
    "white-eyed-shadow-v0":"white-eyed-shadow-obsidian",
    "white-eyed-shadow-v1":"white-eyed-shadow-sunken",
    "white-eyed-shadow-v2":"white-eyed-shadow-fungal",
    "white-eyed-shadow-frost":"white-eyed-shadow-backrooms",
    "white-eyed-shadow-grim":"ghost-v1","white-eyed-shadow-ash":"ghost-v2",
}
# Rate, throat cutoff and physical detail of each species.
voices = {
    "carrion":(.94,5800,cloth),"goblin":(1.06,5900,leather),"ghost":(.81,3900,draft),
    "ratling":(.84,4700,cloth),"husk":(.91,4200,bone),"imp":(1.23,6100,grit),
    "zombie-orc":(.76,3900,leather),"spider":(1.13,5600,links),
    "bone-slime":(.86,4800,water),"white-eyed-shadow":(.71,3500,draft),
    "carrion-stalker":(.88,4900,punch),
}
takes = json.loads(subprocess.check_output(["bun","scripts/export-enemy-audio-sources.ts"],cwd=ROOT))
for entry in takes:
    name = entry["name"]
    if not name.startswith(options.prefix) or (name.startswith("enemy-ratling-") and name.endswith(("-v0","-v1","-v2"))):
        continue
    attack = "attack" in name
    part = name[6:].replace("-attack-","-")
    kind, _, skin = part.rpartition("-")
    origin = name
    if part in cast:
        actor, take_id = cast[part].rsplit("-",1)
        origin = "enemy-"+actor+("-attack-" if attack else "-")+take_id
    source = next(a["source"] for a in takes if a["name"]==origin)
    assert "Triune" not in source and "CreaturesDesigned" not in source, name
    rate, cutoff, texture = voices[kind or "husk"]
    if part in cast:
        rate *= .87 if skin in ("grim","ash","v1") else 1.11
    if "Evilbanana" in source:
        actor, take_id = origin.removeprefix("enemy-").replace("-attack-","-").rsplit("-",1)
        if actor=="ratling":
            index = ["frost","grim","verdant","ash","sunken","fungal"].index(take_id)
            mammal = ("Small-Clawed Otter","Slender Tailed Meerkat")[int(attack)]
        elif actor=="spider":
            mammal, index = "Dwarf Little Fruit Bat", int(attack)
        elif actor=="carrion-stalker":
            mammal, index = "Amur Leopard", 4+int(attack)
        else:
            mammal = "Amur Leopard" if attack else "Bobcat"
            index = int(take_id[-1])
        voice = take(animal(mammal,index),1.17 if attack else 2.14,0,rate,88,cutoff,.047)
    else:
        voice = old(origin,1.17 if attack else 2.14,0,rate,88,cutoff,.047)
    # Contain the narrow 3-5 kHz calls. The quieter low register comes
    # from a second real rodent take with the same breath length.
    if (kind=="ratling" and not attack and skin in ("ash","grim","sunken","verdant","fungal")) or name=="enemy-ratling-attack-fungal":
        second = take(animal("Roborovski Hamster",1),len(voice)/SR,0,.49,100,2200)
        voice = mix((0,band(voice,90,1750),.5),(.008,second,.83))
    if name in {"enemy-bone-slime-frost", "enemy-bone-slime-attack-frost",
                "enemy-spider-attack-ash", "enemy-spider-fungal", "enemy-spider-iron"}:
        voice = norm(band(voice, 80, 2050))
    if attack:
        voice = voice[max(0,np.argmax(abs(voice)>.34)-960):]
    # Reinforce the air from the actual performance, below the direct call.
    breath = band(voice,650,cutoff)
    body = resample_poly(voice,7,6)[:len(voice)]
    cue(name,-20 if attack else -24,(0,voice,1),(.004,body,.24),(.021,breath,.18),
        (.014,take(texture,.33,0,rate,95,5100),.23 if attack else .075))


# Continuous beds are overlapped in the source domain and filtered before
# the wrap. A single loop per map leaves the moving water to the spatial bus.
def room_take(path):
    with sf.SoundFile(path) as f:
        data = f.read(24*f.samplerate, always_2d=True).mean(axis=1)
        return band(resample_poly(data,SR,f.samplerate),55,7500)

for key, room, detail, accent in [
    ("cave",cave,draft,rock), ("ancient",cave,river,drag), ("frost",draft,air,ice),
    ("ash",air,draft,grit),("iron",fan,hum,ratchet),("backrooms",hum,fan,latch),
    ("obsidian",cave,fan,rock),("sunken",river,lake,water),("fungal",drip,cave,dust),
    ("grim",draft,cave,creak),("molten",hearth,draft,pop),("verdant",lake,air,paper),
]:
    name = "ambience-"+key
    if not name.startswith(options.prefix):
        continue
    a,b = map(room_take,(room,detail))
    n = min(len(a),len(b))
    assert n > 3*SR, (key,n)
    bed = norm(a[:n])+.39*norm(b[:n])
    fade = np.linspace(0,1,SR)
    bed[:SR] = bed[:SR]*fade+bed[-SR:]*(1-fade)
    # The codec pads both ends independently. Place the splice at a quiet
    # zero crossing in the low, exposed wind in Grim.
    bed = bed[:-SR]
    if key == "grim":
        quiet = np.convolve(np.abs(bed[:SR]),np.ones(384),mode="same")
        cut = int(np.argmin(quiet[384:-384]))+384
        bed = np.roll(bed,-cut)
    export(BANK/(name+".opus"),bed,-29,loop=True)
    if key!="cave":
        cue(name+"-accent",-27,(0,take(accent,1.68,0,.84),.71),(.17,take(room,2.3),.37))

# Stone, cloth and air follow the room animation. Times are relative to
# each independent gameplay event, never to a wall-clock timeout.
ceramic = find(F/"FOLEY/CERAMICS","Lid Close Soft")
bubble = find(F/"WATER","Water Bubble Bursts Short")
glass = brs/"BRS_Shakes_Glasses_Short_Violent.wav"
glass_drag = find(F/"GLASS","Glass Bottle Scrape Bottom 01")
page = brs/"BRS_Book_Bible_Page_Flaps_Strong.wav"
flap = take(page,.63,0,.78,115,7400)
puff = take(grit,.55,0,.84,150,6500)
clack = take(ceramic,.24)
crust = take(ice,.39,0,1.17,100,6900)
shards = take(tinkle,.37,.17,.98,250,6100)
embers = take(pop,.74,.02,.85,120,6000)
airborne = take(flare,.74,0,.82,76,7800)
fissure = take(rock,.64,0,.86,72,6800)
gravel = take(dust,.64,0,.81,90,6200)
steel = take(latch,.29,0,.79,140,6600)
sap = take(bubble,.22,.02,.92,85,5500)
jar = take(glass,.49,0,.85,200,6600)
pull = take(drag,.61,0,.74,65,5500)
thud = take(punch,.28,0,.79)
rattle = take(links,.31,.02,.82)
for name, texture, offset in [("bone",take(bone,.33),.11),("iron",steel,.19),
                              ("eye",sap,.12),("crown",rattle,.27)]:
    cue("key-"+name,-29,(0,clack,.36),(offset,texture,.77),(.44,gravel,.21))
cue("ice-tick",-23,(0,take(tinkle,.19,.17,.78,180,3300),1),(.012,crust[:9000]*np.linspace(1,0,9000),.55))
cue("ice-break",-21,(0,crust,1),(.053,shards,.46))
cue("power-annihilation-pulse",-21,(0,thud,.81),(.032,fissure,1),(.21,embers,.52),(.34,take(dust,.579,0,.81,90,6200),.32))
cue("power-phoenix-revive",-19,(0,thud,.79),(.11,airborne,1),(.26,flap,.65),
    (.36,take(flare,.92,0,.59),.61),(.51,take(page,.64,.02,.94),.47),
    (1.2,take(hearth,1.33,1.4,.88),.27))
cue("power-cull-brand-kill",-20,(0,swish,.91),(.028,steel,.62),(.079,take(bone,.39,0,.72),.68),(.12,take(pop,.469,.02,.85),.34))

pickups = {
    "resolve":[(0,take(cloth,.29,.08),.36),(.045,sap,.83),(.145,take(ceramic,.19,0,1.16),.51)],
    "time-freeze":[(0,crust,1),(.12,shards,.46),(.27,take(glacier/"Ice,Block,Slide,Medium_02.wav",.59),.48)],
    "phoenix-egg":[(0,clack,.88),(.13,embers,.62),(.48,take(hearth,.76,.38),.28)],
    "luminous-ward":[(0,thud,.57),(.12,pull,.72),(.26,steel,.48),(.39,clack,.51),(.51,gravel,.39)],
    "annihilation-pulse":[(0,puff,.62),(.09,thud,.55),(.24,fissure,.71),(.32,embers,.59)],
    "cull-brand":[(0,steel,.72),(.1,swish,.82),(.15,embers,.42)],
    "map":[(0,flap,.81),(.16,take(paper,.49),.73),(.38,sap,.39),(.74,take(paper,.91,.36,.93),.42)],
    "mobility":[(0,sole[2],.64),(.08,puff,.86),(.16,swish,.46)],
    "clarity":[(0,sap,.71),(.15,take(water,.67,.65,.97),.64),(.37,puff,.28)],
    "hand-torch":[(0,steel,.73),(.08,take(flare,.39),.73),(.17,embers,.37)],
    "swarm-curse":[(0,clack,.49),(.13,take(links,.29,0,1.3),.51),(.24,rattle,.43),(.32,gravel,.71),
                   (.47,take(grit,.42,0,1.25),.55)],
    "slow-curse":[(0,clack,.63),(.16,pull,.5),(.24,take(bubble,.57,.1,.62),.84)],
    "frenzy-curse":[(0,thud,.45),(.065,take(cloth,.19,.2,1.17),.69),
                    (.168,swish,.72),(.29,take(bone,.24,0,1.24),.47)],
    "gloom-curse":[(0,jar,.54),(.16,take(draft,.51,0,.63),.49),(.23,sap,.63),(.34,take(pop,.32,.09,.65),.18)],
    "mirror-curse":[(0,jar,.63),(.11,take(glass_drag,.4,0,1.1),.55),(.22,shards,.54)],
    "spin-curse":[(0,swish,.68),(.11,puff,.92),(.23,take(grit,.34,.2,1.15),.51)],
}
# Let the last contact decay into the shared room instead of carrying
# loose grit or sparks into the next action.
contact_end = {"luminous-ward":.72, "cull-brand":.51, "mobility":.49,
               "hand-torch":.5, "frenzy-curse":.39, "clarity":.88}
for kind,layers in pickups.items():
    if kind in contact_end:
        dry = mix(*layers)[:round((contact_end[kind]-.031)*SR)]
        dry[-2400:] *= np.linspace(1,0,2400)
        layers = [(0,dry,1)]
    cue("pickup-"+kind+"-v2",-23 if kind in ("resolve","hand-torch","map") else -21,*layers)

# These older cue IDs are public. Use the same performances as their current
# pickup counterparts without shipping the former oscillator bank.
for legacy, kind in [("stone","stone"),("resolve","resolve"),("ward","luminous-ward"),("time-freeze","time-freeze")]:
    name = "pickup-"+legacy
    if name.startswith(options.prefix):
        (BANK/(name+".opus")).write_bytes((BANK/("pickup-"+kind+"-v2.opus")).read_bytes())

# Low, distinct releases in the last two seconds of the simulation timer.
for kind, material, tail in [
    ("luminous-ward",pull,gravel), ("annihilation-pulse",embers,puff),
    ("cull-brand",steel,embers), ("mobility",puff,sole[3]), ("clarity",sap,swish),
    ("hand-torch",embers,airborne), ("slow-curse",pull,sap), ("frenzy-curse",thud,thud),
    ("gloom-curse",sap,embers), ("mirror-curse",jar,clack), ("spin-curse",puff,gravel),
]:
    cue("release-"+kind,-29,(0,material,.7),(.34,tail,.39))
