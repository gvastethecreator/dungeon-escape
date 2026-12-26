# Dungeon Escape score

## The threshold

The menu plays _La boca de la noche_, twenty bars in 3/4 at 60 BPM. A prepared piano rises a fifth from D, falls to F and waits. The wind swells backwards into a bell. The low strings slide apart, a chain of impacts accelerates, then the full D–A–F–E call finally sounds at 41 seconds. The room keeps ringing through the loop. The menu has a fixed arc and no enemy clock.

## Rooms

### Ancient · Los cuatro dientes

- The stone repeats a call that was never finished. The first five notes keep the original pitches, lengths and syncopation.
- Vibraphone, bowed bass and stone fragments answer across a 3.4-second vault. The middle drops an octave before the return in bar 25.
- Something has learned the call. The unison splits, skins run in groups of 3+3+2 and the fourth key turns the answer over to low voices.

### Frost · La grieta azul

- Each fracture crosses the ceiling before its echo reaches the floor.
- Glacier impacts excite the pulse. Glass rings in close pairs over a sliding low note. Five beats out and three back make a single fault line.
- The next step could bring the ceiling down. A reversed scrape closes in, a cascade runs downhill and strings lift the last shard into light.

### Molten · Boca de horno

- The furnace inhales before the hammer drops. Sometimes the hammer misses.
- A fire recording feeds the bellows. Two inharmonic iron bodies strike 18.5 ms apart above muted brass in 5/4.
- The press may close on the player. A rising semitone tightens, short blows crowd together and the brass opens above a final bronze resonance.

### Backrooms · La planta vacía

- A corridor comes back a quarter beat shorter. Its lights have separate clocks.
- Two drifting circuits around 60 Hz beat against a recorded fluorescent buzz. A second prepared piano answers late and flat in a very short room.
- The lights could go out before the exit. Relays slip against clipped piano, then an organ completes the call over a circuit that still drifts.

| Room      | BPM | Form            | Loop | Exploration gain during near / chase / gate |
| --------- | --: | --------------- | ---: | ------------------------------------------- |
| Ancient   |  96 | 32 × 4/4        | 80 s | 0.77 / 0.55 / 0.63                          |
| Frost     |  72 | 9 × (5/4 + 3/4) | 60 s | 0.73 / 0.56 / 0.64                          |
| Molten    | 120 | 20 × 5/4        | 50 s | 0.80 / 0.61 / 0.68                          |
| Backrooms |  90 | 24 × 4/4        | 64 s | 0.78 / 0.56 / 0.63                          |

## Other cues

These arrangements still use the original 24-bar score. The mode column gives semitones above the tonic, with A and B for 10 and 11.

| Biome    | Cue              | Tonic | Mode    | BPM | Meter | Lead and response           |
| -------- | ---------------- | ----- | ------- | --: | ----- | --------------------------- |
| Grim     | La cripta cuenta | A     | 023578B |  90 | 4/4   | Organ and choir             |
| Verdant  | Nido de helechos | C     | 024579A | 102 | 3/4   | Wood flute and nylon guitar |
| Ash      | La huella seca   | B     | 013568A |  84 | 3/4   | Dark reed and muted guitar  |
| Iron     | Turno de noche   | E     | 023579A | 126 | 5/4   | Clavinet and muted brass    |
| Obsidian | Filo doble       | F♯    | 014578B | 108 | 4/4   | Harpsichord and strings     |
| Sunken   | Bajo la marea    | G     | 023578A |  78 | 3/4   | Ocarina and harp            |
| Fungal   | Bajo las esporas | B♭    | 013579A | 120 | 7/8   | Pizzicato and accordion     |

The leaderboard plays _Los nombres_, the picker _El atlas_ and the covered map change _La escalera_. Victory plays _Aire libre_ and defeat _La última brasa_. Screens loop independently of the dungeon threat clock.

## Playback

`BiomeScore` fades layers on the next quarter note. Late decodes enter at the exploration loop's phase. The table gives multipliers for the exploration part only. The part stays at unity until the requested layer is ready. The near layer adds a relative 0.57. Pursuit keeps that layer and adds 0.81. The fourth key opens the gate, replacing both threat layers with a 0.90 response. The combined signal passes through a 0.54 gain into the music bus. Music bypasses the spatial room and retains the player's volume and mute settings. The existing mix ducks music and ambience to 66% for 450 ms on important cues including the pursuer warning, damage and gate.

All four stereo loops decode at 22,050 Hz on higher-rate devices. Ancient remains the longest set at 53.83 MiB of PCM. Changing tracks drops cached music outside the active set. The outgoing source holds its own audio during the 550 ms fade.

## Rebuild

Use the installed Game Music Composer folder with its Compact bank, Python, FFmpeg and the dependencies in [Audio](AUDIO.md). Keep the two scratch folders separate.

```powershell
python -B scripts/night-score.py $composer .scratch/score-night
python -B scripts/generate-game-music.py $composer .scratch/score-other
```

Append cue IDs for a partial render. The first command owns `menu ancient frost molten backrooms`. The second owns the other cues. Change tempo in both the arrangement and `src/audio/BiomeScore.ts` together. Only Ogg Vorbis loops go into the runtime.

The night score uses Neo-SPC Compact's calibrated samples, note engine and circular mixer with original resonators, pitch bends and seeded stereo impulse responses. The Python score writes timed events to scratch. An event stores layer, beat, voice, MIDI pitch (signed playback rate for recordings), length in beats, level, pan, attack in seconds and bend in semitones. Negative beats wrap into the previous bar. Renders use 32 kHz stereo and target −17 LUFS per layer.

## Sources

- Game Music Composer's `LICENSE-NOTES.md` and `data/soundbank-provenance.json` identify its synthesis and [Versilian Studios VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) recordings as CC0. The recorded source revision is `440300901dfe9275fd84e0b7763af1f8443ae62e`.
- [Ocular Sounds](https://ocularsounds.com/en-gr/pages/license-agreements) Room Tones, Cinematic Stone and Cinematic Fire on F supply wind, electricity, rock and fire. Keep those effects subordinate within the composition. The SFX terms allow music and game use and exclude standalone samples and Content ID registration.
- Mattia Cellotto's [Glacier Ice](https://www.asoundeffect.com/sound-library/glacier-ice/) on G supplies a crack and a slide. The [A Sound Effect licence](https://www.asoundeffect.com/license-agreement/) covers sounds incorporated into musical compositions and games for licensed users.
- Keep the banks private. As with the existing [effects](AUDIO.md#recording-sources-and-licence-records), retain the actual purchase records and seat licences with the libraries. The repository cannot establish entitlement.
