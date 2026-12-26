"""Original game cues for Neo-SPC Compact. Run with the composer root and a scratch folder."""
from pathlib import Path
import json
import sys

composer, work = map(Path, sys.argv[1:3])
sys.path.insert(0, str(composer / "scripts"))
import render_mix_v4 as neo

bank = Path(__file__).resolve().parents[1] / "public/assets/audio/dungeon"
neo.init_worker(composer / "resources/original-sample-bank", composer / "data/instrument-calibration.json")

# 24 bars. Each letter is an eighth note slot. Digits are diatonic degrees,
# A-C continue above 9. Dashes bind, dots breathe. The third four bars are
# the bridge. Harmonic roots and accents are independent of the lead rhythm.
scores = {
    "molten": ("Boca de horno", 112, 53, "013578a",
        "muted_brass_A3 distorted_guitar_A2 picked_bass_A2 frame_tom", "0356",
        "121515426421", "11.2--1. 5-4.2-.. .1.1.6-5 2---.... 3.4-5.31 2-..1-.. 6--542.1 2-1-.... 8---7.65 4-2-3--- ..5.4.2. 5--.21.."),
    "frost": ("La grieta azul", 72, 62, "024679b",
        "vibraphone_A4 wood_flute_A4 bowed_contrabass_A1 brush_swirl", "024",
        "152614251347", "8---.9 B--A-. .5-4-- 3---.. 7-8.4. 2---.6 5--3.4 2---.. ..1-34 6--7-9 8---5- 4-2-.."),
    "grim": ("La cripta cuenta", 90, 57, "023578b",
        "small_organ_A3 choir_ah_A3 bowed_contrabass_A1 impact_low", "036",
        "115465516425", ".5---6.5 3-2----- 7---1--- ........ 5---.654 2---.37. 1-..5-6- 5------- 8--.76.. 4-6-3--- ..2---3. 7-5-...."),
    "verdant": ("Nido de helechos", 102, 60, "024579a",
        "wood_flute_A4 nylon_guitar_A3 upright_bass_v2_A2 shaker_soft", "034",
        "174451271645", ".35-68 9-8.5. 6-34-2 1--... 5-.358 A-98-6 4.32-3 5---.. 3..456 .8-67. 5-6-4. 2--3.."),
    "ash": ("La huella seca", 84, 59, "013568a",
        "dark_reed_A3 muted_guitar_A3 upright_bass_A2 ride_dark", "025",
        "126217435621", "6--.43 2-.1-- ...2-3 1---.. 6--.53 4-2... 3.2-7- 1--... .7.8.9 6--.8- 5--4-3 2---.."),
    "iron": ("Turno de noche", 126, 52, "023579a",
        "clav_A4 muted_brass_A3 electric_finger_bass_A2 rim_click", "0358",
        "141735412745", "1.51..3.2. .4.4-7.5.. 1.51..3.6. 5---.2.3.. 1.8..7.3-4 .6.5.2-... 3.3.417-5. 1----..... 5--3-6-4-- 7.8.9.8-.. 4-5-.7.83. 2---..5.2."),
    "obsidian": ("Filo doble", 108, 54, "014578b",
        "harpsichord_A4 string_ensemble_A3 pizz_string_A3 hat_short", "0247",
        "121615271245", "18.72--. 3.4-2... 81.27--. 5-3.1... 21.38-7. 6.54.2-. 17.52--. 1---.... ..5-6789 A--9.7.. .8.6.4.3 2--.7-.."),
    "sunken": ("Bajo la marea", 78, 55, "023578a",
        "ocarina_A4 harp_A4 upright_bass_A2 brush_swirl", "03",
        "137464511375", "..1--5 7---6- 3--2-1 4---.. .3-5-- 8--67- .5--32 1---.. 5--.58 9--.A- 7---8- 5-2-.."),
    "fungal": ("Bajo las esporas", 120, 58, "013579a",
        "pizz_string_A3 accordion_A3 picked_bass_A2 wood_block", "025",
        "147214361725", "1.3.2.. 5.1..76 4-.6.3. 2--.... .13.42. 7.8.56. 4..23.5 1---... 8--.9-6 7--.5-4 2.5..31 .7.2-.."),
    "backrooms": ("La planta vacía", 88, 60, "024679a",
        "prepared_piano_A3 vibraphone_A4 electric_finger_bass_A2 hat_open", "146",
        "111243271147", "3-..3-.4 3-..3-.. .7--.2-- ........ 3-..3-.4 3-..6--5 4-2---.. 1---.... .9---.7- .9---.8- 6--.4--. ..2-3..."),
    "descent": ("La escalera", 104, 55, "023578b",
        "harp_A4 prepared_piano_A3 pizz_string_A3 wood_block", "024",
        "174512636425", "853.21 7--.5. 4.65.3 2---.. 8-75.4 3.2.1. 5--.32 1--... 5.6.8- 7-..4- 2-35.4 2---.."),
    "menu": ("La primera llave", 92, 62, "023579a",
        "harp_A4 dark_reed_A3 upright_bass_A2 brush_swirl", "035",
        "145176251435", "15-3-2.. 4--.35-- .8--67-5 3---.... 15-3-2.4 6-.75-3. 2-..3--7 1---.... 8--5-67- 9---.A-8 4--3.2-- 5---...."),
    "hall": ("Los nombres", 76, 57, "024579b",
        "muted_brass_A3 small_organ_A3 bowed_contrabass_A1 frame_tom", "04",
        "164512536245", "1--3-5 6---.. 4-5-2- 3---.. 3--5-8 7--6-5 2-.432 1---.. 6-8--9 A--.8- 4--.3- 5---.."),
    "biome-select": ("El atlas", 114, 59, "023578a",
        "nylon_guitar_A3 pizz_string_A3 upright_bass_A2 wood_block", "025",
        "136724516435", "1.3.5-6. 3-..25.. .7-5.3.4 2--.1-.. .358.7-6 4-2.6--. 3--.2.5. 1---.... 8.9.5-8. 7-3.6-5. .4.32-4. 5---...."),
    "win": ("Aire libre", 116, 60, "024679b",
        "string_ensemble_A3 wood_flute_A4 upright_bass_v2_A2 shaker_soft", "034",
        "152615416254", "358--9 A--9-8 6--5.4 5---.. 568--B A-98-6 5-.432 1---.. .1-2.3 4--5-9 8---5- 3---.."),
    "lose": ("La última brasa", 68, 57, "023578a",
        "small_piano_A4 choir_ah_A3 bowed_contrabass_A1 brush_swirl", "04",
        "164312516425", "5-3-2- 1---.. .6--5- 3---.. 5--32. 4---.3 2---7- 1---.. ..3--5 6--.4- 3--2-- ......"),
}


def arrange(name, title, bpm, root, mode, ensemble, accents, chords, melody):
    lead, answer, bass, skin = ensemble.split()
    pulse = [int(c)/2 for c in accents]
    bars = melody.split()
    meter = len(bars[0])/2
    assert len(bars) == len(chords) == 12 and all(len(x)==meter*2 for x in bars), name
    parts = {key: [] for key in ("", "-near", "-chase", "-portal")}
    instruments = {}

    def pitch(degree):
        octave, index = divmod(degree-1, 7)
        return root+12*octave+int(mode[index],16)

    def play(layer, inst, role, offset, degree, duration, weight, pan=0):
        instruments[inst] = dict(sample=inst, root_midi=neo.METAS[inst]["root_midi"])
        event = dict(inst=inst, role=role, beat=b+offset, pan=pan, velocity_gain=weight,
                     kind="note" if degree is not None else "drum")
        if degree is not None:
            event.update(midi=pitch(degree), duration=duration, release=.24 if duration>.6 else .09,
                         attack=.08 if role=="pad" else .012)
        parts[layer].append(event)

    # First statement, contrasting middle, transferred reprise and open turnaround.
    for i, line in enumerate([*range(12), 9,8,11,10, 0,1,2,3, 4,5,10,7]):
        b = i*meter
        d = int(chords[line])
        low = d-7 if d <= 4 else d-14
        middle = 8 <= i < 16
        if i not in (11,15,23):
            play("", bass,"bass",0,low,meter*.48,.81)
            if i%4 in (1,2):
                play("",bass,"bass",pulse[-1],low+4,.39,.51)
        if i%4 != 3:
            for j in range(2):
                play("",answer,"pad",.06+j*.09,d+2*j,meter*.72,.46,-.34+j*.68)
        for j, c in enumerate(bars[line]):
            if c in ".-":
                continue
            n = int(c,16)
            tail = bars[line][j+1:]
            length = .5*(1+len(tail)-len(tail.lstrip("-")))
            if i in (12,13,14,15):
                n = 10-n
            if i==23 and j>=meter:
                break
            play("", answer if middle else lead, "lead",j*.5,
                 n+(7 if lead=="ocarina_A4" else 0),
                 length*.86, .95 if j==0 else .78 if j%2 else .89,-.13)
        if i >= 16 or (i%4==3 and i!=15):
            for j,t in enumerate(pulse[-2:]):
                play("", "harp_A4" if i>=16 else lead,"arp",t+.03,d+4-2*j,.32,.49,.29)
        for j,t in enumerate(pulse):
            play("-near", "muted_guitar_A3" if middle else "pizz_string_A3","motor",
                 t,d+(0,4,2,7)[j],.27,1 if not j else .65,-.23)
            play("-chase", skin,"tom",t,None,0,.88 if not j else .58,.21)
            play("-chase", bass,"ostinato",(t+.25)%meter,low+7+2*(j%2),.19,.68,.12)
        for t in (0,pulse[-1] if i%2 else meter*.5):
            play("-chase","kick_deep","kick",t,None,0,.68)
        if i%4==3:
            for t in (meter-.75,meter-.5,meter-.25):
                play("-chase","frame_tom","tom",t,None,0,.46,-.2)
        for j in range(int(meter*2)-1):
            play("-portal", "harp_A4" if i%2 else "nylon_guitar_A3","arp",
                 j*.5,d+(0,2,4,7,9,7,4,2,0)[j],.43,.71-j*.035,(-1)**j*.3)
        play("-portal",answer if i%2 else "string_ensemble_A3","lead",
             .5 if i%2 else 0,d+(4 if i%2 else 7),meter*.66,.68,.19)

    is_map = name not in ("descent","menu","hall","biome-select","win","lose")
    for suffix,events in parts.items():
        if suffix and not is_map:
            continue
        cue = dict(id=name.replace("-","_")+suffix.replace("-","_"), title=title, category="mystery",
                   bpm=bpm, beats=meter*24, instrument_map=instruments, events=sorted(events,key=lambda e:e["beat"]),
                   mix_v3=dict(target_lufs=-17,true_peak_dbfs=-2), mix=dict(echo_time=30/bpm,echo_feedback=.22))
        work.mkdir(parents=True, exist_ok=True)
        (work/(cue["id"]+".json")).write_text(json.dumps(cue),encoding="utf8")
        print(neo.render_style(cue,work),flush=True)
        filename="music-"+("biome-" if is_map else "")+name+suffix+".ogg"
        (bank/filename).write_bytes((work/(cue["id"]+".ogg")).read_bytes())


for key in sys.argv[3:] or scores:
    arrange(key, *scores[key])
