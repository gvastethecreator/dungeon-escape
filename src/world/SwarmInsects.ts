import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { WorldPoint } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { DungeonWorld } from "./DungeonWorld";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import { clearFloorPath, hasGridLineOfSight } from "./LightOcclusion";
import { shotSurface, type ShotgunRoom } from "./ShotgunSurface";
import { WORLD_TILE_SIZE } from "./WorldMetrics";

const MAX_INSECTS = 440;
const MAX_VEIL = 48;
const MAX_TARGETS = 24;
const TARGET_RANGE = 16.5;
const TARGET_RANGE_SQ = TARGET_RANGE * TARGET_RANGE;
const INSECT_WALL_MARGIN = 0.16;
const TAU = Math.PI * 2;

const smoothstep = (start: number, end: number, t: number) =>
  THREE.MathUtils.smoothstep(t, start, end);
const clamp = THREE.MathUtils.clamp;
const hash = (i: number) => 0.5 + 0.5 * Math.sin(17.81 * i + 3.7 * Math.cos(5.41 * i));

// Compact sculpted near-black insect silhouette (~24 triangles): domed split
// carapace, distinct thorax/head, and flared dark leg spurs so every individual
// insect reads crisply at tiny scale (~6.6–10.6 cm) without bright or colorful paint.
function createInsectBodyGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const pushTri = (
    a: readonly [number, number, number],
    ca: readonly [number, number, number],
    b: readonly [number, number, number],
    cb: readonly [number, number, number],
    c: readonly [number, number, number],
    cc: readonly [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c);
    colors.push(...ca, ...cb, ...cc);
  };

  // Pure neutral charcoal-obsidian near-black (zero blue/teal/gold color cast).
  const black: [number, number, number] = [0.012, 0.011, 0.011];
  const dark: [number, number, number] = [0.026, 0.024, 0.023];
  const ridge: [number, number, number] = [0.29, 0.27, 0.25];
  const sheen: [number, number, number] = [0.16, 0.15, 0.14];

  const tail: [number, number, number] = [0, 0.03, -0.62];
  const rearL: [number, number, number] = [-0.28, 0.05, -0.28];
  const rearR: [number, number, number] = [0.28, 0.05, -0.28];
  const midL: [number, number, number] = [-0.34, 0.08, 0.06];
  const midR: [number, number, number] = [0.34, 0.08, 0.06];
  const crestRear: [number, number, number] = [0, 0.28, -0.24];
  const crestMid: [number, number, number] = [0, 0.34, 0.08];
  const neckL: [number, number, number] = [-0.19, 0.06, 0.36];
  const neckR: [number, number, number] = [0.19, 0.06, 0.36];
  const crestHead: [number, number, number] = [0, 0.22, 0.38];
  const nose: [number, number, number] = [0, 0.05, 0.68];
  const belly: [number, number, number] = [0, -0.07, 0.0];

  // Domed carapace
  pushTri(tail, black, rearL, dark, crestRear, sheen);
  pushTri(tail, black, crestRear, sheen, rearR, dark);
  pushTri(rearL, dark, midL, dark, crestMid, ridge);
  pushTri(rearL, dark, crestMid, ridge, crestRear, sheen);
  pushTri(rearR, dark, crestRear, sheen, crestMid, ridge);
  pushTri(rearR, dark, crestMid, ridge, midR, dark);
  pushTri(midL, dark, neckL, black, crestHead, sheen);
  pushTri(midL, dark, crestHead, sheen, crestMid, ridge);
  pushTri(midR, dark, crestMid, ridge, crestHead, sheen);
  pushTri(midR, dark, crestHead, sheen, neckR, black);
  // Head
  pushTri(neckL, black, nose, black, crestHead, sheen);
  pushTri(neckR, black, crestHead, sheen, nose, black);
  // Underbelly closure so airborne silhouettes stay solid dark from below
  pushTri(tail, black, belly, black, rearL, black);
  pushTri(tail, black, rearR, black, belly, black);
  pushTri(rearL, black, belly, black, midL, black);
  pushTri(rearR, black, midR, black, belly, black);
  pushTri(midL, black, belly, black, nose, black);
  pushTri(midR, black, nose, black, belly, black);
  // Three pairs of dark splayed insect leg/feeler spurs
  const foreL: [number, number, number] = [-0.46, -0.03, 0.32];
  const foreR: [number, number, number] = [0.46, -0.03, 0.32];
  const sideL: [number, number, number] = [-0.58, -0.04, 0.02];
  const sideR: [number, number, number] = [0.58, -0.04, 0.02];
  const hindL: [number, number, number] = [-0.52, -0.04, -0.34];
  const hindR: [number, number, number] = [0.52, -0.04, -0.34];
  pushTri(midL, black, foreL, black, neckL, black);
  pushTri(neckR, black, foreR, black, midR, black);
  pushTri(rearL, black, sideL, black, midL, black);
  pushTri(midR, black, sideR, black, rearR, black);
  pushTri(tail, black, hindL, black, rearL, black);
  pushTri(rearR, black, hindR, black, tail, black);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

// Neutral smoky-charcoal fluttering wing pair for airborne swarming insects.
function createInsectWingGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Left wing
    -0.06, 0.18, 0.16, -0.92, 0.42, -0.22, -0.26, 0.22, -0.5,
    // Right wing
    0.06, 0.18, 0.16, 0.26, 0.22, -0.5, 0.92, 0.42, -0.22,
  ]);
  const root: [number, number, number] = [0.05, 0.048, 0.046];
  const tip: [number, number, number] = [0.28, 0.265, 0.245];
  const colors = new Float32Array([...root, ...tip, ...tip, ...root, ...tip, ...tip]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

// Soft organic stirred-dust texture for subtle silhouette separation strictly
// behind pouring insect streams in dim doorway voids. Zero hard edges or glow.
function createDustVeilTexture(): THREE.DataTexture {
  const n = 64;
  const cells = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const ny = (y / (n - 1)) * 2 - 1;
    for (let x = 0; x < n; x++) {
      const nx = (x / (n - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny * 1.08);
      const radial = 1 - smoothstep(0.16, 0.94, r);
      const a = Math.atan2(ny, nx);
      const wisp =
        0.68 +
        0.2 * Math.sin(nx * 4.6 + ny * 2.9 + 0.85 * Math.cos(a * 3)) +
        0.14 * Math.cos(nx * 7.8 - ny * 5.7 + 1.2 * Math.sin(r * 6));
      const alpha = clamp(Math.pow(radial, 1.55) * clamp(wisp, 0.25, 1), 0, 1);
      const i = (y * n + x) * 4;
      cells[i] = 255;
      cells[i + 1] = 250;
      cells[i + 2] = 244;
      cells[i + 3] = Math.round(alpha * 255);
    }
  }
  const map = new THREE.DataTexture(cells, n, n);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

function isWalkable(dungeon: DungeonData | undefined, tile: number, x: number, z: number): boolean {
  if (!dungeon || tile <= 0) return true;
  const gx = Math.floor(x / tile + dungeon.width * 0.5);
  const gz = Math.floor(z / tile + dungeon.height * 0.5);
  return isFloorCell(dungeon, gx, gz);
}

function isFloorSafe(
  dungeon: DungeonData | undefined,
  tile: number,
  x: number,
  z: number,
  margin: number,
): boolean {
  if (!dungeon || tile <= 0) return true;
  return (
    isWalkable(dungeon, tile, x, z) &&
    isWalkable(dungeon, tile, x - margin, z - margin) &&
    isWalkable(dungeon, tile, x + margin, z - margin) &&
    isWalkable(dungeon, tile, x - margin, z + margin) &&
    isWalkable(dungeon, tile, x + margin, z + margin)
  );
}

interface ActorTrack {
  joinedAt: number;
  seenAt: number;
  reinforcement: boolean;
  lastX: number;
  lastZ: number;
  vx: number;
  vz: number;
}

interface CandidateTarget {
  actor: Actor;
  distSq: number;
  dist: number;
  los: boolean;
  reinforcement: boolean;
  surge: number;
  arrivalClock: number;
  advancing: number;
  w: number;
  h: number;
  footY: number;
}

export class SwarmInsects {
  readonly root = new THREE.Group();
  readonly body: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly wings: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly veil: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  private readonly mat = new THREE.Matrix4();
  private readonly tone = new THREE.Color();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly rayNormal = new THREE.Vector3();
  private readonly hostPt = { x: 0, z: 0 };
  private readonly candPt = { x: 0, z: 0 };
  private readonly candidates: CandidateTarget[] = [];
  private tracks = new WeakMap<Actor, ActorTrack>();

  private bodyCount = 0;
  private wingCount = 0;
  private veilCount = 0;
  private elapsed = 0;
  private initialized = false;
  private warming = false;

  constructor() {
    this.root.name = "Swarm curse insects";
    this.body = new THREE.InstancedMesh(
      createInsectBodyGeometry(),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        toneMapped: false,
        depthTest: true,
        depthWrite: true,
      }),
      MAX_INSECTS,
    );
    this.body.name = "Swarm insect bodies";
    this.body.frustumCulled = false;
    this.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.body.setColorAt(0, this.tone);
    this.body.count = 0;
    this.body.visible = false;

    this.wings = new THREE.InstancedMesh(
      createInsectWingGeometry(),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.5,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      MAX_INSECTS,
    );
    this.wings.name = "Swarm insect wings";
    this.wings.material.forceSinglePass = true;
    this.wings.frustumCulled = false;
    this.wings.renderOrder = 2;
    this.wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wings.setColorAt(0, this.tone);
    this.wings.count = 0;
    this.wings.visible = false;

    // Subtle neutral stirred-dust backdrop rendered in transparent order 1:
    // depth-rejected behind walls and opaque black insect bodies, and cleanly
    // overwritten by renderOrder 2 enemy billboards so enemy eyes/hands/weapons
    // stay 100% unobstructed while dark doorways behind pouring streams lift
    // slightly out of pure black for crisp dark-insect silhouette contrast.
    this.veil = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: createDustVeilTexture(),
        transparent: true,
        opacity: 0.36,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        blending: THREE.NormalBlending,
      }),
      MAX_VEIL,
    );
    this.veil.name = "Swarm corridor dust";
    this.veil.material.forceSinglePass = true;
    this.veil.frustumCulled = false;
    this.veil.renderOrder = 1;
    this.veil.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.veil.setColorAt(0, this.tone);
    this.veil.count = 0;
    this.veil.visible = false;

    this.root.add(this.body, this.wings, this.veil);
  }

  get activeCount(): number {
    return this.bodyCount;
  }

  warmup(visible: boolean) {
    this.warming = visible;
    this.root.visible = visible;
    this.body.visible = visible;
    this.wings.visible = visible;
    this.veil.visible = visible;
    if (visible) {
      this.body.count = 1;
      this.wings.count = 1;
      this.veil.count = 1;
      this.body.setMatrixAt(0, this.mat.identity());
      this.body.setColorAt(0, this.tone.setRGB(1, 1, 1));
      this.wings.setMatrixAt(0, this.mat.identity());
      this.wings.setColorAt(0, this.tone.setRGB(1, 1, 1));
      this.veil.setMatrixAt(0, this.mat.identity());
      this.veil.setColorAt(0, this.tone.setRGB(0.28, 0.26, 0.24));
      this.body.instanceMatrix.needsUpdate = true;
      this.body.instanceColor!.needsUpdate = true;
      this.wings.instanceMatrix.needsUpdate = true;
      this.wings.instanceColor!.needsUpdate = true;
      this.veil.instanceMatrix.needsUpdate = true;
      this.veil.instanceColor!.needsUpdate = true;
    } else {
      this.body.count = 0;
      this.wings.count = 0;
      this.veil.count = 0;
    }
  }

  reset() {
    this.elapsed = 0;
    this.initialized = false;
    this.tracks = new WeakMap<Actor, ActorTrack>();
    this.bodyCount = 0;
    this.wingCount = 0;
    this.veilCount = 0;
    this.body.count = 0;
    this.wings.count = 0;
    this.veil.count = 0;
    this.body.visible = false;
    this.wings.visible = false;
    this.veil.visible = false;
    this.root.visible = false;
  }

  private setPose(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    pitch: number,
    roll: number,
  ) {
    const cy = Math.cos(yaw),
      syaw = Math.sin(yaw);
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const cr = Math.cos(roll),
      sr = Math.sin(roll);
    const m00 = (cy * cr + syaw * sp * sr) * sx;
    const m01 = (-cy * sr + syaw * sp * cr) * sy;
    const m02 = syaw * cp * sz;
    const m10 = cp * sr * sx;
    const m11 = cp * cr * sy;
    const m12 = -sp * sz;
    const m20 = (-syaw * cr + cy * sp * sr) * sx;
    const m21 = (syaw * sr + cy * sp * cr) * sy;
    const m22 = cy * cp * sz;
    return this.mat.set(m00, m01, m02, x, m10, m11, m12, y, m20, m21, m22, z, 0, 0, 0, 1);
  }

  // Keep airborne insects off every foreground enemy's eyes/mouth/weapon silhouette
  // box (even when enemies pack closely side-by-side) by dipping conflicting
  // insects cleanly below knee height.
  private clearActorFaces(
    x: number,
    y: number,
    z: number,
    viewer: WorldPoint,
    checkCount: number,
  ): number {
    const vdx = x - viewer.x;
    const vdz = z - viewer.z;
    const vDist = Math.hypot(vdx, vdz);
    if (vDist < 0.05) return y;
    const ux = vdx / vDist;
    const uz = vdz / vDist;
    let outY = y;
    for (let i = 0; i < checkCount; i++) {
      const c = this.candidates[i]!;
      if (!c.los) break;
      const ex = c.actor.position.x - viewer.x;
      const ez = c.actor.position.z - viewer.z;
      const along = ex * ux + ez * uz;
      // Only guard when the insect is in front of or right on the enemy plane
      if (along < 0.4 || vDist > along + 0.22) continue;
      const perp = Math.abs(ex * uz - ez * ux);
      const faceHalfW = c.w * 0.42 * (vDist / Math.max(0.5, along));
      if (perp > faceHalfW) continue;
      const faceLow = c.footY + c.h * 0.34;
      const faceHigh = c.footY + c.h * 0.94;
      if (outY > faceLow && outY < faceHigh) {
        outY = Math.max(0.05, c.footY + c.h * 0.2);
      }
    }
    return outY;
  }

  private emitInsect(
    x: number,
    y: number,
    z: number,
    size: number,
    yaw: number,
    pitch: number,
    roll: number,
    airborne: boolean,
    flap: number,
    bodyShadeR: number,
    bodyShadeG: number,
    bodyShadeB: number,
    wingShadeR: number,
    wingShadeG: number,
    wingShadeB: number,
    viewer: WorldPoint,
    faceGuardCount: number,
  ) {
    if (this.bodyCount >= MAX_INSECTS) return;
    // Keep insects off the camera lens (0.44–0.82m) while keeping close-range melee
    // enemies at 1.0–2.5m fully swarmed and readable.
    const cd = Math.hypot(x - viewer.x, z - viewer.z);
    const camSafe = smoothstep(0.44, 0.82, cd);
    const s = Math.min(0.106, size) * camSafe;
    if (s <= 0.005) return;

    const safeY =
      airborne && faceGuardCount > 0 ? this.clearActorFaces(x, y, z, viewer, faceGuardCount) : y;

    const bi = this.bodyCount++;
    this.body.setMatrixAt(bi, this.setPose(x, safeY, z, s, s, s * 1.12, yaw, pitch, roll));
    this.body.setColorAt(bi, this.tone.setRGB(bodyShadeR, bodyShadeG, bodyShadeB));

    if (airborne && this.wingCount < MAX_INSECTS) {
      const wi = this.wingCount++;
      const spread = 0.88 + 0.36 * Math.abs(flap);
      const wingPitch = pitch + flap * 0.48;
      this.wings.setMatrixAt(
        wi,
        this.setPose(
          x,
          safeY,
          z,
          s * spread,
          s * (0.55 + 0.65 * Math.abs(flap)),
          s,
          yaw,
          wingPitch,
          roll,
        ),
      );
      this.wings.setColorAt(wi, this.tone.setRGB(wingShadeR, wingShadeG, wingShadeB));
    }
  }

  private emitVeil(
    hostX: number,
    hostZ: number,
    targetX: number,
    y: number,
    targetZ: number,
    desiredRadiusX: number,
    desiredRadiusY: number,
    shadeR: number,
    shadeG: number,
    shadeB: number,
    viewer: WorldPoint,
    room: ShotgunRoom | undefined,
    dungeon: DungeonData | undefined,
    tile: number,
  ) {
    if (this.veilCount >= MAX_VEIL) return;
    // Dynamically shrink to fit doorway width so every vertex stays strictly on floor cells.
    let fitX = 0;
    let safe: [number, number] | null = null;
    for (const frac of [1, 0.78, 0.58]) {
      const rxTry = desiredRadiusX * frac;
      const hit = this.clampToRoom(
        hostX,
        hostZ,
        targetX,
        targetZ,
        rxTry + 0.14,
        room,
        dungeon,
        tile,
      );
      if (hit) {
        fitX = rxTry;
        safe = hit;
        break;
      }
    }
    if (!safe || fitX < 0.22) return;
    const cd = Math.hypot(safe[0] - viewer.x, safe[1] - viewer.z);
    const camSafe = smoothstep(1.5, 2.5, cd) * (1 - smoothstep(13.0, 16.8, cd));
    if (camSafe <= 0.04) return;
    const rx = fitX * camSafe;
    const ry = desiredRadiusY * (fitX / desiredRadiusX) * camSafe;
    const yaw = Math.atan2(viewer.x - safe[0], viewer.z - safe[1]);
    const vi = this.veilCount++;
    this.veil.setMatrixAt(vi, this.setPose(safe[0], y, safe[1], rx, ry, 1, yaw, 0, 0));
    this.veil.setColorAt(vi, this.tone.setRGB(shadeR, shadeG, shadeB));
  }

  private clampToRoom(
    hostX: number,
    hostZ: number,
    targetX: number,
    targetZ: number,
    margin: number,
    room: ShotgunRoom | undefined,
    dungeon: DungeonData | undefined,
    tile: number,
  ): [number, number] | null {
    if (!isWalkable(dungeon, tile, hostX, hostZ)) return null;
    const dx = targetX - hostX;
    const dz = targetZ - hostZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) {
      return isFloorSafe(dungeon, tile, hostX, hostZ, margin) ? [hostX, hostZ] : null;
    }

    let cx = targetX;
    let cz = targetZ;

    if (room && dist > 0.12) {
      this.rayOrigin.set(hostX, (room.floor ?? 0) + 0.24, hostZ);
      this.rayDir.set(dx / dist, 0, dz / dist);
      const limit = dist + margin + 0.06;
      const hit = shotSurface(room, this.rayOrigin, this.rayDir, limit, this.rayNormal);
      if (hit < limit) {
        const clamped = Math.max(0, hit - margin - 0.08);
        cx = hostX + (dx / dist) * clamped;
        cz = hostZ + (dz / dist) * clamped;
      }
    }

    if (dungeon && tile > 0) {
      this.hostPt.x = hostX;
      this.hostPt.z = hostZ;
      this.candPt.x = cx;
      this.candPt.z = cz;
      if (!clearFloorPath(dungeon, this.hostPt, this.candPt, tile)) {
        let pulled = false;
        for (const frac of [0.68, 0.42, 0.2]) {
          this.candPt.x = hostX + (cx - hostX) * frac;
          this.candPt.z = hostZ + (cz - hostZ) * frac;
          if (clearFloorPath(dungeon, this.hostPt, this.candPt, tile)) {
            cx = this.candPt.x;
            cz = this.candPt.z;
            pulled = true;
            break;
          }
        }
        if (!pulled) return null;
      }
    }

    if (isFloorSafe(dungeon, tile, cx, cz, margin)) return [cx, cz];
    const mx = hostX + (cx - hostX) * 0.48;
    const mz = hostZ + (cz - hostZ) * 0.48;
    if (isFloorSafe(dungeon, tile, mx, mz, margin)) return [mx, mz];
    return null;
  }

  private measureReach(
    hostX: number,
    hostZ: number,
    dirX: number,
    dirZ: number,
    desired: number,
    room: ShotgunRoom | undefined,
    dungeon: DungeonData | undefined,
    tile: number,
  ): number {
    let maxDist = desired;
    if (room) {
      this.rayOrigin.set(hostX, (room.floor ?? 0) + 0.24, hostZ);
      this.rayDir.set(dirX, 0, dirZ);
      const hit = shotSurface(
        room,
        this.rayOrigin,
        this.rayDir,
        desired + INSECT_WALL_MARGIN + 0.1,
        this.rayNormal,
      );
      maxDist = Math.min(maxDist, Math.max(0.18, hit - INSECT_WALL_MARGIN - 0.12));
    }
    if (dungeon && tile > 0) {
      const steps = Math.max(2, Math.ceil(maxDist / 0.45));
      let safeDist = 0;
      for (let i = 1; i <= steps; i++) {
        const d = (maxDist * i) / steps;
        if (!isFloorSafe(dungeon, tile, hostX + dirX * d, hostZ + dirZ * d, INSECT_WALL_MARGIN)) {
          break;
        }
        safeDist = d;
      }
      maxDist = Math.min(maxDist, safeDist);
    }
    return maxDist;
  }

  update(
    dt: number,
    active: boolean,
    viewer: WorldPoint,
    actors: readonly Actor[],
    world: DungeonWorld,
    reduced: boolean,
    room?: ShotgunRoom,
  ) {
    if (this.warming) return;
    if (!active) {
      if (this.elapsed > 0 || this.body.visible || this.wings.visible || this.veil.visible) {
        this.reset();
      }
      return;
    }

    const safeDt = Math.max(0, Math.min(dt, 0.12));
    this.elapsed += safeDt;
    this.bodyCount = 0;
    this.wingCount = 0;
    this.veilCount = 0;

    const emerge = smoothstep(0, 0.36, this.elapsed);
    const t = this.elapsed * (reduced ? 0.14 : 1);
    const dungeon = room?.dungeon ?? world?.getActiveEnemyRuntime?.()?.dungeon;
    const tile = room?.tile ?? WORLD_TILE_SIZE;

    // Keep approved near-black charcoal-obsidian body & wing tones unchanged
    // (no bug brightening). Contrast in dim areas comes from coordinated doorway
    // emergence, synchronized arched pouring ribbons, outer-flank clusters, and
    // a moody stirred-dust backdrop placed strictly behind pouring dark streams.
    const mood = room?.mood;
    const handTorch = world?.handTorchBurn ?? 0;
    const gloom = (world?.gloomCurseRemaining ?? 0) > 0;
    const brightBiome = mood === "inferno" || mood === "molten" || handTorch > 0.35;
    const coolBiome =
      !!room?.metal || mood === "frost" || mood === "sunken" || mood === "backrooms";
    const bodyR = brightBiome ? 0.72 : coolBiome ? 0.96 : 1.55;
    const bodyG = brightBiome ? 0.7 : coolBiome ? 0.94 : 1.48;
    const bodyB = brightBiome ? 0.68 : coolBiome ? 0.92 : 1.4;
    const wingR = brightBiome ? 0.42 : coolBiome ? 0.78 : 1.32;
    const wingG = brightBiome ? 0.4 : coolBiome ? 0.76 : 1.26;
    const wingB = brightBiome ? 0.39 : coolBiome ? 0.74 : 1.2;

    // Subtle stirred corridor dust backdrop strictly behind pouring dark streams:
    // nearly off under torchlight, moody neutral dust-ash in dark doorway voids
    // and Gloom so pitch-black insects read crisply in silhouette without glow.
    const torchDamp = 1 - 0.76 * smoothstep(0.12, 0.72, handTorch);
    const dimMode = gloom || (!brightBiome && !coolBiome);
    this.veil.material.opacity = (dimMode ? 0.44 : 0.36) * torchDamp * emerge;
    const veilTone = dimMode ? 0.38 : coolBiome ? 0.3 : 0.34;
    const veilR = coolBiome ? veilTone * 0.9 : veilTone;
    const veilG = coolBiome ? veilTone * 0.93 : veilTone * 0.93;
    const veilB = coolBiome ? veilTone * 0.97 : veilTone * 0.87;

    const onsetSurge = 1 - smoothstep(1.3, 2.9, this.elapsed);
    const firstFrame = !this.initialized;
    this.initialized = true;

    // Track living threats, newly spawned reinforcements, LOS entries, and velocity.
    this.candidates.length = 0;
    let nearestAny: Actor | null = null;
    let nearestAnySq = Infinity;
    const velBlend = safeDt > 0.0005 ? Math.min(1, safeDt * 8) : 0;

    for (const a of actors) {
      if (a.defeated || a.scaleX <= 0.001 || a.scaleY <= 0.001 || a.phaseVisibility < 0.25) {
        continue;
      }
      const dx = a.position.x - viewer.x;
      const dz = a.position.z - viewer.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < nearestAnySq) {
        nearestAnySq = d2;
        nearestAny = a;
      }

      let track = this.tracks.get(a);
      const isNewSpawn = !firstFrame || a.spawnReveal < 0.985;
      if (!track) {
        track = {
          joinedAt: firstFrame ? 0 : this.elapsed,
          seenAt: -1,
          reinforcement: isNewSpawn,
          lastX: a.position.x,
          lastZ: a.position.z,
          vx: 0,
          vz: 0,
        };
        this.tracks.set(a, track);
      } else {
        if (a.spawnReveal < 0.985) track.reinforcement = true;
        if (velBlend > 0) {
          const ivx = (a.position.x - track.lastX) / safeDt;
          const ivz = (a.position.z - track.lastZ) / safeDt;
          track.vx += (ivx - track.vx) * velBlend;
          track.vz += (ivz - track.vz) * velBlend;
        }
        track.lastX = a.position.x;
        track.lastZ = a.position.z;
      }

      if (d2 > TARGET_RANGE_SQ) continue;
      const los = dungeon ? hasGridLineOfSight(dungeon, viewer, a.position, tile) : true;
      if (los && track.seenAt < 0) {
        track.seenAt = this.elapsed;
      }

      const dist = Math.max(0.01, Math.sqrt(d2));
      const toPx = (viewer.x - a.position.x) / dist;
      const toPz = (viewer.z - a.position.z) / dist;
      const closing = clamp((track.vx * toPx + track.vz * toPz) * 0.45, 0, 1);
      const spawnSurge = track.reinforcement
        ? 1 - smoothstep(1.4, 4.4, this.elapsed - track.joinedAt)
        : 0;
      const entrySurge =
        track.reinforcement && track.seenAt >= 0
          ? 1 - smoothstep(0.9, 3.6, this.elapsed - track.seenAt)
          : 0;
      const surge = clamp(Math.max(onsetSurge, spawnSurge, entrySurge, closing * 0.55), 0, 1);
      const arrivalClock = track.reinforcement
        ? track.seenAt >= 0
          ? Math.min(this.elapsed - track.joinedAt, this.elapsed - track.seenAt)
          : this.elapsed - track.joinedAt
        : this.elapsed;

      const w = clamp(a.baseScale.x, 0.72, 1.55);
      const h = clamp(a.baseScale.y, 0.68, 2.2);
      const footY = Math.max(0.018, a.position.y - h * 0.45);

      this.candidates.push({
        actor: a,
        distSq: d2,
        dist,
        los,
        reinforcement: track.reinforcement,
        surge,
        arrivalClock: Math.max(0, arrivalClock),
        advancing: closing,
        w,
        h,
        footY,
      });
    }

    // Prioritize visible foreground threats and incoming reinforcements so the
    // insect budget concentrates where the player actually reads incoming pressure.
    this.candidates.sort((a, b) => {
      if (a.los !== b.los) return a.los ? -1 : 1;
      const aHot = a.reinforcement && a.surge > 0.25;
      const bHot = b.reinforcement && b.surge > 0.25;
      if (aHot !== bHot) return aHot ? -1 : 1;
      return a.distSq - b.distSq;
    });

    let visibleCount = 0;
    for (let i = 0; i < this.candidates.length; i++) {
      if (this.candidates[i]!.los) visibleCount++;
    }
    const faceGuardCount = Math.min(visibleCount, 10);

    const targetCount = Math.min(this.candidates.length, MAX_TARGETS);
    const maxCeil = Math.max(0.45, (room?.height ?? 3.6) - 0.16);

    for (let ti = 0; ti < targetCount && this.bodyCount < MAX_INSECTS; ti++) {
      const cand = this.candidates[ti]!;
      const {
        actor: a,
        dist,
        los,
        reinforcement,
        surge,
        arrivalClock,
        advancing,
        w,
        h,
        footY,
      } = cand;

      // Scale budget smoothly from 1 to 60 foes while keeping visible foreground
      // threats richly swarmed in cohesive ribbons + flank knots.
      let perTarget: number;
      if (los) {
        perTarget =
          visibleCount <= 2
            ? 38
            : visibleCount <= 5
              ? 32
              : visibleCount <= 10
                ? 24
                : ti < 12
                  ? 15
                  : 9;
        if (reinforcement && surge > 0.2) perTarget = Math.min(44, perTarget + 8);
        if (dist > 11) perTarget = Math.max(10, Math.floor(perTarget * 0.72));
      } else {
        perTarget = dist < 8.5 ? (reinforcement ? 12 : 8) : 6;
      }

      const ex = a.position.x;
      const ez = a.position.z;
      const flying = footY > 0.32;

      // Unit direction from enemy TOWARD the player: ribbons cascade from the
      // incoming corridor mouth behind the enemy, around its flanks, and forward
      // across the lit floor (never radiating out from the player).
      const toPx = (viewer.x - ex) / dist;
      const toPz = (viewer.z - ez) / dist;
      const rightX = -toPz;
      const rightZ = toPx;

      const seedBase = Math.floor(a.phase * 113) + a.instanceIndex * 37;
      const revealWhorl = a.spawnReveal < 0.985 ? 1 - a.spawnReveal : 0;
      const pourFront = smoothstep(0, reduced ? 0.55 : 1.15, arrivalClock);

      const desiredLead = clamp(
        (1.4 + 0.75 * surge + 0.35 * advancing) * (0.72 + 0.28 * pourFront),
        0.55,
        Math.min(2.35, Math.max(0.55, dist - 0.9)),
      );
      const maxLead = this.measureReach(ex, ez, toPx, toPz, desiredLead, room, dungeon, tile);
      const backRoom = this.measureReach(ex, ez, -toPx, -toPz, 0.95, room, dungeon, tile);

      // Emit subtle stirred corridor-dust plumes strictly BEHIND the incoming threat
      // and its upper emergence arch (never on the foreground floor) so pitch-black
      // ribbons pouring out of black doorways keep razor-sharp silhouette contrast.
      if (los && ti < 10 && this.veilCount < MAX_VEIL && torchDamp > 0.22) {
        const veilScale = (0.9 + 0.26 * surge) * (reinforcement ? 1.12 : 1);
        const centerBack = Math.min(backRoom, 0.42 + 0.25 * surge);
        const crownY = clamp(footY + h * (flying ? 0.85 : 0.96), 0.62, maxCeil - 0.42);
        this.emitVeil(
          ex,
          ez,
          ex - toPx * centerBack,
          crownY,
          ez - toPz * centerBack,
          0.66 * veilScale,
          0.56 * veilScale,
          veilR,
          veilG,
          veilB,
          viewer,
          room,
          dungeon,
          tile,
        );
        if (ti < 7) {
          const flankBack = Math.min(backRoom, 0.62);
          const flankY = clamp(footY + h * 0.72, 0.48, maxCeil - 0.38);
          for (const side of [-1, 1] as const) {
            this.emitVeil(
              ex,
              ez,
              ex + rightX * (side * w * 0.56) - toPx * flankBack,
              flankY,
              ez + rightZ * (side * w * 0.56) - toPz * flankBack,
              0.52 * veilScale,
              0.46 * veilScale,
              veilR * 0.94,
              veilG * 0.94,
              veilB * 0.94,
              viewer,
              room,
              dungeon,
              tile,
            );
          }
        }
      }

      // Partition insects into three tightly coordinated formations:
      // 1) Arched corridor emergence ribbons cascading from doorway mouth -> flanks -> lit floor
      // 2) Cohesive same-direction outer-flank/crown knots (strictly clear of faces/eyes/weapons)
      // 3) Low floor-skimming foot surge anchoring the swarm to the approaching threat
      const ribbonCount = Math.max(4, Math.round(perTarget * (los ? 0.56 : 0.45)));
      const footCount = flying || perTarget < 12 ? 0 : Math.max(2, Math.round(perTarget * 0.14));
      const knotCount = Math.max(2, perTarget - ribbonCount - footCount);

      // --- Formation 1: Synchronized Arched Emergence Ribbons (Left & Right Flanks) ---
      const flowSpeed = reduced ? 0.4 : 0.54 + 0.24 * surge + 0.14 * advancing;
      const waveBeat = t * 2.5 + (seedBase % 11) * 0.27;
      const startBack = -Math.min(backRoom, 0.72);

      for (let i = 0; i < ribbonCount && this.bodyCount < MAX_INSECTS; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const idxInLane = Math.floor(i / 2);
        const laneTotal = Math.max(1, Math.ceil((ribbonCount - (i % 2)) / 2));
        const s1 = hash(seedBase + i * 19 + 3);
        const s2 = hash(seedBase + i * 31 + 11);
        const s3 = hash(seedBase + i * 47 + 7);

        // Tight convoy spacing along the shared corridor-to-floor cascade curve:
        // all bugs in a ribbon share direction, curve, and wing wave (Common Fate).
        const laneOffset = (side > 0 ? 0.13 : 0) + (seedBase % 7) * 0.09;
        const cycle = (t * flowSpeed + laneOffset + idxInLane / laneTotal) % 1;
        const uRaw = cycle * (0.28 + 0.72 * pourFront);
        const u = surge > 0.2 ? Math.pow(uRaw, 0.84) : uRaw;
        const life = smoothstep(0, 0.1, cycle) * (1 - smoothstep(0.84, 1, cycle));

        const lead = startBack + u * (maxLead - startBack);
        const pulsePinch = 1 - 0.2 * (0.5 + 0.5 * Math.sin(waveBeat - u * 4.8));
        const sinPhase = u * 5.6 - t * (reduced ? 0.85 : 4.1) + (side > 0 ? 2.2 : 0);

        // Emerge wide behind shoulders inside the doorway veil, arc cleanly outside
        // the enemy's outer flanks (|lat| >= 0.54*w), then stream forward across lit floor.
        const flankArc = 0.54 + 0.26 * Math.sin(u * Math.PI);
        const lat =
          side * (w * flankArc * pulsePinch + 0.13 * Math.sin(sinPhase)) + (s2 - 0.5) * 0.09;

        const rawX = ex + toPx * lead + rightX * lat;
        const rawZ = ez + toPz * lead + rightZ * lat;
        const safe = this.clampToRoom(ex, ez, rawX, rawZ, INSECT_WALL_MARGIN, room, dungeon, tile);
        if (!safe) continue;

        // Arch high in the doorway behind the enemy (where the stirred dust veil gives
        // crisp dark-on-dusty-corridor contrast) then cascade down onto the lit floor.
        const yArch = clamp(footY + h * (flying ? 0.92 : 1.06 + 0.14 * s3), 0.75, maxCeil - 0.1);
        const yLow = flying ? Math.max(0.2, footY * 0.56) : 0.09 + 0.13 * (idxInLane % 2);
        const drop = smoothstep(0.14, 0.66, u);
        const yWave = Math.sin(sinPhase * 1.1 + s3 * 1.4) * (reduced ? 0.015 : 0.07);
        const y = clamp(yArch * (1 - drop) + yLow * drop + yWave, 0.05, maxCeil);

        const dLat =
          0.13 * 5.6 * Math.cos(sinPhase) * 0.22 +
          side * w * 0.26 * Math.PI * Math.cos(u * Math.PI) * 0.25;
        const dLead = Math.max(0.5, maxLead - startBack);
        const tx = toPx * dLead + rightX * dLat;
        const tz = toPz * dLead + rightZ * dLat;
        const yaw = Math.atan2(tx, tz);
        const pitch = clamp((yLow - yArch) * 0.24 * (1 - drop), -0.34, 0.25);
        const roll = clamp(-dLat * 0.22, -0.38, 0.38) * (reduced ? 0.25 : 1);
        const flap = reduced ? 0.28 : Math.sin(t * 42 - u * 11 + idxInLane * 0.8);
        const size = (0.066 + 0.038 * s1) * emerge * (0.78 + 0.22 * life);

        // Apply multi-enemy face guard only once the ribbon passes ahead of the enemy plane
        const guardN = lead > -0.15 ? faceGuardCount : 0;
        this.emitInsect(
          safe[0],
          y,
          safe[1],
          size,
          yaw,
          pitch,
          roll,
          true,
          flap,
          bodyR,
          bodyG,
          bodyB,
          wingR,
          wingG,
          wingB,
          viewer,
          guardN,
        );
      }

      // --- Formation 2: Tight Outer-Flank & Upper-Crown Silhouette Knots ---
      // Two compact knots swirling in lockstep along the outermost silhouette flanks
      // and upper shoulder rim (backed by the doorway dust veil), never crossing eyes.
      const leftKnot = Math.ceil(knotCount * 0.5);
      for (let ki = 0; ki < knotCount && this.bodyCount < MAX_INSECTS; ki++) {
        const isLeft = ki < leftKnot;
        const side = isLeft ? -1 : 1;
        const memberIdx = isLeft ? ki : ki - leftKnot;
        const groupSize = Math.max(1, isLeft ? leftKnot : knotCount - leftKnot);
        const s1 = hash(seedBase + (ribbonCount + ki) * 23 + 5);
        const s2 = hash(seedBase + (ribbonCount + ki) * 37 + 13);

        const anchorPhase =
          t * (1.25 + 0.55 * surge) * side + (seedBase % 9) * 0.7 + (isLeft ? 0 : 2.1);
        const anchorLat = side * w * (0.62 + 0.1 * Math.sin(anchorPhase));
        const anchorFwd = -0.06 * w + 0.12 * w * Math.cos(anchorPhase * 0.9);
        const anchorY =
          footY + h * ((isLeft ? 0.88 : 0.76) + 0.16 * Math.sin(anchorPhase * 1.15 + 0.6));

        const eddyAngle =
          (memberIdx / groupSize) * TAU +
          t * side * (2.6 + 1.1 * surge + 1.2 * revealWhorl) +
          (s2 - 0.5) * 0.35;
        const eddyR = (0.11 + 0.1 * s1) * (1 - 0.15 * revealWhorl);
        const localLat = Math.cos(eddyAngle) * eddyR;
        const localFwd = Math.sin(eddyAngle) * eddyR * 0.8;
        const localY = Math.sin(eddyAngle + 0.7) * (0.1 + 0.08 * s2);

        let lat = anchorLat + localLat;
        if (Math.abs(lat) < w * 0.54) {
          lat = side * (w * 0.54 + Math.abs(localLat) * 0.3);
        }

        const rawX = ex + rightX * lat + toPx * (anchorFwd + localFwd);
        const rawZ = ez + rightZ * lat + toPz * (anchorFwd + localFwd);
        const safe = this.clampToRoom(ex, ez, rawX, rawZ, INSECT_WALL_MARGIN, room, dungeon, tile);
        if (!safe) continue;

        const y = clamp(anchorY + localY, flying ? 0.22 : 0.16, maxCeil);
        const tx = (-Math.sin(eddyAngle) * rightX + Math.cos(eddyAngle) * toPx) * side;
        const tz = (-Math.sin(eddyAngle) * rightZ + Math.cos(eddyAngle) * toPz) * side;
        const yaw = Math.atan2(tx, tz);
        const pitch = reduced ? 0.04 : clamp(Math.cos(eddyAngle) * 0.22, -0.3, 0.3);
        const roll = side * (reduced ? 0.08 : 0.32);
        const flap = reduced ? 0.26 : Math.sin(t * 40 + memberIdx * 0.9 + (isLeft ? 0 : 1.5));
        const size = (0.068 + 0.036 * s1) * emerge;

        this.emitInsect(
          safe[0],
          y,
          safe[1],
          size,
          yaw,
          pitch,
          roll,
          true,
          flap,
          bodyR,
          bodyG,
          bodyB,
          wingR,
          wingG,
          wingB,
          viewer,
          faceGuardCount,
        );
      }

      // --- Formation 3: Low Floor-Skimming Foot Surge ---
      for (let fi = 0; fi < footCount && this.bodyCount < MAX_INSECTS; fi++) {
        const s1 = hash(seedBase + (ribbonCount + knotCount + fi) * 29 + 17);
        const s2 = hash(seedBase + (ribbonCount + knotCount + fi) * 43 + 9);
        const side = fi % 2 === 0 ? -1 : 1;
        const cycle = (t * (0.62 + 0.22 * surge) + fi / Math.max(1, footCount) + s2 * 0.25) % 1;
        const life = smoothstep(0, 0.12, cycle) * (1 - smoothstep(0.8, 1, cycle));
        const lead = 0.08 + cycle * Math.min(1.25, maxLead);
        const lat =
          side * (0.26 * w + 0.22 * cycle) +
          Math.sin(t * (reduced ? 0.8 : 5.2) + fi * 1.7) * (reduced ? 0.02 : 0.09);

        const rawX = ex + toPx * lead + rightX * lat;
        const rawZ = ez + toPz * lead + rightZ * lat;
        const safe = this.clampToRoom(ex, ez, rawX, rawZ, INSECT_WALL_MARGIN, room, dungeon, tile);
        if (!safe) continue;

        const zig = reduced ? 0 : 0.22 * Math.cos(t * 5.2 + fi * 1.7);
        const yaw = Math.atan2(toPx + rightX * zig, toPz + rightZ * zig);
        const size = (0.068 + 0.032 * s1) * emerge * (0.76 + 0.24 * life);

        this.emitInsect(
          safe[0],
          0.032 + 0.024 * s2,
          safe[1],
          size,
          yaw,
          0,
          zig * 0.25,
          false,
          0,
          bodyR,
          bodyG,
          bodyB,
          wingR,
          wingG,
          wingB,
          viewer,
          0,
        );
      }
    }

    // Distant-threat vanguard stream when no living enemies are within 16.5m:
    // one cohesive braided ribbon sweeping inward along walkable floor cells.
    if (targetCount === 0 && nearestAny) {
      const dx = nearestAny.position.x - viewer.x;
      const dz = nearestAny.position.z - viewer.z;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      const fromX = dx / d;
      const fromZ = dz / d;
      const rightX = -fromZ;
      const rightZ = fromX;
      for (let i = 0; i < 18 && this.bodyCount < MAX_INSECTS; i++) {
        const lane = i % 2 === 0 ? -1 : 1;
        const idx = Math.floor(i / 2);
        const s1 = hash(i * 23 + 5);
        const cycle = (t * 0.42 + idx / 9 + (lane > 0 ? 0.08 : 0)) % 1;
        const life = smoothstep(0, 0.14, cycle) * (1 - smoothstep(0.78, 1, cycle));
        const forward = 5.4 - cycle * 3.6;
        const lateral = lane * 0.42 + Math.sin(cycle * 6 - t * (reduced ? 0.8 : 3.5) + lane) * 0.22;
        const rx = viewer.x + fromX * forward + rightX * lateral;
        const rz = viewer.z + fromZ * forward + rightZ * lateral;
        const safe = this.clampToRoom(
          viewer.x,
          viewer.z,
          rx,
          rz,
          INSECT_WALL_MARGIN,
          room,
          dungeon,
          tile,
        );
        if (!safe) continue;
        const yaw = Math.atan2(-fromX, -fromZ);
        const flap = reduced ? 0.26 : Math.sin(t * 38 + idx * 0.9);
        this.emitInsect(
          safe[0],
          0.12 + 0.14 * Math.sin(cycle * Math.PI),
          safe[1],
          (0.068 + 0.03 * s1) * emerge * life,
          yaw,
          0,
          0,
          true,
          flap,
          bodyR,
          bodyG,
          bodyB,
          wingR,
          wingG,
          wingB,
          viewer,
          0,
        );
      }
    }

    this.body.count = this.bodyCount;
    this.wings.count = this.wingCount;
    this.veil.count = this.veilCount;
    this.body.visible = this.bodyCount > 0;
    this.wings.visible = this.wingCount > 0;
    this.veil.visible = this.veilCount > 0;
    this.root.visible = this.body.visible || this.wings.visible || this.veil.visible;

    if (this.bodyCount > 0) {
      this.body.instanceMatrix.clearUpdateRanges();
      this.body.instanceMatrix.addUpdateRange(0, this.bodyCount * 16);
      this.body.instanceColor!.clearUpdateRanges();
      this.body.instanceColor!.addUpdateRange(0, this.bodyCount * 3);
      this.body.instanceMatrix.needsUpdate = true;
      this.body.instanceColor!.needsUpdate = true;
    }
    if (this.wingCount > 0) {
      this.wings.instanceMatrix.clearUpdateRanges();
      this.wings.instanceMatrix.addUpdateRange(0, this.wingCount * 16);
      this.wings.instanceColor!.clearUpdateRanges();
      this.wings.instanceColor!.addUpdateRange(0, this.wingCount * 3);
      this.wings.instanceMatrix.needsUpdate = true;
      this.wings.instanceColor!.needsUpdate = true;
    }
    if (this.veilCount > 0) {
      this.veil.instanceMatrix.clearUpdateRanges();
      this.veil.instanceMatrix.addUpdateRange(0, this.veilCount * 16);
      this.veil.instanceColor!.clearUpdateRanges();
      this.veil.instanceColor!.addUpdateRange(0, this.veilCount * 3);
      this.veil.instanceMatrix.needsUpdate = true;
      this.veil.instanceColor!.needsUpdate = true;
    }
  }

  dispose() {
    this.body.dispose();
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.wings.dispose();
    this.wings.geometry.dispose();
    this.wings.material.dispose();
    this.veil.dispose();
    this.veil.geometry.dispose();
    this.veil.material.map?.dispose();
    this.veil.material.dispose();
  }
}
