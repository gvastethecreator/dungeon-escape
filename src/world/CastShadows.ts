import { supports, type Support } from "./ImpactReceivers";
import * as THREE from "three";
import type { DungeonData } from "../dungeon/types";
import { FLOOR } from "../dungeon/generateDungeon";
import { viewFromBearing, viewHeight, viewWidth } from "./AncientTurns";
import type { EnemyAnimationBatch, EnemyPresentationActor } from "./EnemyPresentation";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import { ENEMY_VISUAL_METRICS, ENEMY_VISUAL_METRIC_FRAME_SIZE } from "./EnemyVisualSizes.generated";
import { response } from "./PowerReactions";
import type { Emitter } from "../systems/LightVolume";
import type { ControllerState } from "../player/FirstPersonController";
import { runnerScale, runnerSetback } from "../player/RunnerLegs";
import { FOOT_CLEARANCE } from "../player/VerticalMotion";

// Sixteen poses per loadout by eight bearings, baked from the same skinned runner as the view.
const runnerMap =
  typeof Bun !== "undefined"
    ? new THREE.Texture()
    : await new THREE.TextureLoader().loadAsync("/assets/models/runner-shadow.webp");
const columns = 12;
const rows = 8;
const floatsPerVertex = 9;
const stride = (columns + 1) * (rows + 1);
const spans = 8;
const pairedStride = 2 * spans * (rows + 1);

// One transient receiver mesh per atlas. The columns follow rays from the
// light through the sprite. Insert a vertex row at the floor/wall crease.
class Receiver {
  private readonly data: Float32Array;
  private readonly buffer: THREE.InterleavedBuffer;
  private readonly openGround = new Float64Array(rows + 1);
  private readonly openAltitude = new Float64Array(rows + 1);
  private readonly openAlpha = new Float64Array(rows + 1);
  private readonly geometry = new THREE.BufferGeometry();
  count = 0;
  constructor(
    root: THREE.Group,
    map: THREE.Texture,
    capacity: number,
    private readonly soft = false,
  ) {
    const maxSheets = capacity * (soft ? 2 : 3);
    const width = soft ? columns : spans;
    const vertices = soft ? stride : pairedStride;
    // Position, UV and opacity always move together. Keep black RGB at
    // zero and upload only the used prefix in one contiguous write.
    this.data = new Float32Array(vertices * maxSheets * floatsPerVertex);
    this.buffer = new THREE.InterleavedBuffer(this.data, floatsPerVertex);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const index = new (vertices * maxSheets > 65535 ? Uint32Array : Uint16Array)(
      maxSheets * width * rows * 6,
    );
    let head = 0;
    for (let i = 0; i < maxSheets; i++)
      for (let x = 0; x < width; x++)
        for (let y = 0; y < rows; y++) {
          const a = i * vertices + (soft ? x : 2 * x) * (rows + 1) + y,
            b = a + rows + 1;
          index[head++] = a;
          index[head++] = b;
          index[head++] = a + 1;
          index[head++] = b;
          index[head++] = b + 1;
          index[head++] = a + 1;
        }
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(this.buffer, 3, 0));
    this.geometry.setAttribute("uv", new THREE.InterleavedBufferAttribute(this.buffer, 2, 3));
    this.geometry.setAttribute("color", new THREE.InterleavedBufferAttribute(this.buffer, 4, 5));
    this.geometry.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    mat.forceSinglePass = true;
    const mesh = new THREE.Mesh(this.geometry, mat);
    mesh.name = "Projected creature silhouettes";
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    root.add(mesh);
  }
  finish() {
    this.geometry.setDrawRange(0, this.count * (this.soft ? columns : spans) * rows * 6);
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(
      0,
      this.count * (this.soft ? stride : pairedStride) * floatsPerVertex,
    );
    this.buffer.needsUpdate = true;
  }
  draw(
    actor: EnemyPresentationActor,
    batch: EnemyAnimationBatch,
    light: Emitter,
    alpha: number,
    clip: CastShadows,
  ) {
    const matrix = actor.batch.instanceMatrix.array,
      i = actor.instanceIndex,
      k = i * 16;
    const x = matrix[k + 12]!,
      z = matrix[k + 14]!;
    let y = matrix[k + 13]!;
    const d = Math.hypot(x - light.x, z - light.z);
    if (d < 0.12 || alpha < 0.012) return;
    const dx = (x - light.x) / d,
      dz = (z - light.z) / d;
    const rect = batch.atlasFrameAttribute;
    let u = rect.getX(i),
      v = rect.getY(i),
      du = rect.getZ(i),
      dv = rect.getW(i);
    const turns = batch.animation.turns;
    const fx = response(actor);
    const turn = actor.castStrip;
    let width = Math.hypot(matrix[k]!, matrix[k + 1]!, matrix[k + 2]!);
    let height = Math.hypot(matrix[k + 4]!, matrix[k + 5]!, matrix[k + 6]!);
    if (height < 0.01 || width < 0.01) return;
    if (turns && turn && actor.turnFrame) {
      const bearing = actor.castBearing ?? actor.yaw;
      const view = viewFromBearing(Math.atan2(-dx, -dz) - bearing);
      const frame =
        fx.event === "blast" ? turns.death[view] : turn[(actor.castPose ?? 0) * 8 + view];
      if (frame) {
        const [w, h] = batch.animation.size;
        u = frame.x / w;
        v = 1 - (frame.y + frame.h) / h;
        du = frame.w / w;
        dv = frame.h / h;
        width *= viewWidth(frame) / viewWidth(actor.turnFrame);
        // The light sees a different crop. Keep its opaque feet on the same plane.
        const mood = batch.material.userData.enemyBiomeMood as keyof typeof ENEMY_VISUAL_METRICS;
        const bottom = ENEMY_VISUAL_METRICS[mood][actor.kind].bottom;
        const fullHeight = height / viewHeight(actor.turnFrame);
        const projectedHeight = fullHeight * viewHeight(frame);
        y +=
          (projectedHeight - height) * 0.5 +
          ((bottom[actor.turnFrame.metric]! - bottom[frame.metric]!) * fullHeight) /
            ENEMY_VISUAL_METRIC_FRAME_SIZE;
        height = projectedHeight;
      }
    }
    const angle = actor.roll + fx.roll + fx.turn.bank + fx.motion.roll;
    const pitch = fx.turn.pitch + fx.motion.pitch;
    if (pitch) height *= Math.cos(pitch);
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    this.project(x, y, z, width, height, u, v, du, dv, cos, sin, light, alpha, clip, d);
  }

  project(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    u: number,
    v: number,
    du: number,
    dv: number,
    cos: number,
    sin: number,
    light: Emitter,
    alpha: number,
    clip: CastShadows,
    d = Math.hypot(x - light.x, z - light.z),
  ) {
    const dx = (x - light.x) / d,
      dz = (z - light.z) / d;
    const atlasWidth = width,
      atlasHeight = height;
    width = Math.abs(cos) * atlasWidth + Math.abs(sin) * atlasHeight;
    height = Math.abs(cos) * atlasHeight + Math.abs(sin) * atlasWidth;
    // Limit grazing projections. The footprint still lengthens with
    // distance, and the vertical component continues up the first wall.
    const slope = Math.min(4.2, d / Math.max(0.46, light.y - 0.46 * height));
    const top = y + height * 0.5;
    if (top <= 0) return;
    const sourceY = Math.max(0.18, light.y);
    const maxGround = (top * d) / Math.max(0.01, sourceY - top);
    const extent = this.soft ? Math.min(6, top * slope) : Math.min(7, maxGround);
    const depth = Math.max(1, d);
    const blur = this.soft ? 0 : 0.028 + 0.031 * THREE.MathUtils.smoothstep(d, 1, 7);
    // The runner atlas already includes a soft penumbra.
    const sheets = !this.soft && clip.fine && alpha > 0.12 ? 3 : 1;
    // The two outer rays bound every column. Only skip a whole projection
    // when both ends of that expanding strip, including its maximum wall
    // height, lie outside the same plane. An offscreen caster can still
    // project into the view.
    if (clip.planes) {
      const half = width * 0.5;
      const far =
        half +
        extent *
          ((half * (this.soft ? 0.8 : 1)) / Math.max(1, d) + (this.soft ? 0 : blur + 0.09 / depth));
      const rise = Math.max(0, top) * (1 + extent / Math.max(0.6, d));
      for (const plane of clip.planes) {
        const n = plane.normal;
        const across = Math.abs(n.z * dx - n.x * dz);
        const along = n.x * dx + n.z * dz;
        const base = n.x * x + n.z * z + n.y * 0.024 + plane.constant;
        if (
          base + Math.max(0, n.y * rise) + Math.max(across * half, along * extent + across * far) <
          -0.01
        )
          return;
      }
    }
    clip.nearby(x, z, extent + width);
    const weight = 1 - Math.pow(1 - Math.min(0.94, alpha), 1 / sheets);
    // All unobstructed rays have the same depths and fade for this light.
    // Compute them once across all columns and penumbra samples.
    const data = this.data;
    let openReady = false;
    for (let layer = 0; layer < sheets; layer++) {
      const sway = !this.soft && light.lamp ? (0.18 * (light.cast - 0.96)) / depth : 0;
      const bias = sway + (sheets === 1 ? 0 : (layer - 1) * blur);
      if (!this.soft) clip.divide(x, z, dx, dz, width * 0.5, depth, extent, bias);
      let offset = this.count++ * (this.soft ? stride : pairedStride) * floatsPerVertex;
      for (let col = 0; col < (this.soft ? columns + 1 : 2 * spans); col++) {
        const edge = (col + 1) >> 1;
        const across = this.soft ? (col / columns - 0.5) * width : clip.cuts[edge]!;
        const sx = x - dz * across,
          sz = z + dx * across;
        const spread = (across * (this.soft ? 0.8 : 1)) / depth + bias;
        const vx = dx - dz * spread,
          vz = dz + dx * spread;
        // Probe just inside this face, but write the shared edge exactly.
        const eps = this.soft ? 0 : (col % 2 ? -1 : 1) * 0.00001;
        const hit = clip.distance(
          sx - dz * eps,
          sz + dx * eps,
          vx - (dz * eps) / depth,
          vz + (dx * eps) / depth,
          extent,
          this.soft ? 0.024 : 0.006,
        );
        // At distance t behind the feet, the ray reaching the ground
        // crossed the billboard at light.y * t / (d+t). Above that cut
        // the receiver is vertical and magnifies by (d+t)/d.
        const wall = hit < extent;
        const magnification = 1 + hit / Math.max(d, 0.6);
        const bend = this.soft ? THREE.MathUtils.smoothstep(extent - hit, 0, 0.86) : 1;
        const cut = THREE.MathUtils.lerp(
          extent / slope,
          Math.min(top, (Math.max(0.18, light.y) * hit) / (d + hit)),
          bend,
        );
        const wallTop = clip.wallTop;
        const end = wall && cut === top ? Math.min(hit, maxGround) : hit;
        for (let row = 0; row <= rows; row++) {
          let ground: number,
            altitude: number,
            rise = 0,
            opacity: number;
          if (!wall && openReady) {
            ground = this.openGround[row]!;
            altitude = this.openAltitude[row]!;
            opacity = this.openAlpha[row]!;
          } else {
            const fraction = Math.min(1, row / 5);
            ground = end * (this.soft ? fraction : fraction * (0.42 + 0.58 * fraction));
            altitude =
              row <= 5
                ? THREE.MathUtils.lerp(ground / slope, (sourceY * ground) / (d + ground), bend)
                : cut + (Math.min(top - cut, wallTop / magnification) * (row - 5)) / 3;
            if (wall && row > 5) rise = Math.max(0, altitude - cut) * magnification * bend;
            const fade =
              (1 - 0.58 * THREE.MathUtils.smoothstep(ground + rise * 0.32, 1.2, 5.8)) *
              (1 - THREE.MathUtils.smoothstep(rise, 3.7, 4.18));
            // Looking down exposes the near edge of the runner's shadow between the boots.
            opacity = this.soft
              ? row === 0
                ? 0
                : weight * fade
              : weight *
                (1 - 0.52 * THREE.MathUtils.smoothstep(ground + rise * 0.5, 0.18, 4.6)) *
                (1 - THREE.MathUtils.smoothstep(ground, 4.8, 7)) *
                (1 - THREE.MathUtils.smoothstep(rise, 3.75, 4.35));
            if (!wall) {
              this.openGround[row] = ground;
              this.openAltitude[row] = altitude;
              this.openAlpha[row] = opacity;
            }
          }
          // Separate the three samples vertically too, anchored at the feet.
          const penumbra =
            sheets > 1 ? (layer === 1 ? -0.52 : 0.26) * blur * (ground + rise * 0.5) : 0;
          const h = 0.5 + ((altitude - y + penumbra) * cos - across * sin) / atlasHeight;
          const horizontal = 0.5 + (across * cos + (altitude - y) * sin) / atlasWidth;
          const valid =
            horizontal >= -0.001 && horizontal <= 1.001 && h >= -0.001 && h <= 1.001 && hit > 0;
          data[offset] = sx + vx * ground;
          data[offset + 1] = 0.024 + rise;
          data[offset + 2] = sz + vz * ground;
          data[offset + 3] = u + du * THREE.MathUtils.clamp(horizontal, 0.006, 0.994);
          data[offset + 4] = v + dv * THREE.MathUtils.clamp(h, 0.006, 0.994);
          data[offset + 8] = valid ? opacity : 0;
          offset += floatsPerVertex;
        }
        if (!wall) openReady = true;
      }
    }
  }
}

export class CastShadows {
  player?: ControllerState;
  held: "empty" | "torch" | "shotgun" = "empty";
  private readonly batches = new Map<THREE.Texture, Receiver>();
  private readonly frustum = new THREE.Frustum();
  private readonly clipMatrix = new THREE.Matrix4();
  planes?: THREE.Plane[];
  wallTop = Infinity;
  private readonly objects: Support[] = [];
  private readonly near: Support[] = [];
  nearby(x: number, z: number, reach: number) {
    this.near.length = 0;
    for (const b of this.objects) {
      if ((b.center.x - x) ** 2 + (b.center.z - z) ** 2 > (reach + b.radius) ** 2) continue;
      this.near.push(b);
    }
  }
  private blockers = new Uint8Array(0);
  private dungeon!: DungeonData;
  private tile = 1;
  fine = true;

  register(root: THREE.Group, batches: Iterable<EnemyAnimationBatch>) {
    this.batches.set(runnerMap, new Receiver(root, runnerMap, 1, true));
    const counts = new Map<THREE.Texture, number>();
    for (const batch of batches) {
      const map = batch.material.map;
      if (map) counts.set(map, (counts.get(map) ?? 0) + batch.atlasFrameAttribute.count);
    }
    for (const [map, count] of counts) this.batches.set(map, new Receiver(root, map, count));
  }

  private projectRunner(target: Receiver, p: ControllerState, light: Emitter, strength: number) {
    const scale = runnerScale(p);
    const behind = runnerSetback(p, scale);
    const sin = Math.sin(p.lookYaw);
    const cos = Math.cos(p.lookYaw);
    const x = p.position.x + sin * behind;
    const z = p.position.z + cos * behind;
    if (Math.hypot(light.x - x, light.z - z) < 0.12) return;
    const backwards = p.velocityX * sin + p.velocityZ * cos > p.speed * 0.2;
    const cycle = (p.stridePhase / (2 * Math.PI) + (backwards ? 0.5 : 0)) % 1;
    // The atlas has eight-row banks for empty, torch, level gun and lowered gun.
    let pose = 0;
    if (p.sliding) pose = 3;
    else if (!p.grounded) pose = 2;
    else if (p.slideDepth > 0.38) pose = 1;
    else if (p.moving) pose = p.sprinting ? 8 + Math.floor(cycle * 8) : 4 + Math.floor(cycle * 4);
    const bank =
      this.held === "shotgun" ? (p.lookPitch < -0.64 ? 3 : 2) : this.held === "torch" ? 1 : 0;
    const row = bank * 8 + (pose >> 1);
    const angle = p.lookYaw + Math.PI - Math.atan2(light.x - x, light.z - z);
    const col = ((Math.round((angle * 4) / Math.PI) % 8) + 8) % 8;
    // The feet sit at 91% of each square. Keep clear of the player's own tile seam.
    target.project(
      x,
      0.93 * scale + p.jumpHeight + FOOT_CLEARANCE,
      z,
      2.26 * scale,
      2.26 * scale,
      (col + (pose % 2) * 8) / 16,
      (31 - row) / 32,
      1 / 16,
      1 / 32,
      1,
      0,
      light,
      Math.min(0.8, strength * 0.99),
      this,
    );
  }

  // A projected grid corner separates two receiver faces. Duplicate the
  // edge there so no triangle spans the air across a doorway.
  readonly cuts = new Float64Array(spans + 1);
  private cutCount = 0;
  private cut(at: number) {
    const a = this.cuts;
    if (this.cutCount > spans || !(at > a[0]! && at < a[this.cutCount - 1]!)) return;
    let k = this.cutCount - 1;
    while (k && a[k - 1]! > at) k--;
    if (at - a[k - 1]! < 1e-5 || a[k]! - at < 1e-5) return;
    for (let j = this.cutCount++; j > k; j--) a[j] = a[j - 1]!;
    a[k] = at;
  }

  divide(
    x: number,
    z: number,
    dx: number,
    dz: number,
    half: number,
    depth: number,
    reach: number,
    bias: number,
  ) {
    const { width, height, grid } = this.dungeon;
    const size = this.tile;
    const end = half * (1 + reach / depth) + Math.abs(bias) * reach;
    const ex = x + dx * reach,
      ez = z + dz * reach;
    this.cuts[0] = -half;
    this.cuts[1] = half;
    this.cutCount = 2;
    for (const b of this.near) {
      const e = b.pose.elements;
      for (let k = 0; k < 4; k++) {
        const a = k & 1 ? b.half.x : -b.half.x;
        const c = k & 2 ? b.half.z : -b.half.z;
        const u = b.center.x - x + a * e[0] + c * e[8],
          v = b.center.z - z + a * e[2] + c * e[10];
        const t = u * dx + v * dz;
        if (t > 0 && t < reach) this.cut((v * dx - u * dz - t * bias) / (1 + t / depth));
      }
    }
    const left = Math.ceil((Math.min(x, ex) - Math.abs(dz) * end) / size + width / 2);
    const right = Math.floor((Math.max(x, ex) + Math.abs(dz) * end) / size + width / 2);
    const back = Math.ceil((Math.min(z, ez) - Math.abs(dx) * end) / size + height / 2);
    const front = Math.floor((Math.max(z, ez) + Math.abs(dx) * end) / size + height / 2);
    for (let i = left; i <= right; i++) {
      const u = (i - width / 2) * size - x;
      if (Math.abs(dz) > 1e-5) this.cut(-u / dz);
      for (let j = back; j <= front; j++) {
        const v = (j - height / 2) * size - z;
        const t = u * dx + v * dz;
        if (t <= 0 || t >= reach) continue;
        const a = (v * dx - u * dz - t * bias) / (1 + t / depth);
        if (Math.abs(a) >= half) continue;
        const k = j * width + i;
        if (
          grid[j]?.[i] === FLOOR &&
          grid[j]?.[i - 1] === FLOOR &&
          grid[j - 1]?.[i] === FLOOR &&
          grid[j - 1]?.[i - 1] === FLOOR &&
          !this.blockers[k] &&
          !this.blockers[k - 1] &&
          !this.blockers[k - width] &&
          !this.blockers[k - width - 1]
        )
          continue;
        this.cut(a);
      }
    }
    if (Math.abs(dx) > 1e-5)
      for (let j = back; j <= front; j++) this.cut(((j - height / 2) * size - z) / dx);
    // Distribute spare samples over long spans for grazing angles.
    while (this.cutCount <= spans) {
      let at = 0;
      for (let j = 1; j < this.cutCount - 1; j++)
        if (this.cuts[j + 1]! - this.cuts[j]! > this.cuts[at + 1]! - this.cuts[at]!) at = j;
      const before = this.cutCount;
      this.cut((this.cuts[at]! + this.cuts[at + 1]!) * 0.5);
      if (before === this.cutCount) {
        this.cuts.fill(half, before);
        break;
      }
    }
  }

  // Exact first grid boundary. Never march through a thin corner or a
  // closed door to find a brighter receiver in the room behind it.
  distance(x: number, z: number, vx: number, vz: number, limit: number, inset = 0.024) {
    let best = this.gridDistance(x, z, vx, vz, limit, inset);
    this.wallTop = Infinity;
    for (const b of this.near) {
      const e = b.inverse.elements;
      const u = x * e[0] + z * e[8] + e[12],
        v = x * e[2] + z * e[10] + e[14];
      const a = vx * e[0] + vz * e[8] || 1e-10,
        c = vx * e[2] + vz * e[10] || 1e-10;
      const dx = b.half.x * Math.sign(a),
        dz = b.half.z * Math.sign(c);
      const enter = Math.max((-dx - u) / a, (-dz - v) / c);
      if (enter >= best || enter < 0 || enter > Math.min((dx - u) / a, (dz - v) / c)) continue;
      best = Math.max(0, enter - inset);
      this.wallTop = b.center.y + b.half.y * b.pose.elements[5] - 0.025;
    }
    return best;
  }
  private gridDistance(x: number, z: number, vx: number, vz: number, limit: number, inset: number) {
    const { width, height, grid } = this.dungeon;
    const gx = x / this.tile + width * 0.5,
      gz = z / this.tile + height * 0.5;
    let a = Math.floor(gx),
      b = Math.floor(gz);
    const sx = vx < 0 ? -1 : 1,
      sz = vz < 0 ? -1 : 1;
    const dx = this.tile / Math.max(1e-7, Math.abs(vx)),
      dz = this.tile / Math.max(1e-7, Math.abs(vz));
    let tx = (vx < 0 ? gx - a : 1 + a - gx) * dx,
      tz = (vz < 0 ? gz - b : 1 + b - gz) * dz;
    let d = 0;
    while (d < limit) {
      if (grid[b]?.[a] !== FLOOR || this.blockers[b * width + a]) return Math.max(0, d - inset);
      if (tx < tz) {
        a += sx;
        d = tx;
        tx += dx;
      } else {
        b += sz;
        d = tz;
        tz += dz;
      }
    }
    return limit;
  }
  update(
    floor: ResidentFloorRuntime,
    dungeon: DungeonData,
    tile: number,
    view: THREE.Vector3Like,
    lights: readonly Emitter[],
    fine: boolean,
    gate: THREE.Vector3Like | null,
    camera?: THREE.PerspectiveCamera,
  ) {
    const runtime = floor.enemyRuntime;
    if (!runtime) return;
    this.planes = undefined;
    if (camera) {
      camera.updateWorldMatrix(true, false);
      runtime.root.updateWorldMatrix(true, false);
      this.clipMatrix
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(runtime.root.matrixWorld);
      this.planes = this.frustum.setFromProjectionMatrix(
        this.clipMatrix,
        camera.coordinateSystem,
      ).planes;
    }
    this.dungeon = dungeon;
    this.tile = tile;
    this.fine = fine;
    const cells = dungeon.width * dungeon.height;
    if (this.blockers.length !== cells) this.blockers = new Uint8Array(cells);
    else this.blockers.fill(0);
    const block = (p: THREE.Vector3Like) => {
      const x = Math.floor(p.x / tile + dungeon.width * 0.5);
      const z = Math.floor(p.z / tile + dungeon.height * 0.5);
      this.blockers[z * dungeon.width + x] = 1;
    };
    // Cull the floor inventory once, before testing individual rays.
    this.objects.length = 0;
    for (const b of supports(floor)) {
      if (!b.casts) continue;
      b.sync();
      if ((b.center.x - view.x) ** 2 + (b.center.z - view.z) ** 2 <= (27 + b.radius) ** 2)
        this.objects.push(b);
    }
    this.nearby(view.x, view.z, 8);
    if (gate) block(gate);
    for (const batch of this.batches.values()) batch.count = 0;
    const player = this.player;
    if (player && camera) {
      const target = this.batches.get(runnerMap)!;
      let a: Emitter | undefined,
        b: Emitter | undefined,
        first = 0,
        second = 0;
      for (const light of lights) {
        const dx = light.x - view.x,
          dz = light.z - view.z,
          d = Math.hypot(dx, dz);
        if (!light.cast || d < 0.12 || d > 8) continue;
        const score = light.cast / (1 + 0.07 * d * d);
        if (score <= second || this.distance(view.x, view.z, dx / d, dz / d, d) < d - 0.04)
          continue;
        if (score > first) {
          second = first;
          b = a;
          first = score;
          a = light;
        } else {
          second = score;
          b = light;
        }
      }
      if (a) this.projectRunner(target, player, a, first);
      if (b) this.projectRunner(target, player, b, second * 0.9);
    }
    for (const actor of runtime.actors) {
      const batch = runtime.animationBatches.get(actor.kind);
      const receiver = batch?.material.map && this.batches.get(batch.material.map);
      if (!batch || !receiver || (actor.defeated && response(actor).event !== "blast")) continue;
      const p = actor.position;
      const visible =
        actor.visibilityAttribute.getX(actor.instanceIndex) *
        (1 - THREE.MathUtils.smoothstep(Math.hypot(view.x - p.x, view.z - p.z), 10, 15));
      if (visible < 0.01) continue;
      this.nearby(p.x, p.z, 10);
      let best = 0;
      let source: Emitter | undefined;
      const lx = actor.castLightX ?? Infinity,
        lz = actor.castLightZ ?? Infinity;
      for (const light of lights) {
        if (!light.cast) continue;
        const dx = light.x - p.x,
          dz = light.z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.0144 || d2 >= 100) continue;
        // A small dead band keeps two flickering flames from swapping directions every frame.
        const stable = (lx - light.x) ** 2 + (lz - light.z) ** 2 < 0.12;
        const score = ((stable ? 1.15 : 1) * Math.min(1, light.cast)) / (1 + 0.095 * d2);
        if (score <= best) continue;
        const d = Math.sqrt(d2);
        if (this.distance(p.x, p.z, dx / d, dz / d, d - 0.13) < d - 0.14) continue;
        best = score;
        source = light;
      }
      if (!source) continue;
      actor.castLightX = source.x;
      actor.castLightZ = source.z;
      const dist = Math.hypot(source.x - p.x, source.z - p.z);
      const alpha =
        visible *
        Math.min(0.86, 0.31 + 0.73 * source.cast) *
        (1 - THREE.MathUtils.smoothstep(dist, 4, 10));
      receiver.draw(actor, batch, source, alpha, this);
    }
    for (const batch of this.batches.values()) batch.finish();
  }
}
