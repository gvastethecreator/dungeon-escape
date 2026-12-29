import * as T from "three";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import type { DungeonRenderer } from "../systems/DungeonRenderer";
import type { DungeonWorld } from "./DungeonWorld";

// The inset reads the same flight as the sockets. Only its camera is delayed.
export class KeyCamera {
  private readonly lens = new T.PerspectiveCamera(51, 16 / 9, 0.055, 11);
  private readonly target = new T.WebGLRenderTarget(256, 144, { type: T.HalfFloatType });
  private readonly screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly image: T.Mesh<T.PlaneGeometry, T.Material>;
  private readonly trim = document.createElement("div");
  private readonly aim = new T.Vector3();
  private readonly threat = new T.Vector3();
  private readonly lampPosition = new T.Vector3();
  private readonly lampColor = new T.Color();
  private lamp?: T.PointLight;
  private next = 0;
  private order = 0;
  private opened = 0;
  private readonly boom = new T.Vector3();
  private readonly offset = new T.Vector3();
  private readonly probe = new T.Vector3();
  private readonly fullSize = new T.Vector3();
  private insetScale = 1;
  private live = false;
  private obscuredUntil = 0;
  private warmed = false;

  constructor(
    shell: HTMLElement,
    private readonly tsl: boolean,
  ) {
    const material = tsl
      ? requireTslBuilder<typeof import("./KeyCamera.tsl").insetMaterial>("key-camera")(
          this.target.texture,
        )
      : new T.MeshBasicMaterial({
          map: this.target.texture,
          color: new T.Color(1.55, 1.55, 1.55),
          fog: false,
        });
    material.depthTest = material.depthWrite = false;
    this.image = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    this.trim.className = "key-camera";
    this.trim.hidden = true;
    this.trim.setAttribute("aria-hidden", "true");
    shell.append(this.trim);
    this.image.frustumCulled = false;
    this.lens.layers.set(30);
    this.resize();
  }

  resize() {
    const w = innerWidth,
      h = innerHeight;
    const width = Math.round(Math.min(w * 0.192, h * 0.288)),
      height = Math.round((width * 9) / 16);
    const right = Math.round(Math.max(0.045 * w, 0.5 * w - 0.86 * h)),
      top = Math.round(0.27 * h);
    Object.assign(this.trim.style, {
      right: right + "px",
      top: top + "px",
      width: width + "px",
      height: height + "px",
    });
    this.fullSize.set(width / w, height / h, 1);
    this.image.scale.copy(this.fullSize).multiplyScalar(this.insetScale);
    this.image.position.set(1 - (2 * right + width) / w, 1 - (2 * top + height) / h, -1);
    this.next = 0;
  }

  // Share the actual stonework, door leaves, lock and key. The hero, enemy
  // rigs and room effects belong only to the main view. Keep its light set
  // so both views use the same shader variants.
  warm(
    renderer: DungeonRenderer & { outputColorSpace: string },
    scene: T.Scene,
    world: DungeonWorld,
    viewer: T.PerspectiveCamera,
  ) {
    const include = (o: T.Object3D) => {
      // LocalLightGrid replaces the individual pickup lights with a fixed
      // pool. Re-enabling those sources creates new pipelines during flight.
      if (o.layers.isEnabled(0)) o.layers.enable(30);
    };
    scene.traverse((o) => {
      if (o.userData.spatialChunkRole === "structure" || o instanceof T.Light) include(o);
      if (o.userData.tunnel) o.traverse(include);
    });
    const floor = world.getActiveFloorRuntime();
    this.lamp = floor?.root.children.find(
      (o): o is T.PointLight => o instanceof T.PointLight && o.layers.isEnabled(0),
    );
    if (floor) {
      for (const door of floor.doors) door.root.traverse(include);
      for (const frame of floor.doorBatchRoots) frame.traverse(include);
      for (const p of floor.pickups) if (p.keySignal) p.object.traverse(include);
    }
    if (this.warmed) return;
    this.warmed = true;
    const previous = renderer.getRenderTarget();
    this.lens.position.copy(viewer.position);
    this.lens.quaternion.copy(viewer.quaternion);
    try {
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.lens);
    } finally {
      renderer.setRenderTarget(previous);
    }
    this.draw(renderer);
  }

  hide() {
    if (this.live) this.trim.hidden = true;
    this.live = false;
    this.next = 0;
  }

  capture(
    renderer: DungeonRenderer,
    scene: T.Scene,
    world: DungeonWorld,
    viewer: T.PerspectiveCamera,
    now: number,
  ) {
    const keys = world.itemMotion.keys;
    const flight = keys.follow();
    if (!flight || !keys.field || now < this.obscuredUntil) return this.hide();
    // Yield the corner to approaching enemies instead of hiding a threat.
    viewer.updateMatrixWorld();
    for (const actor of world.getActiveEnemyRuntime()?.actors ?? []) {
      if (actor.defeated || viewer.position.distanceToSquared(actor.position) > 49) continue;
      const v = this.threat.copy(actor.position);
      v.y += 0.85;
      v.project(viewer);
      if (
        v.z < 1 &&
        v.z > 0 &&
        Math.abs(v.x - this.image.position.x) < this.fullSize.x + 0.18 &&
        Math.abs(v.y - this.image.position.y) < this.fullSize.y + 0.42
      ) {
        this.obscuredUntil = now + 350;
        return this.hide();
      }
    }
    if (this.order !== flight.order) {
      this.order = flight.order;
      if (this.live) {
        this.obscuredUntil = now + 65;
        return this.hide();
      }
    }
    const { route, point, distance } = flight,
      eye = this.lens.position;
    // The trim is DOM, the view itself is a quad. Open both on departure
    // and close them on approach without keeping a stale image over a threat.
    if (!this.live) this.opened = now;
    const size = world.reducedMotion
      ? 1
      : T.MathUtils.smoothstep(now - this.opened, 0, 165) *
        T.MathUtils.smoothstep(Math.min(distance - 0.65, route.length - distance), 0, 0.88);
    if (this.insetScale !== size) {
      this.insetScale = size;
      this.image.scale.copy(this.fullSize).multiplyScalar(size);
      this.trim.style.scale = String(size);
    }
    // Sample the boom on the same route even while hidden by a wall.
    // Ease the lateral component instead of swapping two camera positions.
    if (now < this.next) return;
    const elapsed = this.live ? (now - this.next + 32) / 1000 : 0;
    this.next = now + 32;
    const offset = this.offset;
    route.at(distance - 1.08, offset).sub(point);
    const x = offset.x;
    offset.x += 0.42 * offset.z;
    offset.z -= 0.42 * x;
    offset.y = 0;
    const clear = keys.field.clearance;
    const fit = (arm: T.Vector3) => {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 7; i++) {
        const test = i === 0 ? 1 : (lo + hi) * 0.5;
        this.probe.copy(point).addScaledVector(arm, test);
        if (clear.clear(point, this.probe.x, this.probe.z, 0.12)) {
          lo = test;
          if (test === 1) break;
        } else hi = test;
      }
      arm.multiplyScalar(lo);
    };
    fit(offset);
    this.boom.lerp(offset, this.live ? 1 - Math.exp(-elapsed * 23) : 1);
    fit(this.boom);
    eye.copy(point).add(this.boom);
    eye.y = Math.min(2.54, point.y + 0.84);
    route.at(distance + 0.13, this.aim);
    this.lens.lookAt(this.aim);
    const previous = renderer.getRenderTarget();
    // Only the flying key needs a new transform in this pass. The main
    // view updates the entire scene once immediately afterwards.
    const update = scene.matrixWorldAutoUpdate;
    flight.pickup!.object.updateWorldMatrix(true, true);
    for (const door of world.getActiveFloorRuntime()!.doors)
      if (door.targetOpen && door.openness < 0.999) door.root.updateWorldMatrix(true, true);
    // The real light pool follows the player. Borrow one slot just for the
    // inset so the moving key still lights the walls far from the player.
    const lamp = this.lamp,
      intensity = lamp?.intensity,
      range = lamp?.distance;
    if (lamp) {
      this.lampPosition.copy(lamp.position);
      this.lampColor.copy(lamp.color);
      lamp.position.copy(point).lerp(eye, 0.28);
      lamp.color.copy(flight.pickup!.keySignal!.light.color);
      lamp.intensity = 3.4;
      lamp.distance = 5.6;
      lamp.updateMatrixWorld();
    }
    try {
      scene.matrixWorldAutoUpdate = false;
      world.updateSight(this.lens);
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.lens);
    } finally {
      if (lamp) {
        lamp.position.copy(this.lampPosition);
        lamp.color.copy(this.lampColor);
        lamp.intensity = intensity!;
        lamp.distance = range!;
        lamp.updateMatrixWorld();
      }
      scene.matrixWorldAutoUpdate = update;
      renderer.setRenderTarget(previous);
    }
    if (!this.live) this.trim.hidden = false;
    this.live = true;
  }

  present(renderer: DungeonRenderer & { outputColorSpace: string }) {
    if (this.live) this.draw(renderer);
  }

  private draw(renderer: DungeonRenderer & { outputColorSpace: string }) {
    const clear = renderer.autoClear;
    const tone = renderer.toneMapping,
      space = renderer.outputColorSpace;
    // RenderPipeline already wrote the canvas. A second WebGPU color pass
    // would blit an empty background over it, so convert on this quad alone.
    if (this.tsl) {
      renderer.toneMapping = T.NoToneMapping;
      renderer.outputColorSpace = T.LinearSRGBColorSpace;
    }
    renderer.autoClear = false;
    try {
      renderer.render(this.image, this.screen);
    } finally {
      renderer.autoClear = clear;
      if (this.tsl) {
        renderer.toneMapping = tone;
        renderer.outputColorSpace = space;
      }
    }
  }

  dispose() {
    this.trim.remove();
    this.target.dispose();
    this.image.geometry.dispose();
    this.image.material.dispose();
  }
}
