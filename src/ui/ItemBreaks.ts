import type { ItemModels } from "./ItemModels";
import { motionPreference } from "../game/MotionPreference";
import { mapLanguage } from "../systems/BiomeIdentity";
import { lootName } from "./copy";
import * as THREE from "three";
import { ancientItemPieces, isAncientItem } from "../world/AncientItems";
import { ITEM_RULES, RELICS, type Relic } from "../game/ItemRules";
import type { DungeonWorld } from "../world/DungeonWorld";
import type { GameAudio } from "../audio/GameAudio";

const breakables = {
  ...RELICS,
  "shell-box": ["Shell Box", "paper", null],
} as const;
type Breakable = keyof typeof breakables;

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
function element(parent: HTMLElement, cls: string) {
  const node = document.createElement("div");
  node.className = cls;
  parent.append(node);
  return node;
}

// The medallion and glass flask have no authored cuts. Divide their
// triangles into six sectors in model space. Keep every face, UV, normal
// and material, including the separate glass, cage and liquid.
function split(source: THREE.Group) {
  const center = new THREE.Box3().setFromObject(source, true).getCenter(new THREE.Vector3());
  const p = new THREE.Vector3(),
    mid = new THREE.Vector3();
  const sectors = Array.from({ length: 6 }, () => new THREE.Group());
  const bounds = sectors.map(() => new THREE.Box3());
  source.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry = child.geometry as THREE.BufferGeometry;
    const pos = geometry.getAttribute("position");
    const indices = sectors.map(() => [] as number[]);
    const index = (i: number) => (geometry.index ? geometry.index.getX(i) : i);
    for (let i = 0; i < (geometry.index?.count ?? pos.count); i += 3) {
      mid.setScalar(0);
      for (let j = 0; j < 3; j++)
        mid.add(p.fromBufferAttribute(pos, index(i + j)).applyMatrix4(child.matrixWorld));
      mid.multiplyScalar(1 / 3).sub(center);
      const angle = Math.atan2(mid.y, mid.x) + Math.PI;
      indices[Math.floor((angle * 3) / Math.PI) % 6]!.push(index(i), index(i + 1), index(i + 2));
    }
    indices.forEach((faces, i) => {
      if (!faces.length) return;
      for (const index of faces)
        bounds[i]!.expandByPoint(p.fromBufferAttribute(pos, index).applyMatrix4(child.matrixWorld));
      const cut = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(geometry.attributes))
        cut.setAttribute(name, attribute);
      cut.setIndex(faces);
      const piece = new THREE.Mesh(cut, child.material);
      piece.applyMatrix4(child.matrixWorld);
      sectors[i]!.add(piece);
    });
  });
  return sectors.map((group, i) => {
    const part = new THREE.Group();
    part.position.copy(bounds[i]!.getCenter(p)).sub(center);
    group.position.copy(p).negate();
    part.add(group);
    return part;
  });
}

function preparePieces(models: ItemModels, kind: Exclude<Breakable, "shotgun">, ancient: boolean) {
  const sculpted = isAncientItem(kind) && (kind !== "resolve" || ancient);
  const source = models.solid(kind);
  const size = new THREE.Box3().setFromObject(source, true).getSize(new THREE.Vector3());
  const pieces = sculpted
    ? ancientItemPieces(
        kind,
        (source.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>)
          .material,
      )
    : split(source);
  const scale = 0.88 / Math.max(size.x, size.y);
  return pieces.map((mesh) => ({
    mesh,
    start: mesh.position.clone().multiplyScalar(scale),
    scale: mesh.scale.clone().multiplyScalar(scale),
  }));
}

export class ItemBreaks {
  private readonly root = element(document.body, "item-break");
  private readonly line = element(this.root, "break-line");
  private readonly pieces = element(this.root, "break-pieces");
  private readonly canvas = document.createElement("canvas");
  get current() {
    return this.parts && !this.root.hidden
      ? { canvas: this.canvas, model: this.fragments }
      : undefined;
  }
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

  dispose() {
    for (const model of this.models.values())
      for (const { mesh } of model)
        if (mesh instanceof THREE.Group)
          mesh.traverse((part) => {
            if (part instanceof THREE.Mesh) part.geometry.dispose();
          });
    this.models.clear();
  }

  private readonly previous = new Float32Array(clocks.length);
  private shown?: Breakable;
  private left = 0;
  private notice?: Animation;
  private wasArmed = false;
  private lastShells = 0;
  private load = 0;

  private breakSoundDelay = 0;
  constructor(
    private readonly items: ItemModels,
    private readonly audio: GameAudio,
    private readonly onBreak: () => void,
  ) {
    this.line.setAttribute("role", "status");
    this.pieces.setAttribute("aria-hidden", "true");
    this.canvas.className = "break-fragment";
  }
  reset(world: DungeonWorld) {
    this.previous.fill(0);
    this.wasArmed = world.isShotgunEquipped;
    this.load = 0;
    this.lastShells = world.shotgunShells;
    this.left = this.breakSoundDelay = 0;
    this.pending.length = 0;

    this.line.textContent = "";
    this.draw();
  }
  private present() {
    if (!this.parts) return;
    const reduced = motionPreference.matches;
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
        mesh.position.x += sign * flight * this.spread * (0.11 + 0.022 * i);
        if (!reduced) mesh.position.y += 0.5 * t - 1.78 * t * t;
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
    const [, material] = breakables[kind];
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
    if (kind === "shotgun") return;
    const id = kind === "resolve" && ancient ? "ancient-heart" : kind;
    let model = this.models.get(id);
    if (!model) {
      model = preparePieces(this.items, kind, ancient);
      this.models.set(id, model);
    }
    this.spread = spread;
    this.duration = fall / 1000;
    this.parts = model;
    for (const { mesh } of model) this.fragments.add(mesh);
    this.pieces.append(this.canvas);
    this.present();
  }
  queue(kind: Breakable) {
    this.pending.push({ kind, ancient: this.ancient });
    this.advance(0);
  }
  private advance(delta: number) {
    if (this.left > 0) {
      this.left -= delta;
      // Two powers can end together. The next one takes over once this has been read.
      if (this.left > (this.pending.length ? 0.75 : 0)) return;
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
    this.notice = this.line.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.82 }, { opacity: 0 }],
      1550,
    );
    if ((kind === "phoenix-egg" && !ancient) || kind === "shotgun") {
      this.draw(kind);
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
    if (world.isShotgunEquipped && !world.unlimitedShells) {
      this.breakSoundDelay = 0.055;
      this.queue("shotgun");
    }
    if (world.isMapRevealed) this.queue("map");
  }
  frame(delta: number, world: DungeonWorld, playing: boolean, crossing: boolean) {
    if (!playing && !crossing) {
      if (!this.root.hidden) this.root.hidden = true;
      if (this.notice?.playState === "running") this.notice.pause();
      return;
    }
    if (this.root.hidden) this.root.hidden = false;
    if (this.notice?.playState === "paused") this.notice.play();
    this.age += delta;
    this.advance(delta);
    this.present();
    if (this.breakSoundDelay > 0) {
      this.breakSoundDelay = Math.max(0, this.breakSoundDelay - delta);
      if (!this.breakSoundDelay) this.audio.playShotgunBreak();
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
