# Dungeon Escape score

All music is original. The score uses Game Music Composer's Neo-SPC Compact renderer, with circular mixing and one common loop clock per biome. Ancient has 32 bars. The other cues have 24. The melodies, answers, accents and harmony live in the score scripts. The mode column gives semitones above the tonic, with A and B for 10 and 11.

| Biome     | Cue                | Tonic | Mode    | BPM | Meter | Lead and response             |
| --------- | ------------------ | ----- | ------- | --: | ----- | ----------------------------- |
| Ancient   | Los cuatro dientes | D     | 023579A |  96 | 4/4   | Vibraphone and flute          |
| Molten    | Boca de horno      | F     | 013578A | 112 | 4/4   | Muted brass and guitar        |
| Frost     | La grieta azul     | D     | 024679B |  72 | 3/4   | Vibraphone and wood flute     |
| Grim      | La cripta cuenta   | A     | 023578B |  90 | 4/4   | Organ and choir               |
| Verdant   | Nido de helechos   | C     | 024579A | 102 | 3/4   | Wood flute and nylon guitar   |
| Ash       | La huella seca     | B     | 013568A |  84 | 3/4   | Dark reed and muted guitar    |
| Iron      | Turno de noche     | E     | 023579A | 126 | 5/4   | Clavinet and muted brass      |
| Obsidian  | Filo doble         | F♯    | 014578B | 108 | 4/4   | Harpsichord and strings       |
| Sunken    | Bajo la marea      | G     | 023578A |  78 | 3/4   | Ocarina and harp              |
| Fungal    | Bajo las esporas   | B♭    | 013579A | 120 | 7/8   | Pizzicato and accordion       |
| Backrooms | La planta vacía    | C     | 024679A |  88 | 4/4   | Prepared piano and vibraphone |

`BiomeScore` fades layers on the next quarter note. If a layer decodes late it starts at the exploration track's current phase. The exploration gain is 0.54. The near layer adds a relative 0.57. Pursuit keeps that layer and adds 0.81. Opening the gate replaces the two threat layers with a 0.90 response. Music bypasses the room and retains the player's volume and mute settings.

All four stereo loops decode at 22,050 Hz on higher-rate devices. The longest set is Ancient at 53.83 MiB of PCM. Changing tracks drops cached music outside the active set. The outgoing source holds its own audio during the 550 ms fade.

## Screens

The menu plays _La primera llave_, the leaderboard _Los nombres_, the picker _El atlas_ and the covered map change _La escalera_. Victory plays _Aire libre_ and defeat _La última brasa_. Screens loop independently of the dungeon threat clock.

## Rebuild

Use the installed Game Music Composer folder with its Compact bank, Python, FFmpeg and the dependencies in [Audio](AUDIO.md). Keep the two scratch folders separate.

```powershell
python -B scripts/ancient-score.py $composer .scratch/score-ancient
python -B scripts/generate-game-music.py $composer .scratch/score-other
```

Append cue IDs to the second command for a partial render, for example `frost iron menu`. Only Ogg Vorbis loops go into the runtime. Keep the original bank private. The composer's `data/soundbank-provenance.json` records the CC0 sources. Change tempo in both the arrangement and `src/audio/BiomeScore.ts` together.
