import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import type { FallingRock } from "../game/CaveIn";
import { PACE } from "../game/PaceTuning";
import { GlowSpriteBatch } from "./GlowSpriteVfx";

const ROCK_CAPACITY = 40;
/** One big stone and its splinters: offset from the landing point and size. */
const PIECES = [
  { x: 0, z: 0, size: 1, lag: 0 },
  { x: 0.42, z: 0.2, size: 0.42, lag: 0.1 },
  { x: -0.3, z: 0.36, size: 0.32, lag: 0.16 },
  { x: -0.12, z: -0.44, size: 0.26, lag: 0.22 },
] as const;
const PUFF_CAPACITY = 150;
/** Last part of the warning in which the rock is visible in the air. */
const FALL_SECONDS = 0.42;
const RUBBLE_SHRINK_AT = 4;
const DUST = 0x9a8872;
const WARNING = 0xff8a3c;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  brightness: number;
}

/** Broken stone: a sphere with each corner pushed in or out. */
function createRockGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    // Same corner, same offset: the triangles do not share vertices.
    const wave = Math.sin(x * 12.7 + y * 31.1 + z * 7.3) * 0.5 + Math.sin(x * 5.1 - z * 9.7) * 0.5;
    const push = 0.86 + wave * 0.24;
    position.setXYZ(index, x * push, y * push, z * push);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Rocks, landing marks and dust of the cave-in, in floor-local space. */
export class CaveInVfx {
  readonly root = new THREE.Group();
  /** Reduced motion: rocks drop without tumbling, and only the landing raises dust. */
  calm = false;
  private readonly rocks: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly marks: GlowSpriteBatch;
  private readonly dust: GlowSpriteBatch;
  private readonly puffs: Puff[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private trickle = 0;
  private noise = 0;

  constructor(
    private readonly ceiling: number,
    textureSink?: SceneTextureSink,
  ) {
    this.root.name = "Cave-in debris";
    this.rocks = new THREE.InstancedMesh(
      createRockGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x3a342d, roughness: 1, flatShading: true }),
      ROCK_CAPACITY * PIECES.length,
    );
    this.rocks.name = "Cave-in rocks";
    this.rocks.frustumCulled = false;
    this.rocks.visible = false;
    this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.marks = new GlowSpriteBatch("Cave-in landing marks", "ring", ROCK_CAPACITY, textureSink);
    this.dust = new GlowSpriteBatch("Cave-in dust", "soft", PUFF_CAPACITY, textureSink);
    this.root.add(this.rocks, this.marks.mesh, this.dust.mesh);
  }

  /** Dust cloud where a rock hit the floor, and the column that came down with it. */
  land(rock: Readonly<FallingRock>): void {
    for (let height = 0.7; height < this.ceiling && !this.calm; height += 0.55) {
      this.puff(rock.x, height, rock.z, 0, -0.5, 0, 1.3, 0.7, 0.12);
    }
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2 + rock.seed * 6;
      this.puff(
        rock.x,
        0.2,
        rock.z,
        Math.cos(angle) * 1.5,
        0.5 + (index % 3) * 0.3,
        Math.sin(angle) * 1.5,
        1.1,
        1.1,
        0.2,
      );
    }
  }

  /** `urgency` 0 stops the ceiling trickle; `viewer` is floor-local. */
  update(
    rocks: readonly FallingRock[],
    urgency: number,
    delta: number,
    viewer: THREE.Vector3Like,
  ): void {
    if (urgency > 0 && !this.calm) this.trickleDust(urgency, delta, viewer);
    this.marks.begin();
    const count = Math.min(rocks.length, ROCK_CAPACITY);
    this.rocks.count = count * PIECES.length;
    for (let index = 0; index < count; index += 1) {
      const rock = rocks[index]!;
      this.markLanding(rock);
      for (let piece = 0; piece < PIECES.length; piece += 1) {
        this.rocks.setMatrixAt(index * PIECES.length + piece, this.posePiece(rock, piece));
      }
    }
    this.rocks.visible = rocks.length > 0;
    this.rocks.instanceMatrix.needsUpdate = rocks.length > 0;
    this.marks.end();
    this.dust.begin();
    for (let index = this.puffs.length - 1; index >= 0; index -= 1) {
      const puff = this.puffs[index]!;
      puff.age += delta;
      if (puff.age >= puff.life) {
        this.puffs.splice(index, 1);
        continue;
      }
      puff.x += puff.vx * delta;
      puff.y = Math.max(0.1, puff.y + puff.vy * delta);
      puff.z += puff.vz * delta;
      const drag = Math.exp(-2.2 * delta);
      puff.vx *= drag;
      puff.vz *= drag;
      const progress = puff.age / puff.life;
      const fade = Math.min(1, progress * 6) * (1 - progress);
      this.dust.billboard(puff, puff.size * (0.6 + progress), DUST, puff.brightness * fade, viewer);
    }
    this.dust.end();
  }

  reset(): void {
    this.puffs.length = 0;
  }

  setWarmupVisible(visible: boolean): void {
    if (visible) this.rocks.count = ROCK_CAPACITY * PIECES.length;
    this.rocks.visible = visible;
    this.marks.mesh.visible = visible;
    this.dust.mesh.visible = visible;
  }

  dispose(): void {
    this.rocks.geometry.dispose();
    this.rocks.material.dispose();
    this.rocks.dispose();
    this.marks.dispose();
    this.dust.dispose();
  }

  private markLanding(rock: FallingRock): void {
    if (rock.age >= PACE.caveIn.warnSeconds) return;
    const warned = rock.age / PACE.caveIn.warnSeconds;
    this.position.set(rock.x, 0.055, rock.z);
    const width = PACE.caveIn.hitRadius * 2 * (1.35 - warned * 0.35);
    this.marks.ground(this.position, width, width, rock.seed * 6, WARNING, 0.15 + warned * 0.75);
  }

  private posePiece(rock: FallingRock, index: number): THREE.Matrix4 {
    const piece = PIECES[index]!;
    const untilLanding = PACE.caveIn.warnSeconds + piece.lag - rock.age;
    const fall = Math.min(1, Math.max(0, 1 - untilLanding / FALL_SECONDS));
    if (fall <= 0) return this.matrix.makeScale(0, 0, 0);
    const rubble = rock.age - PACE.caveIn.warnSeconds;
    const size = rock.size * piece.size * Math.min(1, Math.max(0, RUBBLE_SHRINK_AT + 1 - rubble));
    const spin = this.calm ? 0 : Math.max(0, untilLanding) * 9;
    const turn = rock.seed * 6.3;
    this.euler.set(rock.seed * 9 + spin + index, rock.seed * 17 + index * 2, spin * 0.6);
    return this.matrix.compose(
      this.position.set(
        rock.x + Math.cos(turn) * piece.x - Math.sin(turn) * piece.z,
        size * 0.5 + (1 - fall * fall) * this.ceiling,
        rock.z + Math.sin(turn) * piece.x + Math.cos(turn) * piece.z,
      ),
      this.quaternion.setFromEuler(this.euler),
      this.scale.set(size * 1.2, size * 0.8, size),
    );
  }

  private trickleDust(urgency: number, delta: number, viewer: THREE.Vector3Like): void {
    this.trickle += delta * (5 + urgency * 14);
    while (this.trickle >= 1) {
      this.trickle -= 1;
      // Golden-angle steps cover the ring without a random source.
      this.noise += 1;
      const angle = this.noise * 2.39996;
      const radius = 1.4 + ((this.noise * 0.618) % 1) * 7;
      this.puff(
        viewer.x + Math.cos(angle) * radius,
        this.ceiling - 0.1,
        viewer.z + Math.sin(angle) * radius,
        0,
        -1.7,
        0,
        2.2,
        0.45,
        0.16,
      );
    }
  }

  private puff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    brightness: number,
  ): void {
    if (this.puffs.length >= PUFF_CAPACITY) this.puffs.shift();
    this.puffs.push({ x, y, z, vx, vy, vz, age: 0, life, size, brightness });
  }
}
