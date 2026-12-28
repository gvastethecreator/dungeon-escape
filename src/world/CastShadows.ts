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
    // Reserve two lights with two penumbra samples per actor. All seats
    // sharing this atlas fit, including reinforcements spawned mid-fight.
    const maxSheets = capacity * (soft ? 2 : 4);
    // Position, UV and opacity always move together. Keep black RGB at
    // zero and upload only the used prefix in one contiguous write.
    this.data = new Float32Array(stride * maxSheets * floatsPerVertex);
    this.buffer = new THREE.InterleavedBuffer(this.data, floatsPerVertex);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const index = new Uint16Array(maxSheets * columns * rows * 6);
    let head = 0;
    for (let i = 0; i < maxSheets; i++)
      for (let x = 0; x < columns; x++)
        for (let y = 0; y < rows; y++) {
          const a = i * stride + x * (rows + 1) + y,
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
    this.geometry.setDrawRange(0, this.count * columns * rows * 6);
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * stride * floatsPerVertex);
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
    const angle = actor.roll + fx.roll;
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
    const top = y + height * 0.5,
      extent = Math.min(6, Math.max(0, top) * slope);
    // The runner atlas already includes a soft penumbra.
    const sheets = !this.soft && clip.fine && alpha > 0.12 ? 2 : 1;
    // The two outer rays bound every column. Only skip a whole projection
    // when both ends of that expanding strip, including its maximum wall
    // height, lie outside the same plane. An offscreen caster can still
    // project into the view.
    if (clip.planes) {
      const half = width * 0.5;
      const far = half + extent * ((half * 0.8) / Math.max(1, d) + (sheets === 1 ? 0 : 0.0225));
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
    const weight = 1 - Math.pow(1 - Math.min(0.94, alpha), 1 / sheets);
    // All unobstructed rays have the same depths and fade for this light.
    // Compute them once across the columns and both penumbra samples.
    const maxGround = (top * d) / Math.max(0.01, light.y - top);
    const sourceY = Math.max(0.18, light.y);
    const data = this.data;
    let openReady = false;
    for (let layer = 0; layer < sheets; layer++) {
      let offset = this.count++ * stride * floatsPerVertex;
      for (let col = 0; col <= columns; col++) {
        const f = col / columns;
        const across = (f - 0.5) * width;
        const sx = x - dz * across,
          sz = z + dx * across;
        const spread = (across * 0.8) / Math.max(1, d) + (sheets === 1 ? 0 : (layer - 0.5) * 0.045);
        const vx = dx - dz * spread,
          vz = dz + dx * spread;
        const hit = clip.distance(sx, sz, vx, vz, extent);
        // At distance t behind the feet, the ray reaching the ground
        // crossed the billboard at light.y * t / (d+t). Above that cut
        // the receiver is vertical and magnifies by (d+t)/d.
        const wall = hit < extent;
        const magnification = 1 + hit / Math.max(d, 0.6);
        const bend = THREE.MathUtils.smoothstep(extent - hit, 0, 0.86);
        const cut = THREE.MathUtils.lerp(
          extent / slope,
          Math.min(top, (Math.max(0.18, light.y) * hit) / (d + hit)),
          bend,
        );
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
            ground = end * Math.min(1, row / 5);
            altitude =
              row <= 5
                ? THREE.MathUtils.lerp(ground / slope, (sourceY * ground) / (d + ground), bend)
                : cut + ((top - cut) * (row - 5)) / 3;
            if (wall) rise = Math.max(0, altitude - cut) * magnification * bend;
            const fade =
              (1 - 0.58 * THREE.MathUtils.smoothstep(ground + rise * 0.32, 1.2, 5.8)) *
              (1 - THREE.MathUtils.smoothstep(rise, 3.7, 4.18));
            // Looking down exposes the near edge of the runner's shadow between the boots.
            opacity = this.soft && row === 0 ? 0 : weight * fade;
            if (!wall) {
              this.openGround[row] = ground;
              this.openAltitude[row] = altitude;
              this.openAlpha[row] = opacity;
            }
          }
          const h = 0.5 + ((altitude - y) * cos - across * sin) / atlasHeight;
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

  // A lethal hit can arrive after projection but before this frame is drawn.
  hidePlayer() {
    this.player = undefined;
    const receiver = this.batches.get(runnerMap);
    if (receiver) {
      receiver.count = 0;
      receiver.finish();
    }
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

  // Exact first grid boundary. Never march through a thin corner or a
  // closed door to find a brighter receiver in the room behind it.
  distance(x: number, z: number, vx: number, vz: number, limit: number) {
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
      if (grid[b]?.[a] !== FLOOR || this.blockers[b * width + a]) return Math.max(0, d - 0.024);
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
    for (const door of floor.doors) if (door.openness < 0.75) block(door.root.position);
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
      let first = 0,
        second = 0,
        third = 0,
        a: Emitter | undefined,
        b: Emitter | undefined;
      for (const light of lights) {
        if (!light.cast) continue;
        const dx = light.x - p.x,
          dz = light.z - p.z,
          d = Math.hypot(dx, dz);
        if (d < 0.12 || d > 10) continue;
        const score =
          (light.cast * (1 - THREE.MathUtils.smoothstep(d, 3, 10))) / (1 + 0.022 * d * d);
        if (score <= third || this.distance(p.x, p.z, dx / d, dz / d, d - 0.13) < d - 0.14)
          continue;
        if (score > first) {
          third = second;
          second = first;
          b = a;
          first = score;
          a = light;
        } else if (score > second) {
          third = second;
          second = score;
          b = light;
        } else third = score;
      }
      const scale = (visible * 0.91) / Math.max(1, first + second * 0.45);
      if (a)
        receiver.draw(
          actor,
          batch,
          a,
          scale * first * THREE.MathUtils.smoothstep(first - third, 0, 0.15),
          this,
        );
      if (b)
        receiver.draw(
          actor,
          batch,
          b,
          scale * second * THREE.MathUtils.smoothstep(second - third, 0, 0.15),
          this,
        );
    }
    for (const batch of this.batches.values()) batch.finish();
  }
}
