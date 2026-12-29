import * as T from "three";
import { isSupply, type Supply } from "../game/ItemRules";
import type { DungeonRenderer } from "../systems/DungeonRenderer";
import { abandonedHeartModel, supplyModel } from "../world/AncientItems";
import type { DungeonWorld } from "../world/DungeonWorld";
import type { ChestRewardKind } from "../world/StaticDungeonScene";
import { torchModel } from "../world/TorchModel";
import { elements } from "./AppElements";
import type { KeyId } from "./copy";
import type { ItemBreaks } from "./ItemBreaks";

type Item = KeyId | ChestRewardKind | Supply | "hand-torch" | "abandoned-heart";

function view(parent: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  parent.prepend(canvas);
  return canvas;
}

const facing = -0.16;
const rock = 0.24;

function frame(body: T.Group, kind: Item) {
  const pivot = new T.Group();
  pivot.add(body);
  pivot.rotation.set(
    kind === "map" || kind === "mobility" ? 0.48 : 0.12,
    facing,
    kind === "shotgun" ? 0.64 : 0,
  );
  const bounds = new T.Box3().setFromObject(pivot, true);
  body.position.sub(pivot.worldToLocal(bounds.getCenter(new T.Vector3())));
  const aspect =
    isSupply(kind) && kind !== "shell-box"
      ? 0.44
      : ["bone", "iron", "eye", "crown"].includes(kind)
        ? 0.6
        : 1;
  // Fit the whole pickup turn once. A deep object like the cartridge
  // box exposes a wider face at the ends of the swing.
  bounds.makeEmpty();
  for (const angle of [facing - rock, facing + rock, facing]) {
    pivot.rotation.y = angle;
    bounds.expandByObject(pivot, true);
  }
  const halfWidth = Math.max(-bounds.min.x, bounds.max.x) / aspect;
  const halfHeight = Math.max(-bounds.min.y, bounds.max.y);
  pivot.scale.setScalar(0.47 / Math.max(halfWidth, halfHeight));
  return { pivot, aspect, targets: [] as HTMLCanvasElement[], last: -1 };
}

// One small orthographic view per distinct model. The game renderer draws
// them together before the main frame. Copy each live viewport directly to
// its DOM canvas so it follows CSS zoom, animation, fades and map layout.
export class ItemModels {
  private readonly scene = new T.Scene();
  private readonly stage = new T.Group();
  private readonly camera = new T.OrthographicCamera();
  private readonly models = new Map<Item, ReturnType<typeof frame>>();
  private readonly chips = [...document.querySelectorAll<HTMLCanvasElement>("canvas[data-item]")];
  private readonly banner = view(elements.pickupFeedback);
  private readonly keys = [
    ...elements.keySlots,
    ...document.querySelectorAll<HTMLElement>(".end-treasure i"),
  ].map((slot) => ({ id: slot.dataset.key as KeyId, canvas: view(slot) }));
  private readonly rounds = [...elements.shotgunValue.querySelectorAll("i")].map((slot) => ({
    slot,
    canvas: view(slot),
  }));
  private readonly owned = new Map<Item, T.Object3D>();
  private time = 0;
  private next = 0;
  private readonly torch = new T.Mesh(torchModel.geometry, torchModel.material);
  constructor(private readonly world: DungeonWorld) {
    const sun = new T.DirectionalLight(0xffecd1, 3.4);
    sun.position.set(-2, 3, 4);
    const rim = new T.DirectionalLight(0xffedcc, 4);
    rim.position.set(3, 1, -2);
    this.stage.scale.setScalar(0.025);
    this.scene.add(this.stage);
    this.scene.add(sun, rim, new T.HemisphereLight(0xfff4ea, 0xbba58f, 2.3));
    this.camera.position.z = 0.92;
    this.camera.near = 0.01;
    this.camera.far = 3;
  }
  // World pickups use zero alpha as an exposure mask. Keep their exact
  // material class, shader and texture references, but write coverage to
  // the transparent HUD instead. The world keeps its original blend state.
  private readonly finishes = new Map<T.Material, T.Material>();
  private finish(m: T.Material) {
    if (m.blending !== T.CustomBlending || m.blendSrcAlpha !== T.ZeroFactor) return m;
    let copy = this.finishes.get(m);
    if (!copy) {
      copy = m.clone();
      copy.blendSrcAlpha = T.OneFactor;
      this.finishes.set(m, copy);
      const release = () => {
        m.removeEventListener("dispose", release);
        this.finishes.get(m)?.dispose();
        this.finishes.delete(m);
      };
      m.addEventListener("dispose", release);
    }
    return copy;
  }
  // Copy only the transform hierarchy. In particular the biome finish on a
  // key is a live shader and would lose its hooks on a material clone.
  solid(kind: Item) {
    const source = this.source(kind);
    const model = new T.Group();
    source.updateWorldMatrix(true, true);
    const inverse = source.matrixWorld.clone().invert();
    source.traverse((child) => {
      if (!(child instanceof T.Mesh) || child.userData.vfxOnly) return;
      const material = Array.isArray(child.material)
        ? child.material.map((m) => this.finish(m))
        : this.finish(child.material);
      const mesh = new T.Mesh(child.geometry, material);
      mesh.matrix.multiplyMatrices(inverse, child.matrixWorld);
      mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      model.add(mesh);
    });
    return model;
  }

  private source(kind: Item) {
    if (kind === "hand-torch") return this.torch;
    if (kind === "bone" || kind === "iron" || kind === "eye" || kind === "crown")
      return this.world.getActiveFloorRuntime()!.pickups.find((p) => p.keyId === kind)!.keySignal!
        .keyAssembly;
    if (kind === "abandoned-heart" || isSupply(kind)) {
      let source = this.owned.get(kind);
      if (!source) {
        source = kind === "abandoned-heart" ? abandonedHeartModel() : supplyModel(kind);
        this.owned.set(kind, source);
      }
      return source;
    }
    const reward = this.world.rewardTemplate(kind);
    return kind === "shotgun" ? reward.getObjectByName("Shotgun handoff")! : reward;
  }
  // A stair changes the mesh owners but not the model, finish or pose.
  // Keep the framing and settled canvases. Repainting this whole atlas at
  // the sill would synchronously read the GPU back into every HUD slot.
  enterFloor() {
    for (const [kind, { pivot }] of this.models) {
      if (this.owned.has(kind) || kind === "hand-torch") continue;
      const previous = pivot.children[0]!;
      const body = this.solid(kind);
      body.position.copy(previous.position);
      previous.traverse((o) => {
        if (o instanceof T.Mesh) o.dispose();
      });
      pivot.remove(previous);
      pivot.add(body);
    }
  }

  reset() {
    for (const { pivot } of this.models.values()) pivot.removeFromParent();
    this.models.clear();
    this.next = 0;
  }
  dispose() {
    this.reset();
    for (const finish of this.finishes.values()) finish.dispose();
    this.finishes.clear();
    for (const root of this.owned.values())
      root.traverse((child) => {
        if (child instanceof T.Mesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
      });
  }
  private show(kind: Item, canvas: HTMLCanvasElement) {
    let model = this.models.get(kind);
    if (!model) {
      model = frame(this.solid(kind), kind);
      this.models.set(kind, model);
      this.stage.add(model.pivot);
    }
    model.targets.push(canvas);
    if (canvas.dataset.model !== kind) {
      this.next = 0;
      canvas.dataset.model = kind;
      if (canvas === this.banner) canvas.style.width = 60 * model.aspect + "px";
      model.last = -1;
    }
  }

  draw(
    renderer: DungeonRenderer & Pick<T.WebGLRenderer, "getClearAlpha" | "setClearAlpha">,
    breaks: ItemBreaks,
    dt: number,
    crossing = false,
  ) {
    if (!this.world.getActiveFloorRuntime()) return;
    this.time += dt;
    const moving = !this.world.reducedMotion;
    const feedback = elements.pickupFeedback;
    const showing = !crossing && feedback.classList.contains("is-active");
    for (const model of this.models.values()) model.targets.length = 0;
    if (!crossing) {
      for (const { id, canvas } of this.keys) this.show(id, canvas);
      for (const canvas of this.chips)
        if (!canvas.parentElement!.hidden) this.show(canvas.dataset.item as Item, canvas);
      const ammo = elements.shotgunValue.dataset;
      if (!elements.shotgunStatus.hidden) {
        const equipped = elements.shell.dataset.shotgun === "true";
        const count = equipped ? Number(ammo.rounds) : 1;
        for (let i = 0; i < Math.min(count, this.rounds.length); i++) {
          const { slot, canvas } = this.rounds[i]!;
          const kind = equipped
            ? slot.dataset.kind
            : Number(ammo.fireSpare) > 0 && !Number(ammo.spare)
              ? "fire-shell"
              : "shell";
          this.show((kind ?? "shell") as Supply, canvas);
        }
      }
      if (showing) {
        const kind = feedback.dataset.kind;
        if (kind && kind !== "notice")
          this.show(
            (kind === "key" ? feedback.dataset.key : kind === "flask" ? "resolve" : kind) as Item,
            this.banner,
          );
      }
    }

    // Only live poses need a new pass. Settled keys and rounds cost no
    // draw calls until their model, floor, or slot changes.
    const source = elements.scene;
    const parts = breaks.current;
    const refresh = this.time >= this.next;
    let n = 0;
    for (const model of this.models.values()) {
      const { targets, pivot } = model;
      const rocking = moving && showing && targets.includes(this.banner);
      const angle = rocking ? facing + rock * Math.sin(this.time * 3.2) : facing;
      pivot.visible =
        targets.length > 0 && (model.last < 0 || (refresh && pivot.rotation.y !== angle));
      if (!pivot.visible) continue;
      pivot.rotation.y = angle;
      model.last = n++;
    }
    if (!n && !parts) return;
    if (refresh) this.next = this.time + 1 / 24;
    // Keep the break volume below the status row, with space for the
    // downward arc. The same orthographic scale is used on both axes.
    const start = parts ? 3 : 0;
    const size = Math.min(
      96,
      Math.floor(
        Math.min(source.width, source.height) / (Math.max(2, Math.ceil(Math.sqrt(n))) + start),
      ),
    );
    if (!size) return;
    const cols = Math.floor(source.width / size);
    const h = source.height / size,
      w = source.width / size;
    const lens = this.camera;
    lens.left = (-w / 2) * this.stage.scale.x;
    lens.right = (w / 2) * this.stage.scale.x;
    lens.top = (h / 2) * this.stage.scale.x;
    lens.bottom = (-h / 2) * this.stage.scale.x;
    lens.updateProjectionMatrix();
    const place = (obj: T.Object3D, x: number, y: number) =>
      obj.position.set(x - w / 2, h / 2 - y, 0);
    const copy = (
      canvas: HTMLCanvasElement,
      x: number,
      y: number,
      width: number,
      height: number,
    ) => {
      const sx = Math.round(x * size),
        sy = Math.round(y * size),
        sw = Math.round(width * size),
        sh = Math.round(height * size);
      if (canvas.width !== sw) canvas.width = sw;
      if (canvas.height !== sh) canvas.height = sh;
      const viewport = canvas.getContext("2d")!;
      viewport.globalCompositeOperation = "copy";
      viewport.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
    };
    for (const { pivot, last } of this.models.values()) {
      if (pivot.visible) place(pivot, (last % cols) + 0.5, Math.floor(last / cols) + start + 0.5);
    }
    if (parts) {
      this.stage.add(parts.model);
      place(parts.model, 1, 0.84);
    }
    const alpha = renderer.getClearAlpha();
    try {
      renderer.setClearAlpha(0);
      renderer.render(this.scene, lens);
    } finally {
      renderer.setClearAlpha(alpha);
    }
    if (parts) {
      copy(parts.canvas, 0, 0, 2, 2.4);
      parts.model.removeFromParent();
    }
    for (const { pivot, last, targets, aspect } of this.models.values()) {
      const index = last;
      if (!pivot.visible) continue;
      for (const canvas of targets)
        copy(
          canvas,
          (index % cols) + (1 - aspect) / 2,
          Math.floor(index / cols) + start,
          aspect,
          1,
        );
    }
  }
}
