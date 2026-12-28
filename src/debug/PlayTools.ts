import { WORLD_TILE_SIZE } from "../world/WorldMetrics";
import { Vector3 } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { PlayRuntimeSnapshot } from "../game/PlayRuntime";
import { PLAYER_COMBAT_EYE_HEIGHT } from "../player/CombatPose";
import type { FirstPersonController, ControllerPose } from "../player/FirstPersonController";
import { biomeCampaignFloorCount, nextBiomeId } from "../systems/BiomeCampaign";
import { type BiomeId, isBiomeId, listBiomeIds, mapLanguage } from "../systems/BiomeIdentity";
import type { PauseSession } from "../ui/PauseSession";
import { KEY_ORDER } from "../ui/copy";
import type { DungeonWorld } from "../world/DungeonWorld";
import { Panel } from "./Panel";

interface Ports {
  controller: FirstPersonController;
  world: DungeonWorld;
  pause: PauseSession;
  audio: { setPaused(value: boolean): void };
  mapper: { releaseAll(): void };
  playRuntime: { snapshot(): PlayRuntimeSnapshot; restore(s: PlayRuntimeSnapshot): unknown };
  ready(): boolean;
  dungeon(): DungeonData | null;
  biome(): BiomeId | null;
  start(map: BiomeId, seed: string): Promise<void>;
  sync(): void;
}
type Target = "gate" | "room" | "chest" | "key" | "heart";
interface Bookmark {
  map: BiomeId;
  seed: string;
  floor: number;
  pose: ControllerPose;
}
declare global {
  interface Window {
    __dungeon?: ReturnType<PlayTools["commands"]>;
    __openDungeonTools?: boolean;
  }
}

export class PlayTools {
  open = false;
  paused = false;
  used = false;
  floor?: number;
  private locked = false;
  private saved?: Bookmark;
  private panel: Panel;
  private focus?: HTMLElement;
  constructor(private p: Ports) {
    this.panel = new Panel(this.commands(), mapLanguage === "es");
  }
  boot() {
    window.__dungeon = this.commands();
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
      void this.go(map, params.get("seed") || "sundial", Number(params.get("floor") || 0))
        .then(() => {
          const pose = params.get("pose")?.split(",").map(Number);
          if (pose?.length === 5 && pose.every(Number.isFinite)) {
            const [x, y, z, yaw, pitch] = pose;
            this.place({ x, y, z, yaw, pitch });
          }
        })
        .catch((e) => this.panel.error(e));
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
      map: this.p.biome() ?? listBiomeIds()[0],
      seed: d?.floor?.rootSeed ?? d?.seed ?? "sundial",
      floor: d?.floor?.index ?? 0,
      pose: { ...position, yaw, pitch },
    };
  }
  private async go(map: BiomeId, seed: string, floor = 0) {
    if (
      !isBiomeId(map) ||
      !Number.isInteger(floor) ||
      floor < 0 ||
      floor >= biomeCampaignFloorCount(map)
    )
      throw Error("Map / floor");
    if (this.floor !== undefined) throw Error("…");
    this.used = true;
    this.floor = floor;
    try {
      await this.p.start(map, seed);
    } finally {
      this.floor = undefined;
      if (this.open) this.panel.show(true);
    }
  }
  private place(pose: ControllerPose) {
    this.used = true;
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
    const room = d.rooms[index];
    const point =
      target === "gate"
        ? world.gatePosition
        : target === "room"
          ? room && gridToWorld(d, room.center, WORLD_TILE_SIZE)
          : (target === "chest"
              ? f.chests[index]?.root
              : f.pickups.filter((p) => p.kind === (target === "heart" ? "resolve" : "key"))[index]
                  ?.object
            )?.getWorldPosition(new Vector3());
    if (!point) throw Error("× " + target + " " + index);
    for (const r of target === "room" ? [0, 1, 2, 3] : [1.7, 2.4, 1.1, 3.2]) {
      for (let i = 0; i < 16; i++) {
        const yaw = (target === "gate" ? world.gateYaw : 0) + (Math.PI * i) / 8;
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
    const {
      map,
      seed,
      floor,
      pose: { x, y, z, yaw, pitch },
    } = this.current();
    const url = new URL(location.pathname, location.origin);
    url.search = new URLSearchParams({
      tools: map,
      seed,
      floor: String(floor),
      pose: [x, y, z, yaw, pitch].join(","),
      renderer: new URLSearchParams(location.search).get("renderer") ?? "webgl2",
    }).toString();
    return url.href;
  }
  commands() {
    const p = this.p;
    return {
      state: () => ({
        ...this.current(),
        ...p.playRuntime.snapshot(),
        ready: p.ready() && this.floor === undefined,
        open: this.open,
        paused: this.paused,
        maps: listBiomeIds(),
      }),
      panel: (open = true) => this.toggle(open),
      close: () => this.toggle(false, true),
      go: (map: BiomeId, seed = this.current().seed, floor = 0) => this.go(map, seed, floor),
      restart: () => {
        const b = this.current();
        return this.go(b.map, b.seed, b.floor);
      },
      next: () => {
        const b = this.current();
        return b.floor + 1 < biomeCampaignFloorCount(b.map)
          ? this.go(b.map, b.seed, b.floor + 1)
          : this.go(nextBiomeId(b.map) ?? listBiomeIds()[0], b.seed);
      },
      jump: (target: Target, index = 0) => this.jump(target, index),
      pose: (pose: ControllerPose) => this.place(pose),
      save: () => (this.saved = this.current()),
      back: async () => {
        const b = this.saved;
        if (!b) throw Error("×");
        const a = this.current();
        if (a.map !== b.map || a.floor !== b.floor || a.seed !== b.seed)
          await this.go(b.map, b.seed, b.floor);
        this.place(b.pose);
      },
      link: () => this.link(),
      pause: (on = true) => {
        this.used = true;
        this.paused = on;
        p.audio.setPaused(on || p.pause.open);
      },
      health: (value: number) => {
        this.used = true;
        p.playRuntime.restore({
          ...p.playRuntime.snapshot(),
          resolve: Math.min(100, Math.max(1, value)),
        });
        p.sync();
      },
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
