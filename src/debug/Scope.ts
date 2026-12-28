import {
  Vector3,
  MeshBasicMaterial,
  type Material,
  type Mesh,
  type Light,
  type Object3D,
} from "three";
import { ResidentEnemyRuntimeOwner } from "../world/ResidentEnemyRuntime";
import type { Ports } from "./PlayTools";

export const switches = [
  "fog",
  "darkness",
  "lights",
  "particles",
  "shadows",
  "post",
  "wireframe",
  "collision",
  "routes",
  "view",
  "hud",
] as const;
export type Switch = (typeof switches)[number];
export class Scope {
  readonly look = {
    fog: true,
    darkness: true,
    lights: true,
    particles: true,
    shadows: true,
    post: true,
    wireframe: false,
    collision: false,
    routes: false,
    view: false,
    hud: true,
  };
  private frames = new Float32Array(180);
  private count = 0;
  private worst = 0;
  private lights: Light[] = [];
  private meshes: Mesh[] = [];
  private scene?: Object3D;
  private hidden: Object3D[] = [];
  private override: Material | null = null;
  private wire = new MeshBasicMaterial({ color: 0xe8e8e8, wireframe: true });
  private previous: number[] = [];
  private floor?: object | null;
  private route = { x: 0, z: 0 };
  private density = 0;
  private exposure = 1;
  private start = 0;
  private lastCpu = 0;
  private lastRender = 0;
  private lastPrograms = 0;
  private hitches: { at: number; gap: number; cpu: number; render: number; cause: string }[] = [];
  private canvas?: HTMLCanvasElement;
  private ctx?: CanvasRenderingContext2D;
  private v = new Vector3();
  constructor(private p: Ports) {}
  reset() {
    this.count = this.worst = 0;
    this.hitches.length = 0;
    this.frames.fill(0);
  }
  snapshot() {
    const {
      renderer: { info },
      world,
    } = this.p;
    const actors = world.getActiveEnemyRuntime()?.actors;
    const memory = performance as Performance & { memory?: { usedJSHeapSize: number } };
    return {
      ms: this.frames[(this.count + 179) % 180],
      worst: this.worst,
      frames: Array.from(
        { length: Math.min(180, this.count) },
        (_, i) => this.frames[(Math.max(0, this.count - 180) + i) % 180],
      ),
      hitches: this.hitches.slice(),
      calls: info.render.drawCalls ?? info.render.calls,
      triangles: info.render.triangles,
      programs: info.memory.programs ?? info.programs?.length ?? null,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      heapBytes: memory.memory?.usedJSHeapSize ?? null,
      lights: this.lights.filter((l) => {
        if (!this.look.lights || l.intensity <= 0 || !l.layers.test(this.p.camera.layers))
          return false;
        for (let n: Object3D | null = l; n; n = n.parent) if (!n.visible) return false;
        return true;
      }).length,
      creatures: actors?.filter((a) => !a.defeated).length ?? 0,
      backend: this.p.backend,
    };
  }
  begin(gap: number, loading: boolean) {
    this.start = performance.now();
    this.frames[this.count++ % 180] = gap;
    this.worst = Math.max(gap, this.worst);
    if (gap > 34) {
      const info = this.p.renderer.info;
      const programs = info.memory.programs ?? info.programs?.length ?? 0;
      const cause = loading
        ? "loading"
        : document.hidden
          ? "hidden"
          : programs > this.lastPrograms
            ? "programs"
            : this.lastRender > 20
              ? "render"
              : this.lastCpu > 20
                ? "update"
                : "unknown";
      this.hitches.push({ at: this.start, gap, cpu: this.lastCpu, render: this.lastRender, cause });
      if (this.hitches.length > 80) this.hitches.shift();
    }
    this.lastPrograms =
      this.p.renderer.info.memory.programs ?? this.p.renderer.info.programs?.length ?? 0;
  }
  private scan() {
    const { scene } = this.p;
    this.meshes.length = this.lights.length = 0;
    scene.traverse((o) => {
      if ((o as Light).isLight) this.lights.push(o as Light);
      if (
        (o as Mesh).isMesh ||
        (o as Mesh & { isPoints?: boolean }).isPoints ||
        o.name === "Dungeon atmosphere"
      )
        this.meshes.push(o as Mesh);
    });
    this.floor = this.p.world.getActiveFloorRuntime();
    this.scene = scene;
  }
  refresh() {
    this.scene = undefined;
  }
  before() {
    const { renderer, scene, world } = this.p,
      l = this.look;
    if (this.scene !== scene || this.floor !== world.getActiveFloorRuntime()) this.scan();
    this.exposure = renderer.toneMappingExposure;
    if (!l.darkness) renderer.toneMappingExposure *= 3;
    if (scene.fog && "density" in scene.fog) {
      this.density = scene.fog.density;
      if (!l.fog) scene.fog.density = 0;
    }
    if (!l.lights)
      for (const light of this.lights) {
        this.previous.push(light.intensity);
        light.intensity = 0;
      }
    this.override = scene.overrideMaterial;
    if (l.wireframe) scene.overrideMaterial = this.wire;
    if (!l.shadows || !l.particles)
      for (const mesh of this.meshes) {
        if (!mesh.visible) continue;
        if (
          (!l.shadows &&
            (world
              .getActiveEnemyRuntime()
              ?.shadowBatches.has(mesh as import("three").InstancedMesh) ||
              /projected creature|contact shadow|muzzle silhouette/i.test(mesh.name))) ||
          (!l.particles &&
            (mesh.type === "Points" || /particle|mote|Dungeon atmosphere/i.test(mesh.name)))
        ) {
          mesh.visible = false;
          this.hidden.push(mesh);
        }
      }
    this.lastCpu = performance.now() - this.start;
  }
  after() {
    this.lastRender = performance.now() - this.start - this.lastCpu;
    const { renderer, scene } = this.p;
    renderer.toneMappingExposure = this.exposure;
    if (scene.fog && "density" in scene.fog) scene.fog.density = this.density;
    for (let i = 0; i < this.previous.length; i++) this.lights[i].intensity = this.previous[i];
    for (const mesh of this.hidden) mesh.visible = true;
    scene.overrideMaterial = this.override;
    this.previous.length = this.hidden.length = 0;
    this.draw();
  }
  private point(x: number, y: number, z: number, line = false) {
    const p = this.v.set(x, y, z).project(this.p.camera);
    if (p.z > 1 || p.z < -1) return false;
    const sx = ((1 + p.x) * innerWidth) / 2,
      sy = ((1 - p.y) * innerHeight) / 2;
    if (line) this.ctx!.lineTo(sx, sy);
    else this.ctx!.moveTo(sx, sy);
    return true;
  }
  private draw() {
    const { routes, view, collision } = this.look;
    if (!routes && !view && !collision) {
      if (this.canvas) this.canvas.hidden = true;
      return;
    }
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:10000";
      document.body.append(this.canvas);
      this.ctx = this.canvas.getContext("2d")!;
    }
    const {
      canvas,
      ctx: c,
      p: { world, camera },
    } = this;
    if (!c) return;
    canvas.hidden = false;
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
    }
    c.clearRect(0, 0, innerWidth, innerHeight);
    const r = world.getActiveEnemyRuntime();
    if (!(r instanceof ResidentEnemyRuntimeOwner)) return;
    if (collision) {
      c.beginPath();
      c.strokeStyle = "#ddd9";
      for (const b of r.colliders) {
        if (Math.abs(camera.position.x - b.minX) > 14 || Math.abs(camera.position.z - b.minZ) > 14)
          continue;
        const low = b.minY ?? 0.02,
          high = b.maxY ?? 2;
        for (let i = 0; i < 4; i++) {
          const x = i & 1 ? b.maxX : b.minX,
            z = i & 2 ? b.maxZ : b.minZ;
          if (this.point(x, low, z)) this.point(x, high, z, true);
          if (!(i & 1)) {
            if (this.point(x, low, z)) this.point(b.maxX, low, z, true);
            if (this.point(x, high, z)) this.point(b.maxX, high, z, true);
          }
          if (!(i & 2)) {
            if (this.point(x, low, z)) this.point(x, low, b.maxZ, true);
            if (this.point(x, high, z)) this.point(x, high, b.maxZ, true);
          }
        }
      }
      c.stroke();
    }
    for (const a of r.actors) {
      if (a.defeated) continue;
      const { x, y, z } = a.position;
      if (view && this.point(x, y, z)) {
        c.strokeStyle = "#ffc376";
        c.beginPath();
        for (let angle = -0.5; angle <= 0.5; angle += 0.5) {
          const theta = (a.bearing ?? a.yaw) + angle;
          this.point(x, y, z);
          this.point(x + Math.sin(theta) * 3, y, z + Math.cos(theta) * 3, true);
        }
        c.stroke();
        c.fillStyle = "#fff";
        c.fillText(
          a.kind,
          ((1 + this.v.set(x, y, z).project(camera).x) * innerWidth) / 2,
          ((1 - this.v.y) * innerHeight) / 2,
        );
      }
      if (routes) {
        c.strokeStyle = "#eee";
        c.beginPath();
        const pos = this.route;
        pos.x = x;
        pos.z = z;
        if (this.point(x, 0.1, z))
          for (let i = 0; i < 32 && r.path.nextStepInto(pos, pos); i++)
            if (!this.point(pos.x, 0.1, pos.z, true)) break;
        c.stroke();
      }
    }
  }
}
