import { PlayerLines } from "../src/audio/PlayerLines";
import { describe, expect, spyOn, test } from "bun:test";
import {
  CREATURE_TONES,
  CREATURE_VOICES,
  GameAudio,
  applyAudioListenerPose,
  applyPannerPosition,
  routeSpatialStereo,
  creatureToneForMood,
  musicTrackForBiome,
  type AudioCue,
} from "../src/audio/GameAudio";
import { audioAssetCount, getAudioAsset } from "../src/audio/AudioAssetCatalog";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import { ENEMY_ROSTER } from "../src/world/EnemySpriteAtlas";
import { creatureVoiceForEnemy } from "../src/world/DungeonWorld";

const CUES: AudioCue[] = [
  "ui",
  "uiClick",
  "uiTick",
  "uiHover",
  "uiSelect",
  "uiBack",
  "uiToggle",
  "uiDeny",
  "mode",
  "metal",
  "spawn",
  "step",
  "pickup",
  "damage",
  "win",
  "lose",
  "enemyGrowl",
  "enemyAttack",
  "torch",
  "gate",
];

describe("GameAudio dungeon soundscape", () => {
  test("exposes music, ambience, and enemy cue API without requiring unlock", () => {
    const audio = new GameAudio();
    expect(audio.isMuted).toBe(false);
    expect(audio.isUnlocked).toBe(false);

    // Safe no-ops before AudioContext exists.
    for (const cue of CUES) audio.play(cue);
    audio.setThreatDistance(4);
    audio.setThreatDistance(null);
    audio.tick(0.016);
    audio.playFootstep("water");
    audio.playDoor("open", { x: 0, y: 1, z: 0 });
    audio.playChest({ x: 0.5, y: 1, z: -0.5 }, true);
    audio.playPickup({ kind: "time-freeze", position: { x: 1, y: 1, z: 0 } });
    audio.playPickup({ kind: "luminous-ward", position: { x: 1, y: 1, z: 0 } });
    audio.playPickup({
      kind: "annihilation-pulse",
      position: { x: 1, y: 1, z: 0 },
    });
    audio.playAnnihilationPulse({ x: 1, y: 1, z: 0 });
    audio.playCullBrandKill({ x: 1, y: 1, z: 0 });
    audio.playShotgunFire({ x: 1, y: 1, z: 0 });
    audio.playShotgunFire({ x: 1, y: 1, z: 0 }, { pump: true });
    audio.playShotgunDry({ x: 1, y: 1, z: 0 });
    audio.playPickup({ kind: "shotgun", position: { x: 1, y: 1, z: 0 } });
    audio.playPhoenixRevive({ x: 1, y: 1, z: 0 });
    audio.playEnemyHit({ x: 1.2, y: 1, z: -2 });
    audio.setMusicTrack("menu");
    expect(audio.currentMusic).toBe("menu");
    audio.setMusicTrack("win");
    audio.setMusicTrack("lose");
    audio.setMusicTrack("biome-fungal");
    expect(audio.currentMusic).toBe("biome-fungal");
    audio.setMusicTrack(null);
    expect(audio.currentMusic).toBe(null);
    expect(audio.isMusicMuted).toBe(false);
    audio.setMusicVolume(0.35);
    audio.setEffectsVolume(0.8);
    expect(audio.currentMusicVolume).toBe(0.35);
    expect(audio.currentEffectsVolume).toBe(0.8);
    audio.setGroupVolume("sfx", 0.5);
    expect(audio.toggleMusicMuted()).toBe(true);
    expect(audio.isMusicMuted).toBe(true);
    audio.setMusicMuted(false);
    expect(audio.isMusicMuted).toBe(false);
    audio.setPaused(true);
    audio.setPaused(false);

    expect(audio.toggleMuted()).toBe(true);
    expect(audio.isMuted).toBe(true);
    audio.setMuted(false);
    audio.dispose();
  });

  test("source includes asset groups, limiting, and spatial source configuration", async () => {
    const source = await Bun.file(new URL("../src/audio/GameAudio.ts", import.meta.url)).text();
    const catalog = await Bun.file(
      new URL("../src/audio/AudioAssetCatalog.ts", import.meta.url),
    ).text();
    expect(catalog).toContain("ambience-cave.opus");
    expect(source).toContain("DynamicsCompressor");
    expect(source).toContain('panningModel = "HRTF"');
    expect(source).toContain("setGroupVolume");
    expect(source).toContain("syncWorld");
    expect(catalog).toContain("enemyGrowl");
    expect(catalog).toContain("enemyAttack");
    expect(source).toContain("setThreatDistance");
    expect(catalog).toContain("step-water-a.opus");
    expect(catalog).toContain("door-open.opus");
    expect(catalog).toContain("pickup-time-freeze.opus");
    expect(catalog).toContain("pickup-ward.opus");
    expect(catalog).toContain("chest-open.opus");
    expect(catalog).toContain("shotgun-fire.opus");
    expect(catalog).toContain("shotgun-pump.opus");
    expect(catalog).toContain("pickup-shotgun-v2.opus");
    expect(catalog).toContain("win.opus");
    expect(catalog).toContain("lose.opus");
    expect(catalog).toContain("music-menu.ogg");
    expect(catalog).toContain("music-hall.ogg");
    expect(catalog).toContain("music-biome-select.ogg");
    expect(catalog).toContain("music-win.ogg");
    expect(catalog).toContain("music-lose.ogg");
    expect(getAudioAsset("music-biome-backrooms").file).toBe("music-biome-backrooms.ogg");
    expect(getAudioAsset("music-biome-backrooms-gate").file).toBe(
      "music-biome-backrooms-portal.ogg",
    );
    expect(catalog).toContain("ui-click.opus");
    expect(catalog).toContain("ui-tick.opus");
    expect(catalog).toContain("ui-hover.opus");
    expect(catalog).toContain("ui-select.opus");
    expect(source).toContain("setMusicTrack");
    expect(source).toContain('group === "music"');
    expect(source).toContain("audioAssetForPickup");
    expect(source).toContain("playShotgunFire");
    expect(source).toContain("playShotgunDry");
    expect(source).toContain('"shotgun-dry"');
    expect(source).toContain('pickup.kind === "shotgun"');
    expect(source).toContain("CreatureTakeSelector");
    expect(source).toContain("creatureTakes.select");
    expect(source).not.toContain("lastCreatureTake");
    expect(source).toContain("creatureToneForMood");
    expect(catalog).toContain("buildEnemyThreatAssets");
    expect(catalog).toContain("creatureBank");
    expect(source).toContain("take.offset, take.duration");
    expect(source).not.toContain(".opus");
    // Firefox AudioListener lacks positionX; pose must fall back to setPosition.
    expect(source).toContain("applyAudioListenerPose");
    expect(source).toContain("applyPannerPosition");
    expect(source).toContain("setPosition");
    expect(source).toContain("setOrientation");
  });

  test("listener pose uses AudioParam axes when present", () => {
    const calls: string[] = [];
    const param = (name: string) => ({
      setValueAtTime(value: number, startTime: number) {
        calls.push(`${name}:${value}@${startTime}`);
      },
    });
    const path = applyAudioListenerPose(
      {
        positionX: param("px"),
        positionY: param("py"),
        positionZ: param("pz"),
        forwardX: param("fx"),
        forwardY: param("fy"),
        forwardZ: param("fz"),
        setPosition() {
          calls.push("legacy-position");
        },
      },
      { x: 1, y: 2, z: 3 },
      { x: 0, y: 0, z: -1 },
      0.5,
    );
    expect(path).toBe("modern");
    const routes: number[][] = [];
    const splitter = {
      connect(_output: AudioNode, from: number, to: number) {
        routes.push([from, to]);
      },
    } as ChannelSplitterNode;
    const merger = {} as ChannelMergerNode;
    for (const reflected of [false, true, false]) routeSpatialStereo(splitter, merger, reflected);
    expect(routes).toEqual([
      [0, 0],
      [1, 1],
      [0, 1],
      [1, 0],
      [0, 0],
      [1, 1],
    ]);
    expect(calls).toEqual([
      "px:1@0.5",
      "py:2@0.5",
      "pz:3@0.5",
      "fx:0@0.5",
      "fy:0@0.5",
      "fz:-1@0.5",
    ]);
  });

  test("listener pose falls back to legacy Cartesian helpers for Firefox", () => {
    const calls: string[] = [];
    const path = applyAudioListenerPose(
      {
        setPosition(x, y, z) {
          calls.push(`pos:${x},${y},${z}`);
        },
        setOrientation(fx, fy, fz, ux, uy, uz) {
          calls.push(`ori:${fx},${fy},${fz},${ux},${uy},${uz}`);
        },
      },
      { x: 4, y: 5, z: 6 },
      { x: 0, y: 0, z: -1 },
      1,
    );
    expect(path).toBe("legacy");
    expect(calls).toEqual(["pos:4,5,6", "ori:0,0,-1,0,1,0"]);
  });

  test("panner pose prefers AudioParam axes and falls back to setPosition", () => {
    const modernCalls: string[] = [];
    expect(
      applyPannerPosition(
        {
          positionX: {
            setValueAtTime(value, startTime) {
              modernCalls.push(`x:${value}@${startTime}`);
            },
          },
          positionY: {
            setValueAtTime(value, startTime) {
              modernCalls.push(`y:${value}@${startTime}`);
            },
          },
          positionZ: {
            setValueAtTime(value, startTime) {
              modernCalls.push(`z:${value}@${startTime}`);
            },
          },
        },
        { x: 1, y: 2, z: 3 },
        0.25,
      ),
    ).toBe("modern");
    expect(modernCalls).toEqual(["x:1@0.25", "y:2@0.25", "z:3@0.25"]);

    const legacyCalls: string[] = [];
    expect(
      applyPannerPosition(
        {
          setPosition(x, y, z) {
            legacyCalls.push(`${x},${y},${z}`);
          },
        },
        { x: 7, y: 8, z: 9 },
        0,
      ),
    ).toBe("legacy");
    expect(legacyCalls).toEqual(["7,8,9"]);
  });

  test("every biome owns valid exploration, threat, chase and gate tracks", async () => {
    for (const biome of listBiomeIds()) {
      expect(musicTrackForBiome(biome)).toBe(`biome-${biome}`);
      expect(musicTrackForBiome(biome, { gateOpen: true })).toBe(`biome-${biome}-gate`);
      for (const suffix of ["", "-near", "-chase", "-portal"] as const) {
        const asset = Bun.file(
          new URL(
            `../public/assets/audio/dungeon/music-biome-${biome}${suffix}.ogg`,
            import.meta.url,
          ),
        );
        expect(await asset.exists()).toBe(true);
        expect(asset.size).toBeGreaterThan(150_000);
      }
    }
    expect(musicTrackForBiome("unknown")).toBe("biome-ancient");
    expect(musicTrackForBiome("unknown", { gateOpen: true })).toBe("biome-ancient-gate");
  });

  test("screen and biome music beds exist on disk", async () => {
    for (const file of [
      "music-menu.ogg",
      "music-hall.ogg",
      "music-biome-select.ogg",
      "music-win.ogg",
      "music-lose.ogg",
    ] as const) {
      const asset = Bun.file(new URL(`../public/assets/audio/dungeon/${file}`, import.meta.url));
      expect(await asset.exists()).toBe(true);
      expect(asset.size).toBeGreaterThan(150_000);
    }
  });

  test("mood maps to creature tone families", () => {
    expect(creatureToneForMood("frost")).toBe("frost");
    expect(creatureToneForMood("sunken")).toBe("sunken");
    expect(creatureToneForMood("fungal")).toBe("fungal");
    expect(creatureToneForMood("molten")).toBe("molten");
    expect(creatureToneForMood("obsidian")).toBe("obsidian");
    expect(creatureToneForMood("backrooms")).toBe("backrooms");
    expect(creatureToneForMood("ancient")).toBe("base");
    expect(creatureToneForMood(null)).toBe("base");
  });

  test("every enemy take and biome skin asset exists on disk", async () => {
    expect([...ENEMY_ROSTER]).toEqual([...CREATURE_VOICES]);
    for (const kind of ENEMY_ROSTER) {
      expect(creatureVoiceForEnemy(kind)).toBe(kind);
      const names = ["ancient", ...CREATURE_TONES].map((biome) => `${biome}-${kind}.opus`);
      for (const file of names) {
        const path = new URL(`../public/assets/audio/dungeon/${file}`, import.meta.url);
        const blob = Bun.file(path);
        expect(await blob.exists()).toBe(true);
        expect(blob.size).toBeGreaterThan(800);
      }
    }
  });

  test("main wires global interface click and hover sounds", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(main).toContain("wireInterfaceSounds()");
    expect(main).toContain("resolveUiHoverCue");
    expect(main).toContain("resolveUiClickCue");
    expect(main).toContain("resolveUiChangeCue");
  });

  test("main wires menu and end-screen music beds", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const endScreen = await Bun.file(new URL("../src/ui/RunEndScreen.ts", import.meta.url)).text();
    expect(main).toContain('setMusicBed("menu")');
    expect(main).toContain('setMusicBed("hall")');
    expect(main).toContain('setMusicBed("biome-select")');
    expect(main).toContain("syncWelcomeMusic()");
    expect(endScreen).toContain('setMusicBed("win")');
    expect(main).toMatch(/if \(shouldStartDeathScreen\(effects\)\) \{\s*setMusicBed\("lose"\)/);
    expect(endScreen).not.toContain('setMusicBed("lose")');
    expect(main).toContain("musicTrackForBiome");
    expect(main).toContain("gateOpen");
    expect(main).toContain("setActiveBiomeMusic");
    expect(main).toContain("audio.setMusicTrack");
    expect(main).toContain("setMusicMutedPreference");
    expect(main).toContain("welcomeMusicToggle");
    expect(main).toContain("readMusicMuted");
    const mute = await Bun.file(
      new URL("../src/game/MusicMutePreference.ts", import.meta.url),
    ).text();
    expect(mute).toContain("MUSIC_MUTED_KEY");
  });

  test("html exposes music mute controls on welcome and options", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('id="music-toggle"');
    expect(host).toContain('id="welcome-music-toggle"');
    expect(host).toContain("data-toggle-value>ON");
  });

  test("play loop wires threat and tick into the frame", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(main).toContain("audio.setThreatDistance");
    expect(main).toContain("audio.tick(delta)");
    expect(main).toContain("audio.playEnemyHit");
    expect(main).toContain("audio.playDoor");
    expect(main).toContain("audio.playChest");
    expect(main).toContain("audio.playFootstep");
    expect(main).toContain("audio.syncWorld(world.getAudioFrame())");
    expect(main).toContain("now - lastAudioFrameSync >= 125");
    expect(main).toContain("renderer.info.autoReset = false");
    expect(main).not.toContain("renderer.compile(");
    expect(main).toContain("povPost.render(renderer, scene, camera)");
    expect(main).toContain("povPost.warmup(renderer, scene, camera)");
    expect(main).not.toContain("compileRendererWarmupBatches");
    expect(main).not.toContain("compileAsync(deferredScene");
    expect(main).toContain("world.setPickupEffectsWarmupVisible(true)");
    expect(main).toContain("renderWarmupReady");
  });

  test("any player gesture arms audio before the scene can capture pointer lock", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const audio = await Bun.file(new URL("../src/audio/GameAudio.ts", import.meta.url)).text();
    expect(main).toContain('document.addEventListener("pointerdown", unlockAudioFromGesture, {');
    expect(main).toContain(
      'document.addEventListener("keydown", unlockAudioFromGesture, { capture: true })',
    );
    expect(audio).toContain(
      "Failed or interrupted fetches leave no cache entry, so the next demand retries them.",
    );
    expect(audio).toContain("this.assetLoads.delete(id)");
    expect(audio).toContain("await this.ensureAssets(this.startupAssetIds())");
    const prefetch = audio.slice(
      audio.indexOf("PLAY_AUDIO_PREFETCH_ASSETS"),
      audio.indexOf("BACKGROUND_PREFETCH_YIELD_MS"),
    );
    expect(prefetch).not.toContain("shotgun");
    expect(audio).not.toContain("listAudioAssets()");
  });

  test("player lines share one clock and a creature warning can expire a pending cue", () => {
    const lines = new PlayerLines();
    const played: string[] = [];
    const play = (id: string) => !!played.push(id);
    const random = spyOn(Math, "random").mockReturnValue(0.32);
    try {
      lines.pickup(0, "shotgun", 0, 1);
      lines.tick(1, true, false, play);
      lines.phoenix(6.9);
      expect(lines.pendingLine).toBe(false);
      lines.shotgun(7, 2, false, false);
      lines.tick(7.55, true, true, play);
      expect(played).toHaveLength(1);
      lines.tick(8.9, true, false, play);
      lines.pickup(19, "shotgun", 0, 1);
      expect(lines.pendingLine).toBe(false);
      lines.shotgun(22, 2, false, false);
      expect(lines.pendingLine).toBe(false);
      lines.moment(23, "bite");
      lines.tick(24.2, true, true, play);
      lines.tick(25.7, true, false, play);
      expect(lines.pendingLine).toBe(false);
      expect(played).toEqual([
        expect.stringMatching(/player-line-4[234]$/),
        expect.stringMatching(/player-line-1[1-5]$/),
      ]);
      lines.pickup(40, "mobility", 0, 1);
      lines.tick(41, true, false, play);
      lines.pickup(80, "key", 4, 1);
      lines.tick(81, false, true, play);
      expect(lines.pendingLine).toBe(true);
      lines.tick(84, true, false, play);
      expect(lines.pendingLine).toBe(false);
      lines.pickup(90, "key", 4, 1);
      lines.tick(91, true, false, play);
      expect(played.slice(2)).toEqual([
        expect.stringMatching(/player-line-5[89]$/),
        expect.stringMatching(/player-line-3[78]$/),
      ]);

      lines.startRun();
      played.length = 0;
      for (let i = 0; i < 100; i++) {
        const at = 100 + i * 3;
        lines.pickup(at, i % 5 < 2 ? "shell-box" : "shell", 0, 0.55);
        lines.tick(at + 0.6, true, i % 6 === 0, play);
        lines.tick(at + 1.2, true, false, play);
        if (i === 0) {
          lines.interrupted();
          played.pop();
        }
      }
      expect(played).toHaveLength(70);
      expect(played.every((id, i) => id !== played[i - 1])).toBe(true);
    } finally {
      random.mockRestore();
    }
  });

  test("startup loads only critical assets and retries a partial failure", async () => {
    const OriginalAudioContext = globalThis.AudioContext;
    const originalFetch = globalThis.fetch;
    const originalWarn = console.warn;
    const parameter = () => ({
      value: 0,
      setTargetAtTime() {},
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      cancelScheduledValues() {},
    });
    class FakeAudioContext {
      state: AudioContextState = "suspended";
      currentTime = 0;
      destination = {};
      listener = {};
      createGain() {
        return {
          gain: parameter(),
          connect<T>(destination: T): T {
            return destination;
          },
          disconnect() {},
        };
      }
      createBiquadFilter() {
        return { ...this.createGain(), frequency: parameter(), Q: parameter() };
      }
      createWaveShaper() {
        return { ...this.createGain(), curve: null };
      }
      createDynamicsCompressor() {
        return {
          threshold: parameter(),
          knee: parameter(),
          ratio: parameter(),
          attack: parameter(),
          release: parameter(),
          connect<T>(destination: T): T {
            return destination;
          },
        };
      }
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          onended: null,
          connect<T>(destination: T): T {
            return destination;
          },
          disconnect() {},
          start() {},
          stop() {},
        };
      }
      async decodeAudioData() {
        return {};
      }
      async resume() {
        this.state = "running";
      }
      async close() {
        this.state = "closed";
      }
    }

    let failedClickOnce = false;
    let trackBackgroundConcurrency = false;
    let activeBackgroundFetches = 0;
    let maxBackgroundFetches = 0;
    const backgroundFetchOrder: string[] = [];
    Object.defineProperty(globalThis, "AudioContext", {
      configurable: true,
      value: FakeAudioContext,
    });
    globalThis.fetch = (async (input) => {
      const url = String(input);
      if (url.endsWith("/ui-click.opus") && !failedClickOnce) {
        failedClickOnce = true;
        return { ok: false, status: 503 } as Response;
      }
      const isPlayPathAsset =
        trackBackgroundConcurrency &&
        /\/(?:step-|chest-|door-|damage|pickup-|enemy-|torch-|ancient-|frost-|pursuer-)[^/]+$/.test(
          url,
        );
      if (isPlayPathAsset) {
        activeBackgroundFetches += 1;
        maxBackgroundFetches = Math.max(maxBackgroundFetches, activeBackgroundFetches);
        backgroundFetchOrder.push(url.split("/").at(-1) ?? url);
        await Bun.sleep(3);
        activeBackgroundFetches -= 1;
      }
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(4),
      } as Response;
    }) as typeof fetch;
    console.warn = () => {};

    const audio = new GameAudio();
    try {
      expect(await audio.unlock()).toBe(true);
      expect(audio.isReady).toBe(false);
      expect(audio.getLoadDiagnostics()).toMatchObject({
        catalogAssets: audioAssetCount(),
        requestedAssets: 9,
        decodedAssets: 8,
        residentBuffers: 8,
        inflightAssets: 0,
      });

      expect(await audio.unlock()).toBe(true);
      expect(audio.isReady).toBe(true);
      expect(audio.getLoadDiagnostics()).toMatchObject({
        requestedAssets: 10,
        decodedAssets: 9,
        residentBuffers: 9,
        inflightAssets: 0,
      });

      trackBackgroundConcurrency = true;
      audio.syncWorld({
        fires: [],
        keys: [],
        enemies: [{ id: "near-goblin", voice: "goblin", x: 2, y: 1, z: 0 }],
        gate: null,
        moodId: "frost",
        pickupKinds: ["key", "time-freeze"],
      });
      const deadline = Date.now() + 2_000;
      while (Date.now() < deadline) {
        const diagnostics = audio.getLoadDiagnostics();
        if (
          backgroundFetchOrder.length > 0 &&
          diagnostics.queuedAssets === 0 &&
          !diagnostics.backgroundPrefetchActive
        ) {
          break;
        }
        await Bun.sleep(10);
      }
      expect(maxBackgroundFetches).toBe(1);
      // Every map now preloads the local performance and elite chain first.
      expect(backgroundFetchOrder.slice(0, 6)).toEqual([
        "frost-goblin.opus",
        "pursuer-chain.opus",
        "step-ice-a.opus",
        "step-ice-b.opus",
        "chest-open.opus",
        "chest-reward.opus",
      ]);
      expect(audio.getLoadDiagnostics()).toMatchObject({
        queuedAssets: 0,
        backgroundPrefetchActive: false,
      });
      // The next map replaces the bank but keeps the resident chain.
      backgroundFetchOrder.length = 0;
      audio.syncWorld({
        fires: [],
        keys: [],
        enemies: [{ id: "enemy-goblin-0", voice: "goblin", pursuing: true, x: 2, y: 1, z: 0 }],
        gate: null,
        moodId: "ancient",
        pickupKinds: [],
      });
      while (audio.getLoadDiagnostics().backgroundPrefetchActive) await Bun.sleep(10);
      expect(backgroundFetchOrder[0]).toBe("ancient-goblin.opus");
      expect(backgroundFetchOrder).not.toContain("pursuer-chain.opus");
      expect(maxBackgroundFetches).toBe(1);
    } finally {
      audio.dispose();
      globalThis.fetch = originalFetch;
      console.warn = originalWarn;
      Object.defineProperty(globalThis, "AudioContext", {
        configurable: true,
        value: OriginalAudioContext,
      });
    }
  });

  test("touch play stays active when the browser rejects pointer lock", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const pause = await Bun.file(new URL("../src/ui/PauseSession.ts", import.meta.url)).text();
    expect(pause).toContain("return this.touchActive || this.padActive");
    expect(pause).toContain("const hasActivePlayInput = locked || this.pointerFree;");
    expect(main).toContain('playRuntime.state().runMode === "playing"');
  });

  test("main uses PlayRuntime and safe hydrate policy", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(main).toContain("const playRuntime = new PlayRuntime(world);");
    expect(main).toContain("playRuntime.step({");
    expect(main).toContain("shouldAdoptHydratedSeed");
    expect(main).not.toContain("resetRunSession");
  });
});
