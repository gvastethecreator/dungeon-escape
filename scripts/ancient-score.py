"""Los cuatro dientes. Render four phase-locked parts using Game Music Composer.
python scripts/ancient-score.py PATH_TO_GAME_MUSIC_COMPOSER WORK_DIR
"""
import json
from pathlib import Path
import subprocess
import sys

skill, work = (Path(arg).resolve() for arg in sys.argv[1:])
sys.path.insert(0, str(skill / "scripts"))
import render_mix_v4 as neo

bank = Path(__file__).resolve().parents[1] / "public/assets/audio/dungeon"


def command(*args):
    subprocess.run([sys.executable, "-B", "scripts/neospc.py", *args], cwd=skill, check=True)


command("init", work, "--title", "Los cuatro dientes", "--category", "mystery",
        "--game-context", "exploration", "--mood", "mysterious", "--bpm", "96",
        "--meter", "4/4", "--key", "D", "--mode", "dorian", "--voices", "16",
        "--bars", "32", "--seed", "4126", "--force")
command("compose", work, "--force")
catalog = json.loads((work / "catalog.json").read_text(encoding="utf8"))
score = catalog["styles"][0]
neo.init_worker(skill / "resources/original-sample-bank", skill / "data/instrument-calibration.json")
for name, sample in [("pizz", "pizz_string_A3"), ("harp", "harp_A4"), ("flute", "wood_flute_A4"),
                     ("bell", "ritual_bell_A4"), ("wood", "wood_block"), ("brush", "brush_swirl")]:
    meta = neo.METAS[sample]
    score["instrument_map"][name] = dict(sample=sample, file=sample+".wav",
                                        root_midi=meta["root_midi"], family=meta.get("family",""), label=name)

parts = {suffix: [] for suffix in ("", "-near", "-chase", "-portal")}


def put(part, inst, role, beat, pitch, length, strength, pan, attack=.01):
    drum = role in ("tom", "kick", "wood", "brush")
    event = dict(inst=inst, role=role, kind="drum" if drum else "note", beat=beat,
                 pan=pan, send=.15, gain=.04, velocity=round(strength*92),
                 velocity_gain=strength, attack=attack, release=.32 if length > .6 else .12)
    if not drum:
        event.update(midi=pitch, duration=length)
    parts[part].append(event)


# D–A–F–E, a fifth followed by two falling steps of unequal size.
# Each pair is one bar. Commas between attacks leave the flute air.
phrases = [
    [(0,62,.7),(1.5,69,.4),(2,65,.8),(3.25,64,.48)], [(0,62,1.5)],
    [(1,65,.45),(1.5,69,.8),(3,71,.65)], [(0,67,1.25),(2.5,64,.6)],
    [(0,62,.6),(1.5,69,.38),(2,71,.95),(3.5,69,.4)], [(0,64,1.2),(2,61,.85)],
    [(.5,62,2.1)], [],
    [(.5,69,.6),(2,74,.46),(2.5,72,.42),(3,69,.72)], [(0,68,1.65),(2,65,.6),(3,62,.7)],
    [(0,59,1.1),(1.5,62,.5),(2,65,1.4)], [(1,67,.68),(2.5,64,.65),(3.5,60,.4)],
    [(0,62,1.2),(2,65,.8)], [(.5,64,.47),(1,61,1.4),(3,57,.65)],
    [(0,62,1.9),(2.5,57,.7)], [(1,53,.8),(2,50,1.1)],
    [], [(2,56,.41),(2.5,60,.44),(3,62,.7)],
    [(0,65,2.25),(3,64,.8)], [(0,60,1.7)],
    [(0,71,.7),(1.5,69,.7),(2.5,65,.6)], [(0,64,2.5),(3,61,.52)],
    [(0,62,1.3),(2,57,.6),(3,53,.4)], [],
    [(0,62,.9),(1.5,69,.4),(2,65,.8),(3.25,64,.44)], [(0,62,1.3),(2,60,.45),(2.5,56,.85)],
    [(0,59,.8),(1.5,65,.45),(2,69,1.35)], [(0,67,1.2),(2,72,.76),(3,76,.75)],
    [(0,74,1.9),(2.5,71,.72)], [(0,69,1.5),(2,64,.6),(3,61,.8)],
    [(0,62,2.46)], [(1.5,60,.44),(2,64,.75)]
]
for i, bar in enumerate(phrases):
    b = i*4
    chord = score["chord_plan"][i]
    bass = 36+chord["root_pc"]
    tones = sorted(48+v+(12 if v<2 else 0) for v in chord["pcs"])
    top = tones[-1]
    for j,(off,n,d) in enumerate(bar):
        voice = "reed" if 16 <= i < 24 else "flute" if 8 <= i < 16 or i >= 26 else "vibes"
        put("",voice,"lead",b+off,n+(12 if voice=="flute" else 0),d,
            [1,.86,.76,.61][j],.13 if voice=="flute" else -.14,.06 if voice=="reed" else .01)
    if i not in (15,16,23,31):
        put("", "bass","bass",b,bass,2.35 if i%2 else 1.35,.83,0)
        if i%4==2:
            put("", "bass","bass",b+2.52,bass+7,.78,.55,0)
    if i%4 != 3:
        for j,n in enumerate(tones[-2:]):
            put("","strings","pad",b+.1+j*.045,n,3.43,.58,-.36+j*.74,.32)
    if i%2 or not bar:
        for j,n in enumerate((top,tones[0]+12,tones[1]+12)):
            put("","harp","arp",b+.76+j*.49,n,.53,.75-j*.09,.32)
    # Threat arrives off the beat in groups of 3+3+2. The hunt answers on skins.
    for j,off in enumerate((0,1.52,3) if i%4!=3 else (.5,2.5)):
        put("-near","pizz","motor",b+off,[tones[0],top,tones[1]][j],.3,[1,.66,.84][j],-.25)
        put("-chase","tom","tom",b+off,0,.1,[.92,.62,.77][j],.18)
    if i%4 in (1,2):
        put("-near","brush","brush",b+2.75,0,.1,.32,.36)
    for off in ([0,2.49] if i%2==0 else [0,1.75,3.5]):
        put("-chase","kick","kick",b+off,0,.1,.77,0)
    for j,off in enumerate((.52,1,2.02,2.75,3.51)):
        put("-chase","pizz","ostinato",b+off,tones[(j+i)%len(tones)],.21,.62+.13*(j%2),.28)
    if i%4==3:
        for off in (3,3.25,3.5):
            put("-chase","wood","wood",b+off,0,.1,.51,-.32)
    # The gate lifts the contour and trades pursuit drums for a horn answer.
    for j,n in enumerate((tones[0],tones[1],top,tones[0]+12,top,tones[1])):
        put("-portal","harp","arp",b+[0,.49,1,1.51,2.5,3][j],n+12,.53,.94-.085*j,.43 if j%2 else -.4)
    if i%2==0:
        put("-portal","bell","counter",b,top+12,1.55,.42,-.33)
    for off,n,d in ([(0,tones[0],1.36),(1.5,top,2.1)] if i%2==0 else [(.5,tones[1],2.65)]):
        put("-portal","horn","lead",b+off,n,d,.79,.1,.11)

score["events"] = sorted(sum(parts.values(),[]), key=lambda e:e["beat"])
(work/"written.json").write_text(json.dumps(catalog), encoding="utf8")
command("export-midi",work/"written.json",work/"midi")
for suffix, events in parts.items():
    cue = dict(score,id="ancient"+suffix.replace("-", "_"),events=sorted(events,key=lambda e:e["beat"]),
               mix_v3={"target_lufs":-17,"true_peak_dbfs":-2},mix={"echo_time":.3125,"echo_feedback":.24})
    print(neo.render_style(cue,work),flush=True)
    (bank/f"music-biome-ancient{suffix}.ogg").write_bytes((work/(cue["id"]+".ogg")).read_bytes())
