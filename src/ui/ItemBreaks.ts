import { mapLanguage } from "../systems/BiomeIdentity";
import { lootName } from "./copy";
import * as THREE from "three";
import { ancientItemPieces, isAncientItem, type AncientItem } from "../world/AncientItems";
import { ITEM_RULES, RELICS, type Relic, type Supply } from "../game/ItemRules";
import type { DungeonWorld } from "../world/DungeonWorld";
import type { GameAudio } from "../audio/GameAudio";

const breakables = {
  ...RELICS,
  "shell-box": ["Shell Box", "paper", null],
} as const;
type Breakable = Relic | Exclude<Supply, "shell">;

// Provisional material Foley from the local library. No additional audio graph.
const sounds = {
  glass: "ice",
  stone: "stone",
  bone: "land",
  bronze: "metal",
  leather: "carpet",
  paper: "sand",
  steel: "metal",
} as const;
const clocks = [
  ["time-freeze", "timeFreezeRemaining"],
  ["luminous-ward", "luminousWardRemaining"],
  ["mobility", "mobilityBoostRemaining"],
  ["clarity", "fogClearRemaining"],
  ["cull-brand", "cullBrandRemaining"],
] as const;
const shards = [
  "0 0,55% 0,43% 28%,54% 47%,0 32%",
  "55% 0,100% 0,100% 28%,54% 47%,43% 28%",
  "0 32%,54% 47%,29% 64%,0 71%",
  "54% 47%,100% 28%,100% 74%,72% 62%",
  "0 71%,29% 64%,54% 47%,45% 100%,0 100%",
  "54% 47%,72% 62%,100% 74%,100% 100%,45% 100%",
];

function element(parent: HTMLElement, cls: string) {
  const node = document.createElement("div");
  node.className = cls;
  parent.append(node);
  return node;
}

function preparePieces(kind: AncientItem) {
  return ancientItemPieces(kind).map((mesh) => {
    mesh.castShadow = false;
    mesh.material.emissiveIntensity = 2;
    return { mesh, start: mesh.position.clone(), scale: mesh.scale.clone() };
  });
}

export class ItemBreaks {
  private readonly root = element(document.body, "item-break");
  private readonly line = element(this.root, "break-line");
  private readonly pieces = element(this.root, "break-pieces");
  private readonly chips = shards.map((clip) => {
    const chip = document.createElement("div");
    chip.className = "break-fragment";
    chip.style.clipPath = "polygon(" + clip + ")";
    return chip;
  });
  ancient = false;
  private readonly pending: { kind: Breakable; ancient: boolean }[] = [];
  private readonly fragments = new THREE.Group();
  private readonly models = new Map<string, ReturnType<typeof preparePieces>>();
  private parts?: ReturnType<typeof preparePieces>;
  private opening = 0;
  private spread = 1;
  private duration = 1;
  private age = 0;
  private breaking = false;

  private readonly previous = new Float32Array(clocks.length);
  private shown?: Breakable;
  private left = 0;
  private wasArmed = false;
  private lastShells = 0;
  private load = 0;

  private jam = 0;
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)");
  constructor(
    private readonly audio: GameAudio,
    private readonly onBreak: () => void,
  ) {
    this.line.setAttribute("role", "status");
    this.pieces.setAttribute("aria-hidden", "true");
    for (const kind of Object.keys(breakables)) {
      if (kind !== "resolve" && isAncientItem(kind)) this.models.set(kind, preparePieces(kind));
    }
  }
  reset(world: DungeonWorld) {
    this.previous.fill(0);
    this.wasArmed = world.isShotgunEquipped;
    this.load = 0;
    this.lastShells = world.shotgunShells;
    this.left = this.jam = 0;
    this.pending.length = 0;

    this.line.textContent = "";
    this.draw();
  }
  // Keep real cut surfaces in the scene, below the reticle and above the caption.
  present(scene: THREE.Object3D, camera: THREE.PerspectiveCamera) {
    if (!this.parts || this.root.hidden) {
      this.fragments.removeFromParent();
      return;
    }
    const group = this.fragments;
    if (group.parent !== scene) scene.add(group);
    const d = 0.29,
      half = d * Math.tan((camera.fov * Math.PI) / 360);
    group.position
      .set(0, -0.51 * half, -d)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    group.quaternion.copy(camera.quaternion);
    group.scale.setScalar(half * 0.94);
    const reduced = this.reduced.matches;
    if (!this.breaking)
      this.opening = reduced
        ? 0.04
        : 0.022 * Math.floor(5 * Math.min(1, this.age / ITEM_RULES.warning));
    for (let i = 0; i < this.parts.length; i++) {
      const { mesh, start, scale } = this.parts[i]!;
      const t = this.breaking ? Math.min(1, this.age / (this.duration + i * 0.027)) : 0;
      const flight = reduced ? (this.breaking ? 0.36 : 0) : t;
      const spread = this.opening + (1 - this.opening) * flight;
      mesh.position.copy(start).multiplyScalar(1 + spread);
      const fade = reduced
        ? THREE.MathUtils.smoothstep(this.age, 0.92, 1.47)
        : THREE.MathUtils.smoothstep(t, 0.32, 1);
      mesh.visible = !this.breaking || fade < 1;
      if (!mesh.visible) continue;
      mesh.scale.copy(scale).multiplyScalar(this.breaking ? 1 - fade : 1);
      const sign = start.x < 0 ? -1 : 1;
      if (this.breaking) {
        mesh.position.x += sign * flight * this.spread * (0.1 + 0.02 * i);
        if (!reduced) mesh.position.y += 0.36 * t - 1.48 * t * t;
      }
      mesh.rotation.set(spread * (i - 2) * 0.46, spread * sign * 1.42, -spread * sign * 1.8);
    }
  }
  private draw(kind?: Breakable, ancient = this.ancient) {
    this.fragments.removeFromParent();
    this.fragments.clear();
    // Carry the last warning pose into the break instead of snapping shut.
    if (this.shown !== kind || this.breaking) this.opening = 0;
    this.parts = undefined;
    this.age = 0;
    this.breaking = this.left > 0;
    this.shown = kind;
    this.pieces.replaceChildren();
    if (!kind) return;
    const [, material, icon] = breakables[kind];
    const spread = {
      glass: 1.32,
      stone: 0.53,
      bone: 0.9,
      bronze: 0.74,
      paper: 1.14,
      leather: 0.8,
      steel: 1,
    }[material];
    const fall = {
      glass: 620,
      stone: 425,
      bone: 545,
      bronze: 460,
      paper: 970,
      leather: 710,
      steel: 460,
    }[material];
    const model = ancient && kind !== "resolve" && this.models.get(kind);
    if (model) {
      this.spread = spread;
      this.duration = fall / 1000;
      this.parts = model;
      for (const { mesh } of model) this.fragments.add(mesh);
      return;
    }
    if (!icon) return;
    this.pieces.append(...this.chips);
    for (const [i, part] of this.chips.entries()) {
      for (const animation of part.getAnimations()) animation.cancel();
      part.style.transform = "";
      part.style.backgroundImage = "url(/assets/ui/pickup-icons/" + icon + ".webp)";
      const dx = (i % 2 ? 1 : -1) * (i < 2 ? 24 : 38);
      const dy = (Math.floor(i / 2) - 1) * 30;
      const move = (n: number, y: number) =>
        "translate(" +
        Math.round(dx * n * spread) +
        "px," +
        Math.round(dy * n + y) +
        "px) rotate(" +
        Math.round(dx * n) +
        "deg)";
      if (this.left > 0 && !this.reduced.matches) {
        part.animate(
          [
            { transform: move(0.08, 0) },
            { transform: move(0.16, -5), offset: 0.18 },
            { transform: move(0.9, -12), offset: 0.46 },
            { transform: move(material === "paper" ? 0.42 : 1.36, 22), opacity: 1, offset: 0.68 },
            { transform: move(1.8, 188), opacity: 0 },
          ],
          { duration: fall + i * 27, fill: "forwards" },
        );
      } else if (this.reduced.matches) {
        part.style.transform = move(this.left ? 0.38 : 0.085, 0);
        if (this.left)
          part.animate([{ opacity: 1 }, { opacity: 0 }], {
            delay: 920,
            duration: 550,
            fill: "forwards",
          });
      } else
        part.animate([{ transform: move(0.016, 0) }, { transform: move(0.094, 0) }], {
          duration: ITEM_RULES.warning * 1000,
          fill: "forwards",
          easing: "steps(5)",
        });
    }
  }
  queue(kind: Breakable) {
    this.pending.push({ kind, ancient: this.ancient });
    this.advance(0);
  }
  private advance(delta: number) {
    if (this.left > 0) {
      this.left -= delta;
      if (this.left > 0) return;
      this.left = 0;
      this.line.textContent = "";
      this.draw();
    }
    const next = this.pending.shift();
    if (!next) return;
    const { kind, ancient } = next;
    this.left = 1.55;
    const [name, material] = breakables[kind];
    this.line.textContent =
      mapLanguage === "es"
        ? `Se rompió · ${lootName(kind === "resolve" ? "flask" : kind, name)}`
        : name + " has broken";
    this.line.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.82 }, { opacity: 0 }],
      1550,
    );
    if ((kind === "phoenix-egg" && !ancient) || kind === "shotgun") {
      this.draw();
      return;
    }
    if (kind !== "resolve" && kind !== "annihilation-pulse" && kind !== "shell-box")
      this.audio.playerMoment("break");
    this.draw(kind, ancient);
    this.onBreak();
    const sound = sounds[material];
    if (sound === "land") this.audio.play(sound);
    else this.audio.playFootstep(sound, 1.35);
  }
  cross(world: DungeonWorld) {
    if (world.isShotgunEquipped) {
      this.jam = 0.001;
      this.queue("shotgun");
    }
    if (world.isMapRevealed) this.queue("map");
  }
  get breakAge() {
    return this.jam;
  }
  frame(delta: number, world: DungeonWorld, playing: boolean, crossing: boolean) {
    if (!playing && !crossing) {
      if (!this.root.hidden) this.root.hidden = true;
      return;
    }
    if (this.root.hidden) this.root.hidden = false;
    this.age += delta;
    this.advance(delta);
    if (this.jam > 0) {
      // Follow the visible fracture even if the first gate frame takes a while.
      if (this.jam < 0.056 && this.jam + delta >= 0.056) this.audio.playShotgunBreak();
      this.jam += delta;
      if (this.jam > 0.45) this.jam = 0;
    }
    if (crossing) {
      this.wasArmed = false;
      this.lastShells = 0;
      return;
    }
    const equipped = world.isShotgunEquipped;
    const load = world.shotgunLoadRemaining;
    if (this.wasArmed && world.shotgunShells > this.lastShells) this.audio.playReloadBeat("seat");
    if (load > 0 && load > this.load) this.audio.playReloadBeat("draw");
    const align = ITEM_RULES.loadSeconds * 0.37;
    if (load > 0 && load <= align && this.load > align) this.audio.playReloadBeat("align");
    this.load = load;
    this.wasArmed = equipped;
    this.lastShells = world.shotgunShells;
    let warning: Relic | undefined;
    let soonest: number = ITEM_RULES.warning;
    for (let i = 0; i < clocks.length; i++) {
      const [kind, key] = clocks[i]!;
      const t = world[key];
      if (this.previous[i]! > 0 && t <= 0) this.queue(kind);
      if (t > 0 && t <= soonest) {
        soonest = t;
        warning = kind;
      }
      this.previous[i] = t;
    }
    if (!this.left && warning !== this.shown) this.draw(warning);
  }
}
