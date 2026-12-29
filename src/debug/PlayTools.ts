import { hiddenCell } from "../dungeon/HiddenRoom";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";
import { Vector3 } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { PlayRuntimeSnapshot } from "../game/PlayRuntime";
import { PLAYER_COMBAT_EYE_HEIGHT } from "../player/CombatPose";
import type { FirstPersonController, ControllerPose } from "../player/FirstPersonController";
import { biomeCampaignFloorCount, nextBiomeId } from "../systems/BiomeCampaign";
import { type BiomeId, isBiomeId, CAMPAIGN_ORDER, mapLanguage } from "../systems/BiomeIdentity";
import type { PauseSession } from "../ui/PauseSession";
import { KEY_ORDER } from "../ui/copy";
import type { DungeonWorld } from "../world/DungeonWorld";
import { Panel } from "./Panel";

import { normalizeDungeonParams, type DungeonParams } from "../domain/core";
import type { PlayHostRenderer } from "../main";
import type { Scene, PerspectiveCamera } from "three";
import type { GameAudio } from "../audio/GameAudio";
import { listAudioAssets } from "../audio/AudioAssetCatalog";
import { Sandbox, items, effects, ENEMY_ROSTER, limit, type Flight, type Effect } from "./Sandbox";
import { Scope, switches, type Switch } from "./Scope";
export interface Ports {
  renderer: PlayHostRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  hud: HTMLElement;
  backend: string;
  effect(kind: Effect): void;
  controller: FirstPersonController;
  world: DungeonWorld;
  pause: PauseSession;
  audio: GameAudio;
  mapper: { releaseAll(): void };
  playRuntime: { snapshot(): PlayRuntimeSnapshot; restore(s: PlayRuntimeSnapshot): unknown };
  ready(): boolean;
  params(): DungeonParams;
  dungeon(): DungeonData | null;
  biome(): BiomeId | null;
  start(map: BiomeId, seed: string): Promise<void>;
  sync(): void;
}
// Health pickups share one kind. Prefer the permanent heart, then loose heals.
function heartPriority(p: { available: boolean; abandonedHeart?: boolean }) {
  return p.abandonedHeart ? 2 : Number(p.available);
}

type Target = "hole" | "cache" | "gate" | "room" | "chest" | "key" | "heart" | "torch";
interface Bookmark {
  map: BiomeId;
  seed: string;
  floor: number;
  pose: ControllerPose;
  body: ControllerPose;
  flight: Flight;
  params: DungeonParams;
}
function parsePose(value: string | null): ControllerPose | undefined {
  const fields = value?.split(",").map(Number);
  if (fields?.length !== 5 || !fields.every(Number.isFinite)) return;
  const [x, y, z, yaw, pitch] = fields;
  return { x, y, z, yaw, pitch };
}

function encodePose({ x, y, z, yaw, pitch }: ControllerPose) {
  return [x, y, z, yaw, pitch].join(",");
}

declare global {
  interface Window {
    __dungeon?: ReturnType<PlayTools["commands"]>;
    __openDungeonTools?: boolean;
  }
}

export class PlayTools {
  readonly sandbox: Sandbox;
  readonly scope: Scope;
  scale = 1;
  stepping = false;
  private steps = 0;
  private nextReadout = 0;
  get stopped() {
    return this.paused && !this.stepping;
  }
  tick(ms: number) {
    this.scope.begin(ms, this.floor !== undefined);
    if (this.open && performance.now() > this.nextReadout) {
      this.panel.update();
      this.nextReadout = performance.now() + 200;
    }
    this.stepping = this.paused && this.steps > 0;
    if (this.stepping) this.steps--;
    if (this.floor !== undefined) return ms / 1000;
    return this.stepping ? 1 / 60 : this.paused ? 0 : (this.scale * ms) / 1000;
  }
  open = false;
  paused = false;
  used = false;
  floor?: number;
  layout?: DungeonParams;
  private locked = false;
  private saved?: Bookmark;
  private panel: Panel;
  private focus?: HTMLElement;
  constructor(private p: Ports) {
    this.scope = new Scope(p);
    this.sandbox = new Sandbox(p);
    this.panel = new Panel(this.commands(), mapLanguage === "es");
  }
  boot() {
    window.__dungeon = this.commands();
    let previous = 0;
    const poll = () => {
      let bits = 0;
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (pad) for (let i = 0; i < 16; i++) if (pad.buttons[i]?.pressed) bits |= 1 << i;
      const down = bits & ~previous;
      if ((bits & 0xc0) === 0xc0 && down & 0xc0) this.toggle(!this.open);
      else if (this.open && down) {
        if (down & 2) this.toggle(false);
        else this.panel.gamepad(down);
      }
      previous = bits;
    };
    let timer: number | undefined;
    function syncPads() {
      window.clearInterval(timer);
      if (navigator.getGamepads?.().some((p) => p?.connected)) timer = window.setInterval(poll, 60);
    }
    window.addEventListener("gamepadconnected", syncPads);
    window.addEventListener("gamepaddisconnected", syncPads);
    syncPads();
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "F1" || (this.open && e.code === "Escape")) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) this.toggle(!this.open, true);
        } else if (this.open) {
          e.stopPropagation();
          this.panel.key(e);
        }
      },
      true,
    );
    window.addEventListener(
      "keyup",
      (e) => {
        if (this.open) e.stopPropagation();
      },
      true,
    );
    const params = new URLSearchParams(location.search);
    if (window.__openDungeonTools || params.get("tools") === "open") this.toggle(true);
    const map = params.get("tools");
    if (isBiomeId(map)) {
      let layout: DungeonParams | undefined;
      const raw = params.get("layout");
      if (raw) {
        try {
          layout = normalizeDungeonParams(JSON.parse(raw), { profile: "generation-input" });
        } catch {
          this.toggle(true);
          this.panel.error("× layout");
          return;
        }
      }
      void this.go(map, params.get("seed") || "sundial", Number(params.get("floor") || 0), layout)
        .then(async () => {
          const pose = parsePose(params.get("pose"));
          const mode = params.get("flight");
          if (pose)
            this.restoreView(
              mode === "fly" || mode === "free" ? mode : "walk",
              pose,
              parsePose(params.get("body")),
            );
          const api = window.__dungeon!;
          if (params.get("panel") === "1") api.panel();
          for (const flag of ["invincible", "freeze", "ignore"] as const)
            if (params.get(flag) === "1") api.flag(flag);
          for (const key of switches) if (params.has(key)) api.look(key, params.get(key) === "1");
          if (params.has("hp")) api.health(Number(params.get("hp")));
          if (params.has("speed")) api.speed(Number(params.get("speed")));
          if (params.has("slow")) api.slow(Number(params.get("slow")));
          if (params.get("keys") === "1") api.keys();
          if (params.get("pause") === "1") api.pause();
          const target = params.get("jump");
          if (
            target &&
            ["gate", "heart", "room", "key", "chest", "hole", "cache", "torch"].includes(target)
          )
            api.jump(target as Target, Number(params.get("index") ?? 0));
          if (mode === "fly" || mode === "free") api.flight(mode);
          const spawn = params.get("spawn");
          if (spawn)
            await api.spawn(
              spawn as (typeof ENEMY_ROSTER)[number],
              Number(params.get("count") ?? 1),
              Number(params.get("distance") ?? 4),
            );
          for (const item of items) if (params.getAll("give").includes(item)) api.give(item);
          if (params.has("shells")) api.shells(Number(params.get("shells")));
          const effect = effects.find((id) => id === params.get("effect"));
          if (effect) api.effect(effect);
        })
        .catch((e) => {
          this.toggle(true);
          this.panel.error(e);
        });
    }
  }
  private toggle(on: boolean, gesture = false) {
    if (this.open === on) return;
    const { controller, mapper, pause, audio } = this.p;
    mapper.releaseAll();
    this.open = on;
    if (on) {
      this.used = true;
      this.focus =
        document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      this.locked = controller.getState().locked;
      controller.releasePointerLock();
      if (this.p.ready()) audio.setPaused(this.paused);
    }
    this.panel.show(on);
    if (!on) {
      if (this.focus?.isConnected) this.focus.focus({ preventScroll: true });
      if (this.p.ready()) {
        audio.setPaused(this.paused || !pause.pointerFree);
        if (gesture && this.locked && !pause.pointerFree && document.hasFocus()) {
          pause.suppressOnUnlock = true;
          controller.requestPointerLock();
        }
      }
    }
  }
  private current(): Bookmark {
    const d = this.p.dungeon();
    const { position, lookPitch: pitch, lookYaw: yaw } = this.p.controller.getState();
    return {
      map: this.p.biome() ?? CAMPAIGN_ORDER[0],
      seed: d?.floor?.rootSeed ?? d?.seed ?? "sundial",
      floor: d?.floor?.index ?? 0,
      flight: this.sandbox.flight,
      params: { ...this.p.params() },
      body: { ...position, yaw, pitch },
      pose: this.sandbox.view ? { ...this.sandbox.view } : { ...position, yaw, pitch },
    };
  }
  private async go(map: BiomeId, seed: string, floor = 0, params?: DungeonParams) {
    if (
      !isBiomeId(map) ||
      !Number.isInteger(floor) ||
      floor < 0 ||
      floor >= biomeCampaignFloorCount(map)
    )
      throw Error("Map / floor");
    if (this.floor !== undefined) throw Error("…");
    this.used = true;
    this.sandbox.mode("walk");
    this.p.world.practicePickup = undefined;
    this.floor = floor;
    this.layout = params;
    try {
      await this.p.start(map, seed);
    } finally {
      this.floor = undefined;
      this.layout = undefined;
      this.scope.refresh();
      if (this.open) {
        this.panel.show(true);
        this.p.audio.setPaused(this.paused);
      }
    }
  }
  private restoreView(mode: Flight, pose: ControllerPose, body?: ControllerPose) {
    // Entering free camera captures the place to return to when walking again.
    this.sandbox.mode("walk");
    if (mode === "free" && body) this.place(body);
    this.sandbox.mode(mode);
    this.place(pose);
  }
  private place(pose: ControllerPose) {
    this.used = true;
    if (
      this.sandbox.view &&
      [pose.x, pose.y, pose.z, pose.yaw, pose.pitch].every(Number.isFinite)
    ) {
      Object.assign(this.sandbox.view, pose);
      this.sandbox.camera();
      return;
    }
    if (
      ![pose.x, pose.y, pose.z, pose.yaw, pose.pitch].every(Number.isFinite) ||
      !this.p.controller.restorePose({
        ...pose,
        distanceTravelled: this.p.controller.getState().distanceTravelled,
      })
    )
      throw Error("× XYZ");
  }
  private jump(target: Target, index = 0) {
    const { controller, world } = this.p,
      d = this.p.dungeon(),
      f = world.getActiveFloorRuntime();
    if (!d || !f) throw Error("× map");
    this.used = true;
    this.sandbox.mode("walk");
    if (target === "hole" || target === "cache") {
      const h = d.hiddenRoom;
      if (!h) throw Error("× " + target);
      const p = gridToWorld(d, hiddenCell(h, target === "hole" ? -1 : 2), WORLD_TILE_SIZE);
      if (
        !controller.restorePose({
          x: p.x,
          z: p.z,
          y: PLAYER_COMBAT_EYE_HEIGHT,
          yaw: Math.atan2(-h.dx, -h.dy),
          pitch: target === "hole" && h.sill ? -0.08 : -0.22,
          distanceTravelled: controller.getState().distanceTravelled,
        })
      )
        throw Error("× XYZ");
      return;
    }
    const room = d.rooms[index];
    const pickups = f.pickups.filter((p) => p.kind === (target === "heart" ? "resolve" : "key"));
    if (target === "heart") pickups.sort((a, b) => heartPriority(b) - heartPriority(a));
    const torch =
      target === "torch" ? f.fires.filter((v) => v.takeable && !v.taken)[index]?.root : undefined;
    const point =
      target === "torch"
        ? torch?.getWorldPosition(new Vector3())
        : target === "gate"
          ? world.gatePosition
          : target === "room"
            ? room && gridToWorld(d, room.center, WORLD_TILE_SIZE)
            : (target === "chest"
                ? f.chests[index]?.root
                : pickups[index]?.object
              )?.getWorldPosition(new Vector3());
    if (!point) throw Error("× " + target + " " + index);
    for (const r of torch
      ? [2.8, 2.4, 2]
      : target === "room"
        ? [0, 1, 2, 3]
        : [1.7, 2.4, 1.1, 3.2]) {
      for (let i = 0; i < 16; i++) {
        const yaw =
          (target === "gate" ? world.gateYaw : (torch?.rotation.y ?? 0)) + (Math.PI * i) / 8;
        if (
          controller.restorePose({
            x: point.x + Math.sin(yaw) * r,
            z: point.z + Math.cos(yaw) * r,
            y: PLAYER_COMBAT_EYE_HEIGHT,
            yaw,
            pitch: target === "chest" ? -0.36 : -0.1,
            distanceTravelled: controller.getState().distanceTravelled,
          })
        )
          return;
      }
    }
    throw Error("× XYZ");
  }
  private link() {
    const { map, seed, floor, pose, body, flight } = this.current();
    const url = new URL(location.pathname, location.origin);
    url.search = new URLSearchParams({
      tools: map,
      flight,
      layout: JSON.stringify(this.p.params()),
      seed,
      floor: String(floor),
      pose: encodePose(pose),
      ...(flight === "free" ? { body: encodePose(body) } : {}),
      renderer: new URLSearchParams(location.search).get("renderer") ?? "webgl2",
    }).toString();
    return url.href;
  }
  commands() {
    const { p, sandbox, scope } = this;
    const sounds = listAudioAssets().map(([id]) => id);
    const health = (value: number) => {
      this.used = true;
      p.playRuntime.restore({
        ...p.playRuntime.snapshot(),
        resolve: limit(value, 1, Number.MAX_SAFE_INTEGER),
      });
      p.sync();
    };
    return {
      state: () => ({
        ...this.current(),
        ...p.playRuntime.snapshot(),
        ready: p.ready() && this.floor === undefined,
        open: this.open,
        paused: this.paused,
        maps: CAMPAIGN_ORDER,
        flags: { ...sandbox.flags },
        look: { ...scope.look },
        speed: p.controller.speedScale,
        scale: this.scale,
        powers: structuredClone(p.world.powers),
        hearts: p.playRuntime.snapshot().resolve / 20,
        measure: scope.snapshot(),
        actors:
          p.world
            .getActiveEnemyRuntime()
            ?.actors.filter((x) => !x.defeated)
            .map((x) => ({ kind: x.kind, x: x.position.x, z: x.position.z })) ?? [],
      }),
      panel: (open = true) => this.toggle(open),
      close: () => this.toggle(false, true),
      go: (map: BiomeId, seed = this.current().seed, floor = 0) => this.go(map, seed, floor),
      restart: () => {
        const b = this.current();
        return this.go(b.map, b.seed, b.floor, b.params);
      },
      next: () => {
        const b = this.current();
        return b.floor + 1 < biomeCampaignFloorCount(b.map)
          ? this.go(b.map, b.seed, b.floor + 1)
          : this.go(nextBiomeId(b.map) ?? CAMPAIGN_ORDER[0], b.seed);
      },
      jump: (target: Target, index = 0) => this.jump(target, index),
      pose: (pose: ControllerPose) => this.place(pose),
      save: () => (this.saved = this.current()),
      back: async () => {
        const b = this.saved;
        if (!b) throw Error("×");
        const a = this.current();
        if (
          a.map !== b.map ||
          a.floor !== b.floor ||
          a.seed !== b.seed ||
          JSON.stringify(a.params) !== JSON.stringify(b.params)
        )
          await this.go(b.map, b.seed, b.floor, b.params);
        this.restoreView(b.flight, b.pose, b.body);
      },
      link: () => this.link(),
      pause: (on = true) => {
        this.used = true;
        this.paused = on;
        this.steps = 0;
        p.audio.setPaused(on || p.pause.open);
      },
      health,
      hearts: (n: number) => health(n * 20),
      catalog: { items, effects, sounds, species: ENEMY_ROSTER },
      step: () => {
        this.used = this.paused = true;
        this.steps++;
      },
      slow: (scale: number) => {
        this.used = true;
        this.scale = limit(scale, 0.01, 1);
      },
      speed: (n: number) => {
        this.used = true;
        p.controller.speedScale = limit(n, 0.1, 10);
      },
      flight: (mode: Flight) => {
        this.used = true;
        sandbox.mode(mode);
      },
      flag: (name: keyof Sandbox["flags"], on = true) => {
        this.used = true;
        sandbox.flags[name] = on;
        p.world.practice = sandbox.flags;
      },
      shells: (n: number) => {
        this.used = true;
        sandbox.shells(n);
      },
      give: (kind: (typeof items)[number]) => {
        this.used = true;
        sandbox.give(kind);
      },
      spawn: (kind: (typeof ENEMY_ROSTER)[number], count = 1, distance = 4) => {
        this.used = true;
        const b = this.current();
        return sandbox.spawn(kind, count, distance, async () => {
          const run = p.playRuntime.snapshot(),
            powers = structuredClone(p.world.powers);
          const empty = scope.snapshot().creatures === 0;
          await this.go(b.map, b.seed, b.floor, b.params);
          if (empty) sandbox.kill();
          p.playRuntime.restore(run);
          Object.assign(p.world.powers, powers);
          p.sync();
          this.restoreView(b.flight, b.pose, b.body);
        });
      },
      kill: () => {
        this.used = true;
        sandbox.kill();
      },
      look: (name: Switch, on = true) => {
        this.used = true;
        scope.look[name] = on;
        scope.refresh();
        if (name === "hud") p.hud.style.visibility = on ? "" : "hidden";
      },
      renderer: (backend: "webgl2" | "webgpu") => {
        const url = new URL(this.link());
        url.searchParams.set("renderer", backend);
        location.assign(url);
      },
      effect: (kind: Effect) => {
        this.used = true;
        if (kind === "transition") {
          this.jump("gate");
          window.__dungeon!.keys();
        }
        if (kind === "death" || kind === "results" || kind === "transition") {
          this.paused = false;
          this.toggle(false);
        }
        p.effect(kind);
      },
      sound: async (id: string) => {
        if (!sounds.includes(id)) throw Error(id);
        this.used = true;
        await p.audio.unlock();
        p.audio.setPaused(false);
        p.audio.playAsset(id);
      },
      measure: () => {
        this.used = true;
        return scope.snapshot();
      },
      reset: () => scope.reset(),
      keys: () => {
        this.used = true;
        p.playRuntime.restore({
          ...p.playRuntime.snapshot(),
          foundKeyIds: [...KEY_ORDER],
          gateOpen: true,
        });
        p.sync();
      },
    };
  }
}
