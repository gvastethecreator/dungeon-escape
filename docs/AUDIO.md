# Audio runtime

`GameAudio` loads Opus assets from `public/assets/audio/dungeon/` after a player gesture. It handles mute, pause, group gain, limiting, and spatial one-shots.

Spatial pose is browser-safe: Chrome/Edge/Safari use `AudioListener`/`PannerNode` AudioParam axes (`positionX`…); Firefox still only exposes legacy `setPosition` / `setOrientation` on the listener. `applyAudioListenerPose` and `applyPannerPosition` pick the supported path so the play frame never throws after unlock.

The renderer mixes recorded layers at 48 kHz with the owner's F and G sample libraries and October Git history. It uses Python with NumPy, SciPy, pyloudnorm and soundfile with Ogg Opus and Vorbis support. Rebuild the library effects with

```powershell
pwsh -File scripts/build-audio-pack.ps1
```

## Mix targets

| Group           |                    Runtime gain |    Asset target | Effective bus target | Use                     |
| --------------- | ------------------------------: | --------------: | -------------------: | ----------------------- |
| ambience        |                            0.52 |        -29 LUFS |            ~-39 LUFS | Cave room tone          |
| torch           |                  ambience ×0.69 |        -25 LUFS |            ~-36 LUFS | Nearby fire             |
| sfx (pickups)   |                            0.84 | -21 to -19 LUFS |            ~-26 LUFS | Keys and powers         |
| sfx (world)     |                            0.84 | -24 to -22 LUFS |     ~-31 to -30 LUFS | Doors and chests        |
| sfx (hits/ends) |                            0.84 | -25 to -18 LUFS |     ~-27 to -24 LUFS | Damage, win, lose, gate |
| player boots    |      0.84 group, 0.26 per asset |   -22 LUFS bank |      varies by speed | Seven materials         |
| world steps     | 0.84 group, 0.10–0.16 per asset | -22 to -20 LUFS |             soft bed | Creatures and props     |
| threat          |                            0.66 | -24 to -18 LUFS |     ~-30 to -27 LUFS | Enemy voices            |
| ui              |                            0.28 |        -32 LUFS |             soft bed | Soft menu clicks/ticks  |
| music           |                           0.288 |        -17 LUFS |            under SFX | Scene and biome beds    |

Master defaults to `0.76`. Effective level ≈ file LUFS + asset gain + group gain + master. Per-asset gains in `GameAudio` were matched to measured Opus loudness; footsteps stay intentionally quiet.

A compressor at -12 dB / 12:1 limits overlap. The exporter measures each signal, applies a soft ceiling and decodes the result to check duration, loudness and sample peaks. Sounds under 400 ms use a shorter measurement window.

## Asset map

| Asset                                                                                        | Role                                                   |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `ambience-cave`                                                                              | Looping dungeon room tone                              |
| `dash`, `jump`, `land`                                                                       | Movement onset and landing impacts                     |
| `pickup-hand-torch-v2`                                                                       | Unused wall pickup recording                           |
| `torch-crackle`                                                                              | Nearby fire one-shot                                   |
| `player-boots`                                                                               | Player contacts and landings, four cuts per material   |
| `step-stone-a/b`                                                                             | Dry footstep variants                                  |
| `step-water-a/b`                                                                             | Wet footstep variants                                  |
| `ui-metal`                                                                                   | Heavy UI confirm                                       |
| `ui-click`                                                                                   | Default interface click                                |
| `ui-tick`                                                                                    | Slider ticks / seed chips                              |
| `ui-hover`                                                                                   | Soft menu hover blip                                   |
| `ui-select`                                                                                  | Primary menu / biome select                            |
| `ui-back`                                                                                    | Back / secondary actions                               |
| `ui-toggle`                                                                                  | Mute / CRT / checkbox toggles                          |
| `ui-deny`                                                                                    | Disabled control feedback                              |
| `pickup-key`                                                                                 | Key pickup                                             |
| `pickup-resolve`                                                                             | Health flask                                           |
| `pickup-time-freeze`                                                                         | Time freeze power                                      |
| `pickup-ward`                                                                                | Luminous ward power                                    |
| `enemy-growl` / `enemy-attack`                                                               | Generic threat fallbacks                               |
| `{biome}-{kind}`                                                                             | Three variations for each of seven actions per species |
| `door-open` / `door-close`                                                                   | Dungeon doors                                          |
| `chest-open` / `chest-reward`                                                                | Chest lid and latch                                    |
| `damage`                                                                                     | Centred body impact                                    |
| `hurt-claw/bite/slime/frost`                                                                 | Positional creature contact                            |
| `hurt-spikes/fire/toxin`                                                                     | Surface contacts                                       |
| `hurt-heart/breath/air/flood`                                                                | Heart, laboured breathing, recovery and death          |
| `lose`                                                                                       | Death end SFX (sting)                                  |
| `win`                                                                                        | Escape end                                             |
| `gate-open`                                                                                  | Gate unlock / spawn                                    |
| `music-biome-*`                                                                              | Exploration bed per biome (see `docs/BIOME-MUSIC.md`)  |
| `music-biome-*-near` and `-chase`                                                            | Threat layers                                          |
| `music-biome-*-gate`                                                                         | Door response in the portal file                       |
| `music-menu`, `music-hall`, `music-biome-select`, `music-descent`, `music-lose`, `music-win` | [Screen cues](BIOME-MUSIC.md)                          |

Regenerate the recorded UI contacts with

```powershell
python scripts/generate-ui-sounds.py
```

Kinds: `carrion`, `goblin`, `ghost`, `ratling`, `husk`, `imp`, `zombie-orc`, `spider`, `bone-slime`, `white-eyed-shadow`, `carrion-stalker`.

### Map ambience and creature banks

Each map uses two loops, `ambience-{biome}` and `ambience-{biome}-accent`. Flesh Inferno uses two 32-second stereo loops of synthesized furnace air and pulsing membranes. Earlier maps use independent mono loops (48 and 56.97 seconds). The second layer is quieter. Their combined gain follows the existing map level. The nine `{biome}-spot0..8` clips follow fires, hanging chains and cages, gate hardware, masonry and liquid masks. The last one needs 38 seconds of calm. Room size changes the interval. Hunting lowers the ambience bus and delays the next event.

Ancient uses one `ancient-{kind}.opus` per species. Each contains three 1.4 s slots per action in this order — idle, alert, hunt, attack, hurt, death, movement. The mixer skips the last selection on each action. It follows the actor's awareness, impacts and stride. Pursuers layer a second breath under calls and keep the chain on alternate steps. The bank and long beds decode at 22.05 kHz on devices with a higher context rate. Map changes release obsolete banks.

These assets were generated with [ElevenLabs Sound Effects v3](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert) under a [paid commercial licence](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform). Keep the prompts, receipts and 48 kHz masters outside the deploy package. The library renderer leaves these files intact.

Ten more maps each have eleven compact banks. Flesh Inferno draws each species from its original bank according to `INFERNO_ROSTER`. After changing approved Ancient banks or Foley, rebuild the map casts with FFmpeg on the path and format the generated offsets.

```powershell
python -B scripts/creature-banks.py
bunx --no-install oxfmt --write src/audio/CreatureCuts.generated.json
```

Each cast has its own body sizes, throat resonances and surface contacts. The millisecond offsets keep short takes separate after silence trimming. Commit offsets and banks together. The two generic enemy cues still use the October archive.

## Spatial behavior

`DungeonWorld.getAudioFrame()` exposes fire, key, enemy, and gate positions. The listener follows the camera. World effects use HRTF, rear treble damping, grid obstruction and a shared room response. Player and enemy steps share the floor material. Water masks override stone, ice, sand, moss, metal or carpet.

`RoomField` measures each room's floor, perimeter and openings from the dungeon grid. Eight rays update when the listener changes cells. Decay uses a 4.4 m ceiling, biome absorption, open portal losses and reduced diffusion in narrow passages. Early reflections travel at 343 m/s from visible wall faces. Four taps serve the shotgun and four serve other impacts. The shotgun fades from 135 to 245 ms to keep its recorded tail out of the simulation.

`RoomReverb` feeds a short stereo diffuser into eight coupled delays. The return glides across doorways and ducks for the pursuer. Occluded sources use a shared, bounded grid search to arrive from the first visible bend. The source room affects their tone and send level. Connect a player line in parallel to `GameAudio.playerVoiceRoomSend()` while the world is active. Music, UI sounds and the heartbeat stay dry.

- Torch: ref 2.2 m, max 17 m
- Pickups: ref 1.5–1.6 m, max 11–14 m
- Enemy voices: ref 1.25–2.3 m, max 13–24 m
- Doors / chest: ref 1.8–2 m, max 14–18 m
- The gate has a reference distance of 3.5 m and a maximum range of 28 m.

Audio arms on the first pointer or keyboard gesture. Interrupted asset loads retry on the next gesture.

## Recording sources and licence records

The game uses edited, mixed effects. The raw libraries stay on the owner's machine. The following are the relevant provider terms. Keep the purchase receipts, user counts and download certificates with the source libraries. The repository cannot establish the owner's entitlements. Check those records before distributing the game. Do not redistribute the source recordings separately.

| Material                                                                                                          | Original source                                                                                                                | Licence reference                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Boots, carpet, vegetation, stone, room air, fire, cave and spider                                                 | Ocular Sounds, All-Round Footsteps, Room Tones, Cinematic Stone, Cinematic Fire, Fantasy Ambiences and Monsters & Creatures    | [Ocular commercial project licences](https://ocularsounds.com/en-gr/pages/license-agreements)                                                                                                                                                     |
| Heartbeat, jacket, bell, running water, ceramic, ratchet, glass friction, leather                                 | BOOM ONE and Magic Alchemy                                                                                                     | [BOOM media licence](https://www.boomlibrary.com/terms-conditions-regular-pre-pirze-draw/)                                                                                                                                                        |
| Pump shotgun, body, bone, friendly creatures                                                                      | Ovani Sound, Guns, Body Horror and Friendly Creatures                                                                          | [Ovani terms linked from the packs](https://ovanisound.com/policies/terms-of-service)                                                                                                                                                             |
| Humanoid voices                                                                                                   | Epic Stock Media, Humanoid Creatures 3 and 4                                                                                   | [Epic Stock Media commercial game licence](https://epicstockmedia.com/pricing)                                                                                                                                                                    |
| Animal performances and glacial cracks                                                                            | Mattia Cellotto, Animal Hyperrealism I and II, Glacier Ice                                                                     | [Animal recordings](https://www.asoundeffect.com/sound-library/animal-hyperrealism-vol-ii-x2/), [Glacier Ice](https://www.asoundeffect.com/sound-library/glacier-ice/), [A Sound Effect licence](https://www.asoundeffect.com/license-agreement/) |
| Breathing (Blastwave FX Body Noises), keys, debris, chain, pages, latches, impacts, slide, castle lock and casing | Big Room Sound Essential Foley Sounds and Combat, Field & Foley Medieval Essentials, Blastwave FX Bullets, Casings and Impacts | [Splice sounds and creative works](https://splice.com/terms), [Big Room Sound library](https://splice.com/sounds/packs/big-room-sound/brs-foley/samples). Match each local pack to its actual distributor and certificate.                        |

`scripts/enemy-audio-sources.ts` lists the generic cues from revision `d330daa`. The map casts use the approved Ancient recordings and material contacts in the runtime pack. The list records the applicable licence families, not proof of purchase.

## Player lines

**Player lines** in Audio is on by default. The library contains 71 phrases in 79 mono Opus files. The recordings use [Hank](https://elevenlabs.io/app/voice-lab?voiceId=JvQc4WSE883D5feXnY4j), a private ElevenLabs Voice Design voice (ID `JvQc4WSE883D5feXnY4j`). We generated the recordings with Multilingual v2 on an active Creator subscription under the [commercial terms](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform). The audio pack script does not generate them. Strong saturation, a 110–3600 Hz band and 8-bit quantization give the voice its grain. Each recording targets −21.5 LUFS. The voice stays centered on the effects bus and sends 7.5% to the current room. The files contain no added reverb.

`PlayerLines` selects 01–24 for shotgun kills, 25–32 for rebirth, 33–41 for keys and gates, 42–47 for weapons and ammunition, 48–51 and 54–65 for powers, 67 for the map, and 68–72 for breakage, jams and bites. The library retains 52 and 53 outside the pickup rotation. There is no recording 66. Each group cycles through every phrase before repeating. Eight phrases alternate performances using the `-b` suffix. Both takes share one place in the rotation.

The map prefetch queue loads the new lines. Pickup cues start at hand contact and allow the pickup sound to finish. The target is seven lines per ten pickups. Each run starts with five credits. Every pickup adds seven, up to 40. Starting a pickup line costs ten. Consecutive lines are possible, but only eligible items with a free queue can trigger one. A pickup can wait up to 2.8 seconds for a safe gap or decoding. Bites always qualify. The first shotgun kill and multiple kills always qualify, with one chance in four for other kills. A multiple kill takes precedence over the last shell. The first approach to an open gate can trigger a line. The gun jam takes priority over the exit line.

Non-pickup cues normally need 12 seconds since the last line. Shotgun kills, rebirths and bites can qualify after six seconds. Repeating a non-pickup occasion requires 30 seconds. A creature warning can delay these cues by up to 1.5 seconds. Nearby enemies, heavy damage, menus and pause silence playback. The bite reaction follows its own damage. Gate and fourth-key lines can play near the gate.

## Timing

The player bank packs stone, water, ice, metal, sand, moss and carpet in that order. Each set has four 200 ms slots with 180 ms of close boot, strap and buckle. Odd multiples of π in the controller stride plant the right foot. Travel speed sets weight and pitch. Stairs follow the passage contact signal. A landing takes priority over the next close step. Sliding has one short onset that stops when contact or travel ends. Missed contacts never play after a late decode.

The sun blessing uses one continuous edit of two ElevenLabs Sound Effects v3 recordings. The map queue preloads three cuts. Target lock starts `sun-charge`, then `sun-fall` takes over at 195 ms. Only confirmed `sunlight` starts `sun-strike` at 330 ms. It sweeps along the floor at the victim's position and evaporates over 1.42 seconds. Losing the target fades the approach. The first two cues lower music and ambience while preserving master and effects settings. The Foley script leaves the player bank and solar recordings intact.

The expiry bell waits for the active wave to finish while the blessing is still running. The mixer suppresses generic fluid sounds within two tiles of the sear for its first 400 ms. Fluid contacts carry no source ID. Weapon cues keep their own timing.

Fire Shells add one `hurt-fire` ignition at the muzzle and one `release-hand-torch` crackle at pellet arrival (100 ms). Both follow the voice attenuation in Inferno. The pump starts at 220 ms and the casing lands at 1130 ms. The ground effect has no audio loop.

The first shotgun pump starts 390 ms after pickup. An earlier shot cancels it, including during decode. The 780 ms pump cycle includes a casing bounce. A 460 ms reload uses cloth, a brass rattle and the receiver click for each shell. The hand torch crackles at 5, 3.5 and 1.45 seconds remaining. Each crackle is softer than the last. The release cue plays as the flame goes out. The four keys add a material contact over the common lock recording. The freeze clock drives two fracture warnings and the final break. Other timed effects use a single quiet release when their simulation clock crosses two seconds remaining (1.8 for the pulse). Renewing a power rearms its release. Triggered impacts such as a phoenix rescue or a pulse use the game event directly.
