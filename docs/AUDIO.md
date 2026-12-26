# Audio runtime

`GameAudio` loads Opus assets from `public/assets/audio/dungeon/` after a player gesture. It handles mute, pause, group gain, limiting, and spatial one-shots.

Spatial pose is browser-safe: Chrome/Edge/Safari use `AudioListener`/`PannerNode` AudioParam axes (`positionX`…); Firefox still only exposes legacy `setPosition` / `setOrientation` on the listener. `applyAudioListenerPose` and `applyPannerPosition` pick the supported path so the play frame never throws after unlock.

All effects are synthesized offline at 48 kHz. The renderer reads the runtime catalog with Bun. It uses Python with NumPy, SciPy, pyloudnorm and soundfile with Ogg Opus and Vorbis support. Rebuild the effects with

```powershell
pwsh -File scripts/build-audio-pack.ps1
```

## Mix targets

| Group           |                    Runtime gain |    Asset target | Effective bus target | Use                     |
| --------------- | ------------------------------: | --------------: | -------------------: | ----------------------- |
| ambience        |                            0.60 |        -29 LUFS |            ~-39 LUFS | Cave room tone          |
| torch           |                  ambience ×0.69 |        -25 LUFS |            ~-36 LUFS | Nearby fire             |
| sfx (pickups)   |                            0.84 | -21 to -19 LUFS |            ~-26 LUFS | Keys and powers         |
| sfx (world)     |                            0.84 | -24 to -22 LUFS |     ~-31 to -30 LUFS | Doors and chests        |
| sfx (hits/ends) |                            0.84 | -25 to -18 LUFS |     ~-27 to -24 LUFS | Damage, win, lose, gate |
| stone footsteps | 0.84 group; 0.10–0.11 per asset |        -30 LUFS |             soft bed | Dry floors (left soft)  |
| wet footsteps   | 0.84 group; 0.14–0.16 per asset |        -32 LUFS |             soft bed | Water masks (left soft) |
| threat          |                            0.72 | -24 to -18 LUFS |     ~-30 to -27 LUFS | Enemy voices            |
| ui              |                            0.28 |        -32 LUFS |             soft bed | Soft menu clicks/ticks  |
| music           |                           0.288 |        -16 LUFS |            under SFX | Scene and biome beds    |

Master defaults to `0.76`. Effective level ≈ file LUFS + asset gain + group gain + master. Per-asset gains in `GameAudio` were matched to measured Opus loudness; footsteps stay intentionally quiet.

A compressor at -12 dB / 12:1 limits overlap. The exporter measures each signal, applies a soft ceiling and decodes the result to check duration, loudness and sample peaks. Sounds under 400 ms use a shorter measurement window.

## Asset map

| Asset                          | Role                                                        |
| ------------------------------ | ----------------------------------------------------------- |
| `ambience-cave`                | Looping dungeon room tone                                   |
| `dash`, `jump`, `land`         | Movement onset and landing impacts                          |
| `pickup-hand-torch-v2`         | Taking a wall torch                                         |
| `torch-crackle`                | Nearby fire one-shot                                        |
| `step-stone-a/b`               | Dry footstep variants                                       |
| `step-water-a/b`               | Wet footstep variants                                       |
| `ui-metal`                     | Heavy UI confirm                                            |
| `ui-click`                     | Default interface click                                     |
| `ui-tick`                      | Slider ticks / seed chips                                   |
| `ui-hover`                     | Soft menu hover blip                                        |
| `ui-select`                    | Primary menu / biome select                                 |
| `ui-back`                      | Back / secondary actions                                    |
| `ui-toggle`                    | Mute / CRT / checkbox toggles                               |
| `ui-deny`                      | Disabled control feedback                                   |
| `pickup-key`                   | Key pickup                                                  |
| `pickup-resolve`               | Health flask                                                |
| `pickup-time-freeze`           | Time freeze power                                           |
| `pickup-ward`                  | Luminous ward power                                         |
| `enemy-growl` / `enemy-attack` | Generic threat fallbacks                                    |
| `enemy-{kind}-v0..v2`          | Three presence takes per kind (random, no immediate repeat) |
| `enemy-{kind}-attack-v0..v2`   | Three attack takes per kind                                 |
| `enemy-{kind}-{biome}`         | Biome subspecies presence (one clip per non-ancient biome)  |
| `enemy-{kind}-attack-{biome}`  | Biome subspecies attack                                     |
| `door-open` / `door-close`     | Dungeon doors                                               |
| `chest-open` / `chest-reward`  | Chest lid + shimmer                                         |
| `damage`                       | Player hit                                                  |
| `lose`                         | Death end SFX (sting)                                       |
| `win`                          | Escape end                                                  |
| `gate-open`                    | Gate unlock / spawn                                         |
| `music-biome-*`                | Exploration bed per biome (see `docs/BIOME-MUSIC.md`)       |
| `music-biome-*-gate`           | Raised bed after four keys bind                             |
| `music-lose`                   | Death bed (`Last Wick`)                                     |
| `music-win`                    | Escape bed (`Open Air`)                                     |
| `music-menu`                   | Welcome home bed (`Threshold Ember`)                        |
| `music-hall`                   | Hall of Escapes bed (`Names in Stone`)                      |
| `music-biome-select`           | Biome picker bed (`Choose the Descent`)                     |

Regenerate synthetic UI clicks with:

```powershell
python scripts/generate-ui-sounds.py
```

Kinds: `carrion`, `goblin`, `ghost`, `ratling`, `husk`, `imp`, `zombie-orc`, `spider`, `bone-slime`, `white-eyed-shadow`, `carrion-stalker`.

`creatureVoiceForEnemy(kind)` is 1:1 with roster kind. Proximity picks from presence takes; `playEnemyHit` picks from attack takes. The active dungeon mood is on `DungeonAudioFrame.moodId` and maps via `creatureToneForMood`:

| Mood              | Tone          | Pool effect                               |
| ----------------- | ------------- | ----------------------------------------- |
| ancient           | base          | only v0–v2 (canonical species)            |
| every other biome | that biome id | skin clips double-weighted into take pool |

Each creature has a pitch range, a resonant band and a breath envelope. The filename seeds each take. Rebuild just these sounds with `build-audio-pack.ps1 -EnemyOnly`.

## Spatial behavior

`DungeonWorld.getAudioFrame()` exposes fire, key, enemy, and gate positions. Listener follows the camera. One-shots use HRTF with inverse distance.

- Torch: ref 2.2 m, max 17 m
- Pickups: ref 1.5–1.6 m, max 11–14 m
- Enemy voices: ref 1.25–2.3 m, max 13–24 m
- Doors / chest: ref 1.8–2 m, max 14–18 m
- The gate has a reference distance of 3.5 m and a maximum range of 28 m.

Audio arms on the first pointer or keyboard gesture. Interrupted asset loads retry on the next gesture.
