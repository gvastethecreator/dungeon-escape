import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { WorldPoint } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { DungeonWorld } from "./DungeonWorld";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import { shotSurface, type ShotgunRoom } from "./ShotgunSurface";
import { WORLD_TILE_SIZE } from "./WorldMetrics";

const MAX_INSECTS = 440;
const MAX_TARGETS = 28;
const TARGET_RANGE = 16;
const TARGET_RANGE_SQ = TARGET_RANGE * TARGET_RANGE;
const TAU = Math.PI * 2;

const smoothstep = (start: number, end: number, t: number) =>
  THREE.MathUtils.smoothstep(t, start, end);
const clamp = THREE.MathUtils.clamp;
const hash = (i: number) => 0.5 + 0.5 * Math.sin(17.81 * i + 3.7 * Math.cos(5.41 * i));

// Compact sculpted near-black insect silhouette (~24 triangles): domed split
// carapace, distinct thorax/head, and flared dark leg spurs so every individual
// insect reads crisply at tiny scale (~6.8–10.8 cm) without bright or colorful paint.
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

function isWalkable(dungeon: DungeonData | undefined, tile: number, x: number, z: number): boolean {
  if (!dungeon || tile <= 0) return true;
  const gx = Math.floor(x / tile + dungeon.width * 0.5);
  const gz = Math.floor(z / tile + dungeon.height * 0.5);
  return isFloorCell(dungeon, gx, gz);
}

interface CandidateTarget {
  actor: Actor;
  distSq: number;
  emerging: boolean;
}

export class SwarmInsects {
  readonly root = new THREE.Group();
  readonly body: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly wings: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  private readonly mat = new THREE.Matrix4();
  private readonly tone = new THREE.Color();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly rayNormal = new THREE.Vector3();
  private readonly candidates: CandidateTarget[] = [];

  private bodyCount = 0;
  private wingCount = 0;
  private elapsed = 0;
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

    this.root.add(this.body, this.wings);
  }

  get activeCount(): number {
    return this.bodyCount;
  }

  warmup(visible: boolean) {
    this.warming = visible;
    this.root.visible = visible;
    this.body.visible = visible;
    this.wings.visible = visible;
    if (visible) {
      this.body.count = 1;
      this.wings.count = 1;
      this.body.setMatrixAt(0, this.mat.identity());
      this.body.setColorAt(0, this.tone.setRGB(1, 1, 1));
      this.wings.setMatrixAt(0, this.mat.identity());
      this.wings.setColorAt(0, this.tone.setRGB(1, 1, 1));
      this.body.instanceMatrix.needsUpdate = true;
      this.body.instanceColor!.needsUpdate = true;
      this.wings.instanceMatrix.needsUpdate = true;
      this.wings.instanceColor!.needsUpdate = true;
    } else {
      this.body.count = 0;
      this.wings.count = 0;
    }
  }

  reset() {
    this.elapsed = 0;
    this.bodyCount = 0;
    this.wingCount = 0;
    this.body.count = 0;
    this.wings.count = 0;
    this.body.visible = false;
    this.wings.visible = false;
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
  ) {
    if (this.bodyCount >= MAX_INSECTS) return;
    // Keep insects off the camera lens (0.38–0.74m) while keeping close-range melee
    // enemies at 1.0–2.5m fully swarmed and readable.
    const cd = Math.hypot(x - viewer.x, z - viewer.z);
    const camSafe = smoothstep(0.38, 0.74, cd);
    const s = size * camSafe;
    if (s <= 0.005) return;

    const bi = this.bodyCount++;
    this.body.setMatrixAt(bi, this.setPose(x, y, z, s, s, s * 1.12, yaw, pitch, roll));
    this.body.setColorAt(bi, this.tone.setRGB(bodyShadeR, bodyShadeG, bodyShadeB));

    if (airborne && this.wingCount < MAX_INSECTS) {
      const wi = this.wingCount++;
      const spread = 0.88 + 0.36 * Math.abs(flap);
      const wingPitch = pitch + flap * 0.48;
      this.wings.setMatrixAt(
        wi,
        this.setPose(
          x,
          y,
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

  private clampToRoom(
    hostX: number,
    hostZ: number,
    targetX: number,
    targetZ: number,
    room: ShotgunRoom | undefined,
    dungeon: DungeonData | undefined,
    tile: number,
  ): [number, number] | null {
    const dx = targetX - hostX;
    const dz = targetZ - hostZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) return isWalkable(dungeon, tile, hostX, hostZ) ? [hostX, hostZ] : null;
    if (room && dist > 0.28) {
      this.rayOrigin.set(hostX, (room.floor ?? 0) + 0.24, hostZ);
      this.rayDir.set(dx / dist, 0, dz / dist);
      const hit = shotSurface(room, this.rayOrigin, this.rayDir, dist + 0.14, this.rayNormal);
      if (hit < dist + 0.14) {
        const clamped = Math.max(0.05, hit - 0.16);
        const cx = hostX + (dx / dist) * clamped;
        const cz = hostZ + (dz / dist) * clamped;
        return isWalkable(dungeon, tile, cx, cz) ? [cx, cz] : null;
      }
    }
    if (!isWalkable(dungeon, tile, targetX, targetZ)) {
      const mx = hostX + dx * 0.45;
      const mz = hostZ + dz * 0.45;
      return isWalkable(dungeon, tile, mx, mz) ? [mx, mz] : null;
    }
    return [targetX, targetZ];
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
      if (this.elapsed > 0 || this.body.visible || this.wings.visible) this.reset();
      return;
    }

    this.elapsed += dt;
    this.bodyCount = 0;
    this.wingCount = 0;
    const emerge = smoothstep(0, 0.48, this.elapsed);
    const t = this.elapsed * (reduced ? 0.12 : 1);
    const dungeon = room?.dungeon ?? world.getActiveEnemyRuntime()?.dungeon;
    const tile = room?.tile ?? WORLD_TILE_SIZE;

    // Pure warm-neutral obsidian near-black across every lighting condition:
    // dark silhouette in Inferno/Iron/torchlight, subtle neutral chitin glint in unlit Ash.
    const mood = room?.mood;
    const brightBiome = mood === "inferno" || mood === "molten" || world.handTorchBurn > 0.35;
    const coolBiome =
      !!room?.metal || mood === "frost" || mood === "sunken" || mood === "backrooms";
    const bodyR = brightBiome ? 0.72 : coolBiome ? 0.96 : 1.55;
    const bodyG = brightBiome ? 0.7 : coolBiome ? 0.94 : 1.48;
    const bodyB = brightBiome ? 0.68 : coolBiome ? 0.92 : 1.4;
    const wingR = brightBiome ? 0.42 : coolBiome ? 0.78 : 1.32;
    const wingG = brightBiome ? 0.4 : coolBiome ? 0.76 : 1.26;
    const wingB = brightBiome ? 0.39 : coolBiome ? 0.74 : 1.2;

    // Prioritize newly emerging Swarm reinforcements and nearest active combat targets.
    this.candidates.length = 0;
    let nearestAny: Actor | null = null;
    let nearestAnySq = Infinity;
    for (const a of actors) {
      if (a.defeated || a.scaleX <= 0.001 || a.scaleY <= 0.001 || a.phaseVisibility < 0.25)
        continue;
      const dx = a.position.x - viewer.x;
      const dz = a.position.z - viewer.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < nearestAnySq) {
        nearestAnySq = d2;
        nearestAny = a;
      }
      if (d2 > TARGET_RANGE_SQ) continue;
      this.candidates.push({
        actor: a,
        distSq: d2,
        emerging: a.spawnReveal < 0.985,
      });
    }

    this.candidates.sort((a, b) => {
      if (a.emerging !== b.emerging) return a.emerging ? -1 : 1;
      return a.distSq - b.distSq;
    });

    const targetCount = Math.min(this.candidates.length, MAX_TARGETS);

    for (let ti = 0; ti < targetCount && this.bodyCount < MAX_INSECTS; ti++) {
      const { actor: a, distSq, emerging } = this.candidates[ti]!;
      const dist = Math.max(0.01, Math.sqrt(distSq));

      // Safe density scaling from 1 foe up to 60 foes: foreground enemies carry an
      // unmistakably coherent near-black swarm while total screen budget stays bounded.
      let perTarget =
        targetCount === 1 ? 28 : targetCount <= 5 ? 20 : targetCount <= 12 ? 13 : ti < 14 ? 10 : 5;
      if (dist > 10.5) perTarget = Math.max(4, Math.floor(perTarget * 0.6));
      if (emerging) perTarget += 8;

      const ex = a.position.x;
      const ez = a.position.z;
      const w = clamp(a.baseScale.x, 0.72, 1.55);
      const h = clamp(a.baseScale.y, 0.68, 2.2);
      const footY = Math.max(0.015, a.position.y - h * 0.45);
      const flying = footY > 0.32;

      // Unit direction from enemy TOWARD the player: vanguard insects stream
      // WITH the approaching enemy to herald incoming threats (never from player!).
      const toPx = (viewer.x - ex) / dist;
      const toPz = (viewer.z - ez) / dist;
      const rightX = -toPz;
      const rightZ = toPx;

      const seedBase = Math.floor(a.phase * 113) + a.instanceIndex * 37;
      const revealWhorl = emerging ? 1 - a.spawnReveal : 0;
      const scoutRatio = flying ? 0.28 : emerging ? 0.34 : 0.42;
      const scoutCount = Math.max(3, Math.round(perTarget * scoutRatio));

      for (let i = 0; i < perTarget && this.bodyCount < MAX_INSECTS; i++) {
        const s1 = hash(seedBase + i * 19 + 3);
        const s2 = hash(seedBase + i * 31 + 11);
        const s3 = hash(seedBase + i * 47 + 7);
        // Tiny real insects (~6.8–10.8 cm total length): 5–7x smaller than the old giant beetles,
        // while staying visibly individual (8–15 px) at combat range.
        const size = (0.068 + 0.04 * s1) * emerge;

        if (i < scoutCount) {
          // --- Cohesive vanguard columns streaming ahead of the approaching enemy ---
          const lane = (i % 3) - 1; // 3 cohesive flanking/vanguard ribbons
          const lanePhase = Math.floor(i / 3) * 0.23;
          const cycle = (t * (0.44 + 0.22 * s2) + lanePhase + s3 * 0.35) % 1;
          const life = smoothstep(0, 0.14, cycle) * (1 - smoothstep(0.78, 1, cycle));
          const maxLead = Math.min(1.85, Math.max(0.45, dist - 0.65));
          const lead = 0.16 + cycle * maxLead;
          const lateralBase = lane * (0.34 * w + 0.18 * cycle);
          const sway =
            lateralBase +
            (s2 - 0.5) * 0.22 * w +
            Math.sin(t * (4.6 + 2.2 * s1) + i * 1.9) * (reduced ? 0.02 : 0.12);
          const rawX = ex + toPx * lead + rightX * sway;
          const rawZ = ez + toPz * lead + rightZ * sway;
          const safe = this.clampToRoom(ex, ez, rawX, rawZ, room, dungeon, tile);
          if (!safe) continue;

          // Flying enemies drop low floor scouts under their approach shadow + swooping vanguard
          const swoopScout = flying && i % 2 === 1;
          const y = swoopScout
            ? Math.max(0.18, footY * (0.55 + 0.4 * (1 - cycle)) + 0.08 * Math.sin(t * 7 + i))
            : 0.022;
          const zig = reduced ? 0 : 0.28 * Math.cos(t * (5 + 2 * s2) + i * 2.1);
          const yaw = Math.atan2(toPx + rightX * zig, toPz + rightZ * zig);
          const flap = swoopScout ? (reduced ? 0.22 : Math.sin(t * 42 + i * 2.7)) : 0;
          this.emitInsect(
            safe[0],
            y,
            safe[1],
            size * (0.72 + 0.28 * life),
            yaw,
            swoopScout ? -0.16 : 0,
            zig * 0.3,
            swoopScout,
            flap,
            bodyR,
            bodyG,
            bodyB,
            wingR,
            wingG,
            wingB,
            viewer,
          );
        } else {
          // --- Coherent target-bound orbital halo framing flanks, shoulders & crown ---
          const orbitIdx = i - scoutCount;
          const orbitTotal = Math.max(1, perTarget - scoutCount);
          const dir = orbitIdx % 2 === 0 ? 1 : -1;
          const angSpeed = dir * (1.45 + 1.05 * s2 + 1.35 * revealWhorl);
          // Even base angular spacing around target so insects stay visibly individual
          const angle = (orbitIdx / orbitTotal) * TAU + s3 * 0.5 + t * angSpeed;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);

          // Hug the outer silhouette so near-black bodies contrast against the creature & backdrop.
          // Slight foreground offset on left/right flanks keeps insects visible in front of dark floors.
          let rad = w * (0.38 + 0.34 * s1) * (1 - 0.16 * revealWhorl);
          const ox = sinA;
          const oz = cosA;
          const frontDot = ox * toPx + oz * toPz;
          // Keep the enemy's central eyes/mouth clear while framing shoulders/flanks/crown
          let flankSpread = 0;
          if (frontDot > 0.45) {
            flankSpread =
              (orbitIdx % 2 === 0 ? 1 : -1) * w * 0.22 * smoothstep(0.45, 0.92, frontDot);
          }
          const forwardLift = 0.14 * w; // Keep silhouette-framing insects cleanly in front of billboard plane
          const rawX = ex + ox * rad + rightX * flankSpread + toPx * forwardLift;
          const rawZ = ez + oz * rad + rightZ * flankSpread + toPz * forwardLift;
          const safe = this.clampToRoom(ex, ez, rawX, rawZ, room, dungeon, tile);
          if (!safe) continue;

          const band = (orbitIdx + 0.5) / orbitTotal;
          const verticalRise = revealWhorl > 0 ? (band + t * 0.75) % 1 : band;
          const bob = Math.sin(t * (3.6 + 2.1 * s1) + i * 1.9) * (reduced ? 0.015 : 0.085 * h);
          const yMin = flying ? footY - 0.12 : 0.09;
          const ySpan = flying ? h * 0.92 : h * 0.94;
          const y = clamp(
            yMin + (0.08 + 0.92 * verticalRise) * ySpan + bob,
            0.07,
            Math.max(0.4, (room?.height ?? 3.6) - 0.14),
          );

          const tx = cosA * dir;
          const tz = -sinA * dir;
          const yaw = Math.atan2(tx, tz);
          const pitch = reduced ? 0.05 : clamp(Math.cos(t * 4 + i) * 0.24, -0.35, 0.35);
          const roll = dir * (reduced ? 0.08 : 0.34);
          const flap = reduced ? 0.24 : Math.sin(t * (38 + 14 * s2) + i * 3.1);

          this.emitInsect(
            safe[0],
            y,
            safe[1],
            size * (0.92 + 0.22 * revealWhorl),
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
          );
        }
      }
    }

    // Distant-threat floor vanguard when no living enemies are within 16m:
    // sparse wall-safe dark scouts crawling inward from the nearest threat direction.
    if (targetCount === 0 && nearestAny) {
      const dx = nearestAny.position.x - viewer.x;
      const dz = nearestAny.position.z - viewer.z;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      const fromX = dx / d;
      const fromZ = dz / d;
      const rightX = -fromZ;
      const rightZ = fromX;
      for (let i = 0; i < 16 && this.bodyCount < MAX_INSECTS; i++) {
        const s1 = hash(i * 23 + 5);
        const s2 = hash(i * 41 + 13);
        const cycle = (t * (0.34 + 0.2 * s1) + s2) % 1;
        const life = smoothstep(0, 0.15, cycle) * (1 - smoothstep(0.75, 1, cycle));
        const forward = 5.2 - cycle * 3.3;
        const lateral = (s1 - 0.5) * 2.1 + Math.sin(t * 3.5 + i) * (reduced ? 0.02 : 0.16);
        const rx = viewer.x + fromX * forward + rightX * lateral;
        const rz = viewer.z + fromZ * forward + rightZ * lateral;
        const safe = this.clampToRoom(viewer.x, viewer.z, rx, rz, room, dungeon, tile);
        if (!safe) continue;
        const yaw = Math.atan2(-fromX, -fromZ);
        this.emitInsect(
          safe[0],
          0.02,
          safe[1],
          (0.068 + 0.03 * s2) * emerge * life,
          yaw,
          0,
          0,
          false,
          0,
          bodyR,
          bodyG,
          bodyB,
          wingR,
          wingG,
          wingB,
          viewer,
        );
      }
    }

    this.body.count = this.bodyCount;
    this.wings.count = this.wingCount;
    this.body.visible = this.bodyCount > 0;
    this.wings.visible = this.wingCount > 0;
    this.root.visible = this.body.visible || this.wings.visible;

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
  }

  dispose() {
    this.body.dispose();
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.wings.dispose();
    this.wings.geometry.dispose();
    this.wings.material.dispose();
  }
}
