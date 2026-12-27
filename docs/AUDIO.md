# Audio runtime

`GameAudio` loads Opus assets from `public/assets/audio/dungeon/` after a player gesture. It handles mute, pause, group gain, limiting, and spatial one-shots.

Spatial pose is browser-safe: Chrome/Edge/Safari use `AudioListener`/`PannerNode` AudioParam axes (`positionX`…); Firefox still only exposes legacy `setPosition` / `setOrientation` on the listener. `applyAudioListenerPose` and `applyPannerPosition` pick the supported path so the play frame never throws after unlock.

The renderer mixes recorded layers at 48 kHz with the owner's F and G sample libraries and October Git history. Bun supplies the original creature index. It uses Python with NumPy, SciPy, pyloudnorm and soundfile with Ogg Opus and Vorbis support. Rebuild the library effects with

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
| stone footsteps | 0.84 group; 0.10–0.11 per asset |        -21 LUFS |             soft bed | Dry floors (left soft)  |
| wet footsteps   | 0.84 group; 0.14–0.16 per asset |        -22 LUFS |             soft bed | Water masks (left soft) |
| threat          |                            0.66 | -24 to -18 LUFS |     ~-30 to -27 LUFS | Enemy voices            |
| ui              |                            0.28 |        -32 LUFS |             soft bed | Soft menu clicks/ticks  |
| music           |                           0.288 |        -17 LUFS |            under SFX | Scene and biome beds    |

Master defaults to `0.76`. Effective level ≈ file LUFS + asset gain + group gain + master. Per-asset gains in `GameAudio` were matched to measured Opus loudness; footsteps stay intentionally quiet.

A compressor at -12 dB / 12:1 limits overlap. The exporter measures each signal, applies a soft ceiling and decodes the result to check duration, loudness and sample peaks. Sounds under 400 ms use a shorter measurement window.

## Asset map

| Asset                                                                                        | Role                                                        |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `ambience-cave`                                                                              | Looping dungeon room tone                                   |
| `dash`, `jump`, `land`                                                                       | Movement onset and landing impacts                          |
| `pickup-hand-torch-v2`                                                                       | Taking a wall torch                                         |
| `torch-crackle`                                                                              | Nearby fire one-shot                                        |
| `step-stone-a/b`                                                                             | Dry footstep variants                                       |
| `step-water-a/b`                                                                             | Wet footstep variants                                       |
| `ui-metal`                                                                                   | Heavy UI confirm                                            |
| `ui-click`                                                                                   | Default interface click                                     |
| `ui-tick`                                                                                    | Slider ticks / seed chips                                   |
| `ui-hover`                                                                                   | Soft menu hover blip                                        |
| `ui-select`                                                                                  | Primary menu / biome select                                 |
| `ui-back`                                                                                    | Back / secondary actions                                    |
| `ui-toggle`                                                                                  | Mute / CRT / checkbox toggles                               |
| `ui-deny`                                                                                    | Disabled control feedback                                   |
| `pickup-key`                                                                                 | Key pickup                                                  |
| `pickup-resolve`                                                                             | Health flask                                                |
| `pickup-time-freeze`                                                                         | Time freeze power                                           |
| `pickup-ward`                                                                                | Luminous ward power                                         |
| `enemy-growl` / `enemy-attack`                                                               | Generic threat fallbacks                                    |
| `enemy-{kind}-v0..v2`                                                                        | Three presence takes per kind (random, no immediate repeat) |
| `enemy-{kind}-attack-v0..v2`                                                                 | Three attack takes per kind                                 |
| `enemy-{kind}-{biome}`                                                                       | Biome subspecies presence (one clip per non-ancient biome)  |
| `enemy-{kind}-attack-{biome}`                                                                | Biome subspecies attack                                     |
| `door-open` / `door-close`                                                                   | Dungeon doors                                               |
| `chest-open` / `chest-reward`                                                                | Chest lid and latch                                         |
| `damage`                                                                                     | Centred body impact                                         |
| `hurt-claw/bite/slime/frost`                                                                 | Positional creature contact                                 |
| `hurt-spikes/fire/toxin`                                                                     | Surface contacts                                            |
| `hurt-heart/breath/air/flood`                                                                | Heart, laboured breathing, recovery and death               |
| `lose`                                                                                       | Death end SFX (sting)                                       |
| `win`                                                                                        | Escape end                                                  |
| `gate-open`                                                                                  | Gate unlock / spawn                                         |
| `music-biome-*`                                                                              | Exploration bed per biome (see `docs/BIOME-MUSIC.md`)       |
| `music-biome-*-near` and `-chase`                                                            | Threat layers                                               |
| `music-biome-*-gate`                                                                         | Door response in the portal file                            |
| `music-menu`, `music-hall`, `music-biome-select`, `music-descent`, `music-lose`, `music-win` | [Screen cues](BIOME-MUSIC.md)                               |

Regenerate the recorded UI contacts with

```powershell
python scripts/generate-ui-sounds.py
```

Kinds: `carrion`, `goblin`, `ghost`, `ratling`, `husk`, `imp`, `zombie-orc`, `spider`, `bone-slime`, `white-eyed-shadow`, `carrion-stalker`.

### Ancient, Sunken and Molten

Each uses two independent mono loops, `ambience-{biome}` and `ambience-{biome}-accent` (48 and 56.97 seconds). The second layer is quieter. Their combined gain follows the existing map level. The nine `{biome}-spot0..8` clips follow fires, hanging chains and cages, gate hardware, masonry and liquid masks. The last one needs 38 seconds of calm. Room size changes the interval. Hunting lowers the ambience bus and delays the next event.

Ancient uses one `ancient-{kind}.opus` per species. Each contains three 1.4 s slots per action in this order — idle, alert, hunt, attack, hurt, death, movement. The mixer skips the last selection on each action. It follows the actor's awareness, impacts and stride. Pursuers layer a second breath under calls and keep the chain on alternate steps. The bank and long beds decode at 22.05 kHz on devices with a higher context rate. Map changes release obsolete banks.

These assets were generated with [ElevenLabs Sound Effects v3](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert) under a [paid commercial licence](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform). Keep the prompts, receipts and 48 kHz masters outside the deploy package. The library renderer leaves these files intact.

Other biomes still mix the v0–v2 presence and attack recordings with their own double-weighted skin. `build-audio-pack.ps1 -EnemyOnly` rebuilds these library creatures.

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

`scripts/enemy-audio-sources.ts` indexes the historical October recordings in Git revision `d330daa`. The active cuts, alternate casting and animal sessions are in `scripts/dungeon-foley.py`. It excludes the historical Evilbanana, Triune and CreaturesDesigned sources. Rodent, otter, meerkat, bobcat, leopard and bat takes come from the raw sessions. Creature calls retain the performance's own breath with a filtered double and a quieter material contact. The list records the applicable licence families, not proof of purchase.

## Player lines

**Player lines** in Audio is on by default. The 32 mono Opus files use [Callum](https://elevenlabs.io/app/voice-library?voiceId=N2lVS1w4EtoT3dr4eOWO) from ElevenLabs, voice ID `N2lVS1w4EtoT3dr4eOWO`, with Multilingual v2. Generated on an active Creator subscription under the [commercial terms](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform). The audio pack script does not generate these recordings. They are band-limited to 176–4900 Hz with soft saturation and 10-bit quantization before encoding. The dry voice stays centered on the effects bus. The room send follows the dungeon.

`PlayerLines` selects files 01–10 for ordinary shotgun kills, 11–15 for multiple kills, 16–20 for large creatures or elites, 21–24 for the last shell and 25–32 for a phoenix revival. A multiple kill takes precedence over the last shell. The first shotgun kill and multiple kills always qualify. Other shotgun kills have a 25% chance. Playback starts 540–700 ms after the trigger, with at least 12 seconds between starts. Nearby threats, the gate, heavy damage and leaving active play take priority. An expired cue is discarded.

## Timing

The first shotgun pump starts 390 ms after pickup. An earlier shot cancels it, including during decode. The normal cycle and casing timings stay unchanged. The four keys add a material contact over the common lock recording. The freeze clock drives two fracture warnings and the final break. Other timed effects use a single quiet release when their simulation clock crosses two seconds remaining (1.8 for the pulse). Renewing a power rearms its release. Triggered impacts such as a phoenix rescue or a pulse use the game event directly.
