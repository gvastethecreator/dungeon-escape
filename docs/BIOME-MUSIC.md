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

### Grim · La cripta cuenta

- The organ stops but the vault keeps counting.
- A small organ presses against a detuned fifth. A choir answers high in the vault, then changes register halfway through the procession.
- The voices converge on one pitch before the pursuit sets a second bell against the tread. The gate restores the missing procession.

### Verdant · Nido de helechos

- The roots are tightening around a pulse that keeps landing early.
- Seed-like harp attacks pass into glass. A wooden flute hangs over the gaps and a reversed gust anticipates each return.
- The flute and a rising string squeeze the space shut. Two groups of three interlock with five plucked notes until the gate lifts the flute clear.

### Ash · La huella seca

- A march continues without its downbeat.
- Wind passes through a broken reed. A bent double and the resonance of bronze leave separate trails in the dust.
- Someone is breathing where the first step should be. The hunt fills the missing beats with stone and hide. The gate leaves a distant voice.

### Iron · Diente perdido

- The seventh tooth slips on each turn of a nine-beat wheel.
- A hard clavinet attack trails pitched iron. The counterweight falls in pitch between the blows.
- The wheel is about to catch. Two pitches cross, then the teeth lock into rapid pairs. The gate releases a brass answer.

### Obsidian · El otro filo

- The reflection appears before the object.
- A short glass swell precedes each plucked wire by 0.34 beats. The reflected contour reverses in the middle.
- Two bowed notes close like blades. Wire strikes between the running pulses until the exit lets the strings sustain.

### Sunken · Bajo la marea

- The surface keeps slipping away.
- Two slow swells trade octaves beneath an ocarina. The submerged parts lose upper harmonics above 690 Hz.
- The last air escapes in triplets. The gate alone lets an unfiltered harp and choir break the surface.

### Fungal · Bajo las esporas

- Four growths pass an infection around a ring. Each reply comes from a different side.
- A plucked string starts a second body ringing with stretched partials and a rising pitch. Groups of seven eighths shed notes and grow back.
- The intervals contract into a rapid pulse. At the gate the flute holds one note above the ring.

### Flesh Inferno · Grinding Teeth

- Two palm-muted low Bs jump to F, slip down to C and snap back to B. The two guitars have different pick attacks and tuning.
- The bass doubles the riff an octave down. Mechanical strikes answer the short rests. The chase adds a bent upper voice and fills the gaps between kick hits.
- The fourth key brings the riff up an octave over double kicks. The band fades at the threshold, leaving room for the victory cue.

## Screen cues

- **Picker** · Three stops of the dial pick out the call in harp and bronze. The suspended low note moves when the dial returns.
- **Hall** · A procession of wordless voices answers from the gallery an octave above the first statement.
- **Descent** · Two overlapping bows exchange registers over a stone scrape. The 36-second loop can fade at any point. Keep it running while the map is drawn and the world warms up.
- **Pause** · Only the call's frozen after-image remains. Opening the panel saves the biome and its playback phase. Closing it restores the same point, including an open gate.
- **Defeat** · Request `lose` at the lethal hit. The subject sinks under the room, one impact starts at 2.70 seconds and only the tail from 8 seconds onward repeats. The playback offset accounts for time spent decoding. Repeating the request when the panel appears leaves it alone.
- **Victory** · The minor third opens to major on the return. The bass leaves before the last phrase.

Use `GameAudio.setMusicTrack` once per screen on entry. Use `setPauseMusic(open)` for the play panel. World muting and pointer lock remain independent. Screen crossfades last 550 ms once the incoming loop is ready.

## Loop clock and balance

| Room      | BPM | Form            |    Loop | Exploration gain during near / chase / gate |
| --------- | --: | --------------- | ------: | ------------------------------------------- |
| Ancient   |  96 | 32 × 4/4        |    80 s | 0.77 / 0.55 / 0.63                          |
| Frost     |  72 | 9 × (5/4 + 3/4) |    60 s | 0.73 / 0.56 / 0.64                          |
| Molten    | 120 | 20 × 5/4        |    50 s | 0.80 / 0.61 / 0.68                          |
| Backrooms |  90 | 24 × 4/4        |    64 s | 0.78 / 0.56 / 0.63                          |
| Grim      |  90 | 24 × 4/4        |    64 s | 0.84 / 0.58 / 0.63                          |
| Verdant   | 108 | 24 × 3/4        |    40 s | 0.84 / 0.62 / 0.66                          |
| Ash       |  84 | 14 × 5/4        |    50 s | 0.81 / 0.60 / 0.66                          |
| Iron      | 120 | 12 × 9/4        |    54 s | 0.83 / 0.59 / 0.64                          |
| Obsidian  | 108 | 30 × 3/4        |    50 s | 0.81 / 0.57 / 0.64                          |
| Sunken    |  80 | 18 × 4/4        |    54 s | 0.79 / 0.59 / 0.68                          |
| Fungal    | 120 | 24 × 7/8        |    42 s | 0.85 / 0.60 / 0.63                          |
| Inferno   | 150 | 64 × 4/4        | 102.4 s | 1.10 / 1.17 / 1.26                          |

## Playback

`BiomeScore` fades layers on the next quarter note. Late decodes enter at the exploration loop's phase. The table gives multipliers for the exploration part only. The part stays at unity until the requested layer is ready. The near layer adds a relative 0.57. Pursuit keeps that layer and adds 1.56. The fourth key opens the gate, replacing both threat layers with a 0.90 response (0.48 in Inferno to keep the low riff in front). The combined signal passes through a 0.54 gain into the music bus. Music bypasses the spatial room and retains the player's volume and mute settings. The existing mix ducks music and ambience to 66% for 450 ms on important cues including the pursuer warning, damage and gate.

All four stereo loops decode at 22,050 Hz on higher-rate devices. Inferno loads three loops on entry (51.68 MiB of PCM) and requests the fourth when the gate opens (68.91 MiB total). Its music drops to 54% for nearby warnings, spoken lines and gate breaths. Gunfire uses the usual 66% cue dip on this score without the initial 32% cut. In Inferno, player lines play at 1.5 times their usual gain. During a line the shotgun report plays at 0.16 and the pump at 0.42 instead of 1 and 0.92. The low impact and enemy warnings keep their existing levels. Changing tracks drops cached music outside the active set. The outgoing source holds its own audio during the 550 ms fade.

## Rebuild

Flesh Inferno uses original offline synthesis for all four music parts, both ambience loops and nine positional sounds. The guitars use a plucked-string model, nonlinear amplifier stages and a synthetic speaker response. The arrangement uses no recorded samples. Keep the four 22,050 Hz Vorbis files at exactly 2,257,920 frames each so that the layers stay in phase.

For the earlier maps and screen cues, use the installed Game Music Composer folder with its Compact bank, Python and the dependencies in [Audio](AUDIO.md).

```powershell
python -B scripts/night-score.py $composer .scratch/score-night
```

Append cue IDs for a partial render. For example, append `grim iron:chase sunken:bed` for the complete Grim score, the Iron pursuit and the Sunken exploration loop. Use `menu biome-select hall descent pause lose win` for the screens. Change tempo in both the arrangement and `src/audio/BiomeScore.ts` together. Only Ogg Vorbis loops go into the runtime.

The night score uses Neo-SPC Compact's calibrated samples, note engine and circular mixer with original resonators, pitch bends and seeded stereo impulse responses. The Python score writes timed events to scratch. An event stores layer, beat, voice, MIDI pitch (signed playback rate for recordings), length in beats, level, pan, attack in seconds and bend in semitones. Negative beats wrap into the previous bar. Renders use 32 kHz stereo and target −17 LUFS per layer.

## Sources

- Game Music Composer's `LICENSE-NOTES.md` and `data/soundbank-provenance.json` identify its synthesis and [Versilian Studios VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) recordings as CC0. The recorded source revision is `440300901dfe9275fd84e0b7763af1f8443ae62e`.
- [Ocular Sounds](https://ocularsounds.com/en-gr/pages/license-agreements) Room Tones, Cinematic Stone and Cinematic Fire on F supply wind, electricity, rock and fire. Keep those effects subordinate within the composition. The SFX terms allow music and game use and exclude standalone samples and Content ID registration.
- Mattia Cellotto's [Glacier Ice](https://www.asoundeffect.com/sound-library/glacier-ice/) on G supplies a crack and a slide. The [A Sound Effect licence](https://www.asoundeffect.com/license-agreement/) covers sounds incorporated into musical compositions and games for licensed users.
- Keep the banks private. As with the existing [effects](AUDIO.md#recording-sources-and-licence-records), retain the actual purchase records and seat licences with the libraries. The repository cannot establish entitlement.
