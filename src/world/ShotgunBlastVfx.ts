import { ContactDust } from "./ContactDust";
import { markDrawnRange } from "./DrawRange";
import { Flight, type Support } from "./ImpactReceivers";
import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import type { EnemyKind } from "./EnemyArchetypes";
import { FlashShadows } from "./ShotgunShadows";
import { ImpactStains, machineOil as oil, prepareFluidMaterial } from "./ImpactStains";
import { ShotgunFragments } from "./ShotgunFragments";
import { shotSurface, shotScenery, type ShotgunRoom } from "./ShotgunSurface";
export { shotSurface } from "./ShotgunSurface";
import {
  fillShotgunPelletDirections,
  FIRE_SHELL_CONE_HALF_ANGLE,
  FIRE_SHELL_PELLET_COUNT,
  FIRE_SHELL_RANGE,
  SHOTGUN_CONE_HALF_ANGLE,
  SHOTGUN_RANGE,
  SHOTGUN_PELLET_COUNT,
  SHOTGUN_PELLET_TRAVEL_SECONDS,
  type ShotgunVec3,
} from "../game/Shotgun";
import { cartridge } from "./Cartridge";
import type { LocalLightGrid } from "./LocalLightGrid";
import { CEILING_INSET, fallStone, scarSize } from "./StoneImpact";
import { plumeMap } from "./ShotgunPlume";
import { tagOwnedMaterialTextures, ThreeResourceDisposer } from "./ThreeResourceDisposer";

type Point = THREE.Vector3Like;
export interface ShotgunImpact extends ShotgunVec3 {
  pursuer?: boolean;
  kind?: EnemyKind;
  actor?: EnemyPresentationActor;
}
export interface Blast {
  origin: Point;
  eye?: Point;
  direction: Point;
  impacts?: readonly ShotgunImpact[];
  seed: number;
  reduced?: boolean;
  room?: ShotgunRoom;
  fireShell?: boolean;
}

const Y = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 0, 1);
const box = new THREE.Object3D();
const tint = new THREE.Color();
const position = new THREE.Vector3();
const normal = new THREE.Vector3();
const hot = new THREE.Color(0xff5809),
  fire = new THREE.Color(0xffb548);

const blood = { dark: 0x54020b, bright: 0xc30913, bone: 0xe3bb8f, mist: 0xa61b0d };
const slime = { dark: 0x163303, bright: 0x95b72b, bone: 0xdbc383, mist: 0x739828 };
const dust = { dark: 0x543523, bright: 0xc09a65, bone: 0xede5c6, mist: 0xe1c388 };
const spirit = { dark: 0x39284c, bright: 0xc3bde7, bone: 0xfff6cc, mist: 0xaf97cd };
const cinder = { dark: 0x451a05, bright: 0xff5905, bone: 0xffdd68, mist: 0xe86a2b };
const sap = { dark: 0x373709, bright: 0xc89116, bone: 0x6f9232, mist: 0xd1b65d };
const brine = { dark: 0x102c34, bright: 0x54bcc4, bone: 0xb0d8ba, mist: 0x8cdfd8 };
const media = [blood, slime, dust, cinder, spirit, sap, oil, brine];
const tissue: Record<EnemyKind, typeof blood> = {
  carrion: blood,
  ratling: blood,
  goblin: blood,
  "zombie-orc": blood,
  "carrion-stalker": blood,
  spider: slime,
  "bone-slime": slime,
  husk: dust,
  ghost: spirit,
  "white-eyed-shadow": spirit,
  imp: cinder,
};
function tissueFor(kind: EnemyKind, room?: ShotgunRoom) {
  const base = tissue[kind];
  if (room?.mood === "sunken" && (kind === "spider" || kind === "goblin")) return brine;
  if (base === spirit || base === cinder || kind === "bone-slime") return base;
  if (
    room?.metal &&
    (kind === "husk" || kind === "zombie-orc" || kind === "goblin" || kind === "spider")
  )
    return oil;
  if (
    (room?.mood === "verdant" || room?.mood === "fungal") &&
    (kind === "husk" || kind === "spider" || kind === "goblin" || kind === "carrion-stalker")
  )
    return sap;
  return base;
}

function pool(
  name: string,
  count: number,
  opacity = 1,
  geometry: THREE.BufferGeometry = new THREE.BoxGeometry(),
  map: THREE.DataTexture | null = null,
  wet = false,
) {
  const options = { map, transparent: opacity < 1, opacity, depthWrite: opacity === 1 };
  const material = wet
    ? new THREE.MeshStandardMaterial({ ...options, roughness: 0.38 })
    : new THREE.MeshBasicMaterial(options);
  if (material instanceof THREE.MeshStandardMaterial) prepareFluidMaterial(material, 1.24);
  if (map) tagOwnedMaterialTextures(material, [map]);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.setColorAt(0, tint.set(0xffffff));
  return mesh;
}

type Kind =
  | "drop"
  | "debris"
  | "mist"
  | "dust"
  | "chip"
  | "stone"
  | "powder"
  | "ember"
  | "spark"
  | "collapse"
  | "mark"
  | "scar"
  | "smoke"
  | "trace"
  | "shadow";
function particle() {
  return {
    kind: "chip" as Kind,
    nearby: [] as Support[],
    surface: new THREE.Vector3(),
    stain: 0,
    primary: false,
    pattern: 0,
    room: undefined as ShotgunRoom | undefined,
    bounces: 0,
    hard: false,
    age: 0,
    angle: 0,
    life: 0,
    start: new THREE.Vector3(),
    speed: new THREE.Vector3(),
    size: 0,
    color: 0,
  };
}

// The six pooled cases share a scuffed paper wrap and tarnished brass fittings.
export class ShotgunBlastVfx {
  readonly root = new THREE.Group();
  private readonly grit = pool("Shotgun fragments", 256, 0.96, new THREE.OctahedronGeometry(0.68));
  private readonly haze = pool(
    "Shotgun smoke",
    112,
    0.32,
    new THREE.PlaneGeometry(),
    plumeMap("smoke", true),
  );
  private readonly shards = pool("Shotgun debris", 256, 1, new THREE.IcosahedronGeometry(0.59, 0));
  private readonly viewer = new THREE.Vector3();

  private readonly stains = pool(
    "Shotgun stone scars",
    256,
    0.91,
    new THREE.PlaneGeometry(),
    plumeMap("scar", true),
  );
  private readonly shadows = pool(
    "Shotgun cast shadows",
    32,
    0.85,
    new THREE.PlaneGeometry(),
    plumeMap("shadow"),
  );
  private readonly fluid = pool(
    "Thrown droplets",
    480,
    1,
    new THREE.IcosahedronGeometry(0.56, 0),
    null,
    true,
  );
  private readonly splashes = new ImpactStains();
  private readonly flight = new Flight();
  private readonly contactVelocity = new THREE.Vector3();
  private readonly impactAxis = new THREE.Vector3();
  private readonly wound = new THREE.Vector3();

  fluidImpact(
    kind: EnemyKind,
    point: Point,
    direction: Point,
    force: number,
    amount: number,
    room: ShotgunRoom,
    reduced: boolean,
  ) {
    if (amount <= 0) return;
    const start = this.wound.copy(point);
    start.y = (room.floor ?? 0) + THREE.MathUtils.clamp(start.y, 0.12, room.height - 0.14);
    this.root.visible = true;
    this.spray(
      start,
      this.impactAxis.copy(direction).normalize(),
      room,
      media.indexOf(tissueFor(kind, room)),
      reduced ? 4 : THREE.MathUtils.clamp(Math.round(amount * 83), 1, 132),
      THREE.MathUtils.clamp(force, 0.15, 3),
    );
  }

  strike(
    kind: EnemyKind,
    point: Point,
    dx: number,
    dz: number,
    room: ShotgunRoom,
    reduced: boolean,
    light = false,
  ) {
    const start = this.wound.copy(point);
    start.y = (room.floor ?? 0) + Math.max(0.12, Math.min(room.height - 0.14, start.y));
    const dir = this.impactAxis.set(dx, 0.24, dz).normalize();
    this.root.visible = true;
    this.spray(
      start,
      dir,
      room,
      media.indexOf(tissueFor(kind, room)),
      reduced ? 5 : light ? 16 : 78,
    );
  }

  private readonly spillDir = new THREE.Vector3();
  private readonly splashPoint = new THREE.Vector3();
  private torch = 0;
  // The core leaves on contact. Stagger the trailing fans of a crowd
  // so they do not all trace their paths on the same simulation step.
  private readonly jets = Array.from({ length: 32 }, () => ({
    at: new THREE.Vector3(),
    axis: new THREE.Vector3(),
    room: undefined as ShotgunRoom | undefined,
    kind: 0,
    count: 0,
    impulse: 0,
    emitted: 0,
    duration: 0,
    time: 0,
  }));
  private nextJet = 0;
  private readonly spray = (
    at: THREE.Vector3,
    axis: THREE.Vector3,
    room: ShotgunRoom,
    kind: number,
    count: number,
    impulse = 1,
    crowdIndex = 0,
  ) => {
    const first = count < 24 ? count : crowdIndex ? 7 : Math.min(17, Math.ceil(count * 0.28));
    if (first < count) {
      const jet = this.jets[this.nextJet++ % this.jets.length]!;
      jet.at.copy(at);
      jet.axis.copy(axis);
      jet.room = room;
      jet.kind = kind;
      jet.count = count;
      jet.impulse = impulse;
      jet.time = 0;
      jet.emitted = first;
      jet.duration = crowdIndex ? 0.13 + 0.012 * (crowdIndex % 5) : 0.09;
    }
    this.eject(at, axis, room, kind, count, impulse, 0, first);
  };
  private eject(
    at: THREE.Vector3,
    axis: THREE.Vector3,
    room: ShotgunRoom,
    kind: number,
    count: number,
    impulse: number,
    first: number,
    until: number,
  ) {
    const stuff = media[kind]!;
    const impact = count <= 4,
      slab = room.floor ?? 0;
    const dir = this.spillDir;
    const length = Math.hypot(axis.x, axis.z) || 1;
    const x = axis.x / length,
      z = axis.x || axis.z ? axis.z / length : 1;

    const burst = count >= 18;
    if (burst && first === 0 && stuff !== oil) {
      for (let i = 0; i < Math.min(14, until, count / 5); i++) {
        const fan = (this.random() - 0.5) * 7;
        dir.set(2 * x - fan * z, (this.random() - 0.32) * 5, 2 * z + fan * x);
        this.emit(
          "mist",
          at,
          dir,
          0.26 + this.random() * 0.58,
          stuff.mist,
          0.29 + this.random() * 0.36,
          this.random() * 0.087,
        );
      }
    }
    for (let i = first; i < until; i++) {
      const jet = burst && i % 6 === 0;
      const rope = !impact && i % 4 === 0;
      const viscous = stuff === slime || stuff === sap || stuff === oil;
      const heavy = !impact && i % 5 === 1;
      const fan = jet
        ? (this.random() - 0.5) * (i === 0 ? 0.96 : 5.4)
        : rope
          ? (i % 8 ? -1 : 1) * (1 + this.random() * 3.5)
          : (this.random() - 0.5) * (impact || heavy ? 3 : 8);
      const force = jet
        ? 11 + 5 * this.random()
        : (impact || heavy ? 0.5 + this.random() * 2.2 : 3.6 + this.random() * 8.4) *
          (viscous ? 0.58 : 1);
      // The forward core follows the bore. The peripheral spray lifts
      // above low creatures and falls back through the cone.
      const lift = jet
        ? (i === 0 ? 1.23 : 1.1 + this.random() * 6.9) + THREE.MathUtils.clamp(axis.y, -1, 1) * 2
        : (this.random() - 0.33) * (impact ? 2 : heavy ? 1.1 : 6) +
          THREE.MathUtils.clamp(axis.y, -1, 1) * 1.5;
      dir.set(x * force - z * fan, lift, z * force + x * fan).multiplyScalar(impulse);
      const thick =
        (rope || heavy ? 0.112 : 0.047) * (0.68 + this.random() * 0.72) * (viscous ? 1.42 : 1);
      const color =
        i === 0 || (i % 3 === 0 && i % 4 !== 2) || i % 5 === 1 ? stuff.bright : stuff.dark;
      if ((stuff === dust && i % 3 === 1) || (stuff === sap && i % 4 === 3)) {
        this.stoneChip(at, dir, thick, i % 2 ? stuff.bone : color, 0, room);
        continue;
      }
      if ((stuff === spirit || stuff === cinder) && i % 3 === 1) {
        this.emit(
          stuff === spirit ? "smoke" : "ember",
          at,
          dir,
          stuff === spirit ? 0.29 : 0.008,
          color,
          0.26 + this.random() * 0.28,
        );
        continue;
      }
      const vy = dir.y;
      const ceiling = vy * vy - 36 * (slab + room.height - at.y);
      const roof = vy > 0 && ceiling >= 0 ? (vy - Math.sqrt(ceiling)) / 18 : Infinity;
      const floorTime = (vy + Math.sqrt(vy * vy + 36 * Math.max(0.002, at.y - slab))) / 18;
      const duration = Math.min(roof, floorTime);
      const speed = Math.hypot(dir.x, dir.z) || 1;
      const direction = this.surfaceDir.set(dir.x / speed, 0, dir.z / speed);
      const hit = shotSurface(room, at, direction, duration * speed, normal);
      const end = Math.min(duration, hit / speed);
      if (!Number.isFinite(hit)) normal.set(0, roof < floorTime ? -1 : 1, 0);
      const size =
        (impact ? 0.052 : jet ? (i === 0 ? 0.37 : 0.091) : heavy ? 0.155 : rope ? 0.083 : 0.039) *
        (0.63 + this.random() * 0.74) *
        (viscous ? 1.18 : 1);
      // The three beads on a thread follow the same path at offset times.
      let path: Support[] | undefined;
      for (let tail = 0; tail < (rope ? 3 : 1); tail++) {
        const bit = this.emit(
          "drop",
          at,
          dir,
          thick * (tail === 0 ? 1 : tail === 1 ? 0.67 : 0.44),
          tail ? stuff.dark : color,
          Math.max(end, 0.0001),
          tail * 0.031,
        );
        bit.room = room;
        bit.surface.copy(normal);
        // The thread shares a footprint. Mist and the smallest secondary
        // particles join that print instead of competing with later kills.
        bit.primary = i === 0 && !impact;
        bit.stain =
          tail || (impact ? count === 1 || i !== 0 : !bit.primary && !jet && !heavy && i % 11 !== 0)
            ? 0
            : size;
        bit.pattern = this.random();
        bit.hard = stuff === dust || stuff === oil || stuff === cinder;
        if (path) {
          bit.nearby.length = 0;
          for (const surface of path) bit.nearby.push(surface);
        } else {
          this.flight.candidates(room, at, dir, end, bit.nearby);
          path = bit.nearby;
        }
      }
    }
  }

  private fallDrop(bit: ReturnType<typeof particle>, dt: number) {
    if (!bit.nearby.length && bit.age < bit.life) return;
    const room = bit.room!;
    const end = Math.min(bit.life, bit.age);
    const flight = this.flight;
    flight.first(room, bit.start, bit.speed, Math.max(0, bit.age - dt), end, 9, bit.nearby);
    if (!flight.support && bit.age < bit.life) return;
    bit.life = flight.time;
    if (!bit.stain) return;
    const spot = this.splashPoint.copy(bit.start).addScaledVector(bit.speed, bit.life);
    spot.y -= 9 * bit.life * bit.life;
    const velocity = this.contactVelocity.copy(bit.speed);
    velocity.y -= 18 * bit.life;
    const hitNormal = flight.support ? flight.normal : bit.surface;
    if (bit.stain > 0.23 && this.quiet <= 0) {
      const hit = this.contact;
      hit.position.copy(spot);
      hit.hard = bit.hard;
      hit.wall = hitNormal.y < 0.5;
      hit.wood = !!flight.support?.wood;
      this.pending = true;
      this.quiet = 0.18;
    }
    this.splashes.land(
      room,
      spot,
      hitNormal,
      velocity,
      bit.stain * (0.91 + Math.min(0.32, bit.life * 0.67)),
      bit.color,
      0,
      bit.pattern,
      flight,
      bit.primary,
    );
  }
  private readonly contact = {
    position: new THREE.Vector3(),
    hard: false,
    wall: false,
    wood: false,
  };
  private quiet = 0;
  private pending = false;
  takeContact() {
    if (!this.pending) return;
    this.pending = false;
    return this.contact;
  }
  backsplash?: typeof blood;
  private readonly pools = [
    this.fluid,
    this.grit,
    this.haze,
    this.stains,
    this.shadows,
    this.shards,
  ];
  private readonly pieces = Array.from({ length: 1280 }, particle);
  private readonly directions: ShotgunVec3[] = Array.from(
    { length: Math.max(SHOTGUN_PELLET_COUNT, FIRE_SHELL_PELLET_COUNT) },
    () => new THREE.Vector3(),
  );
  private readonly shell = cartridge(true);
  private readonly shellSlots = Array.from({ length: 6 }, (_, i) => {
    const hull = i === 0 ? this.shell : this.shell.clone();
    this.root.add(hull);
    return {
      hull,
      age: 10,
      velocity: new THREE.Vector3(),
      floor: 0,
      bounces: 0,
    };
  });
  private readonly fireShell = cartridge(true, "fire");
  private readonly fireShellSlots = Array.from({ length: 6 }, (_, i) => {
    const hull = i === 0 ? this.fireShell : this.fireShell.clone();
    this.root.add(hull);
    return {
      hull,
      age: 10,
      velocity: new THREE.Vector3(),
      floor: 0,
      bounces: 0,
    };
  });
  private cursor = 0;
  private nextShell = 0;
  private nextFireShell = 0;
  private lastFireBlast = false;
  moving = false;
  private elapsed = 10;
  private fragmentFlashPending = false;
  private reduced = false;
  private warm = false;
  private disposed = false;
  private readonly disposer = new ThreeResourceDisposer();

  private readonly silhouettes?: FlashShadows;
  private readonly columns = new FlashShadows();
  private readonly fragments?: ShotgunFragments;
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly outward = new THREE.Vector3();
  private readonly mouth = new THREE.Vector3();
  private readonly surfaceDir = new THREE.Vector3();

  private readonly axis = new THREE.Vector3();
  private readonly light = new THREE.Color(0, 0, 0);
  constructor(
    atlas?: THREE.Texture,
    private readonly grid?: Pick<LocalLightGrid, "sampleAir">,
  ) {
    this.grit.material.toneMapped = false;
    this.grit.material.blending = THREE.AdditiveBlending;
    // The wall itself has a -1.5 / -2 bias. Keep the same plane at every angle.
    const material = this.stains.material;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -4;
    this.root.add(this.columns.mesh);
    if (atlas) {
      this.fragments = new ShotgunFragments(atlas, this.spray);
      this.silhouettes = new FlashShadows(atlas);
      this.root.add(this.fragments.mesh, this.silhouettes.mesh);
    }
    const geometry = this.shards.geometry;
    const n = geometry.getAttribute("normal"),
      shading = [];
    for (let i = 0; i < n.count; i++) {
      const k = 0.31 + 0.2 * n.getY(i) + 0.09 * n.getX(i);
      shading.push(k, k, k);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(shading, 3));
    this.shards.material.vertexColors = true;
    this.root.name = "Shotgun blast field";
    this.root.add(...this.pools, this.splashes.mesh);
    this.root.visible = false;
  }
  // Continue the reflected part of the same pulse at the wound. Its
  // world position stays fixed through recoil and while turning away.
  readonly bounce = { point: new THREE.Vector3(), gain: 0 };
  private bounceActive = false;
  get flash() {
    return this.elapsed < 0.083;
  }
  // This is the same pulse used by the rig and the local light grid at integration.
  get illumination() {
    const pulse = 1 - THREE.MathUtils.smoothstep(this.elapsed, 0.012, 0.066);
    const boost = this.lastFireBlast ? 1.28 : 1;
    return (
      boost *
      (this.reduced
        ? 0.14 * pulse
        : Math.max(pulse, 0.17 * (1 - THREE.MathUtils.smoothstep(this.elapsed, 0.09, 0.3))))
    );
  }
  private emit(
    kind: Kind,
    p: Point,
    dir: Point,
    size: number,
    color: number,
    life: number,
    delay = 0,
  ) {
    this.moving = true;
    const bit = this.pieces[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.pieces.length;
    bit.kind = kind;
    bit.angle = this.cursor * 2.4;
    bit.start.copy(p);
    bit.speed.copy(dir);
    bit.size = size;
    bit.color = color;
    bit.age = -delay;
    bit.life = life;
    return bit;
  }

  readonly contacts = new ContactDust(this.emit.bind(this));

  private stoneChip(
    p: Point,
    speed: Point,
    size: number,
    color: number,
    delay: number,
    room: ShotgunRoom,
  ) {
    const bit = this.emit("stone", p, speed, size, color, 2.7 + this.random() * 1.42, delay);
    bit.room = room;
    bit.bounces = 0;
    bit.start.y = Math.max((room.floor ?? 0) + size * 0.47, bit.start.y);
  }

  private breakStone(
    p: Point,
    n: Point,
    room: ShotgunRoom,
    delay: number,
    force: number,
    reduced: boolean,
  ) {
    const v = this.velocity;
    const at = this.seedPoint.copy(p).addScaledVector(n, 0.026);
    const angle = this.random() * Math.PI * 2;
    const count = reduced ? 1 : force > 0.9 ? 4 : 2;
    for (let j = 0; j < count; j++) {
      const a = angle + j * 2.4,
        spread = 0.5 + this.random() * 1.8;
      const size = (j ? 0.014 : 0.034) + this.random() * 0.021;
      // Spread around both tangents, including a hit on an east/west wall.
      const radial = Math.cos(a) * spread;
      const lateral = Math.sin(a) * spread;
      v.set(radial, lateral + 0.63, n.x ? radial : lateral);
      v.addScaledVector(n, 1.15 + 1.77 * this.random() - v.dot(n));
      v.multiplyScalar((reduced ? 0.34 : 1) * force * (1.18 - 6 * size));
      this.stoneChip(at, v, size, j % 2 ? 0xbeb19b : 0x917e6a, delay, room);
    }
    // One small dust front expands out of the hole, then loses momentum.
    v.set(Math.cos(angle) * 0.38, 0.39, Math.sin(angle) * 0.38).addScaledVector(n, 1.03);
    this.emit(
      "powder",
      at,
      v,
      (reduced ? 0.28 : 0.65) * (0.72 + this.random() * 0.46),
      0xcabca7,
      0.35 + this.random() * 0.23,
      delay,
    );
  }

  bodyImpact(p: Point, nx: number, nz: number, room: ShotgunRoom, reduced: boolean) {
    position.copy(p);
    position.y += room.floor ?? 0;
    if (nx || nz) {
      const dir = this.surfaceDir.set(-nx, 0, -nz).normalize();
      const distance = shotSurface(room, position, dir, 0.85, normal);
      if (!Number.isFinite(distance)) return;
      position.addScaledVector(dir, distance);
    } else {
      normal.set(0, 1, 0);
      position.y = room.floor ?? 0;
    }
    this.breakStone(position, normal, room, 0, 0.71, reduced);
    this.root.visible = true;
  }

  /** Throw grit out from the planted toe. Reuse the prepared dust and chip batches. */
  footfall(
    eye: Point,
    yaw: number,
    floor: string,
    side: number,
    slab: number,
    force: number,
    from: Point,
  ) {
    const x = Math.cos(yaw),
      z = -Math.sin(yaw);
    const wet = floor === "water";
    const color =
      wet || floor === "ice"
        ? 0xaed6e1
        : floor === "moss"
          ? 0x85815c
          : floor === "metal"
            ? 0xbda490
            : 0xc7a681;
    const dx = eye.x - from.x;
    const dz = eye.z - from.z;
    const step = 0.29 / Math.max(0.001, Math.hypot(dx, dz));
    position.set(
      eye.x + side * x * 0.18 + dx * step,
      slab + 0.06,
      eye.z + side * z * 0.18 + dz * step,
    );
    if (!wet) {
      normal.set(x * side * 0.9 + z * 0.7, 0.5, z * side * 0.9 - x * 0.7);
      this.emit("dust", position, normal, (floor === "sand" ? 0.44 : 0.31) * force, color, 0.32);
    }
    for (let i = 0; i < (wet ? 8 : 3); i++) {
      const lateral = side * (0.35 + Math.random() * 1.9);
      const forward = Math.random() * 3.4;
      normal.set(
        x * lateral + z * forward,
        (wet ? 1.7 : 0.5) + Math.random(),
        z * lateral - x * forward,
      );
      this.emit("chip", position, normal, (wet ? 0.033 : 0.016) * force, color, wet ? 0.34 : 0.18);
    }
    this.root.visible = true;
  }

  /** A delayed inward snap at the victim, independent of frozen tissue and muzzle light. */
  confirm(impacts: readonly ShotgunImpact[], streak: number, room?: ShotgunRoom) {
    const count = Math.min(4, impacts.length);
    for (let j = 0; j < count; j++) {
      const at = impacts[j]!;
      // A pellet can kill behind a prop. Draw the confirmation on the visible
      // side of that surface, preserving the victim's projected size.
      const ray = this.outward.copy(at).sub(this.viewer);
      const depth = ray.length();
      ray.normalize();
      const hit = room ? shotScenery(room, this.viewer, ray, depth, normal) : depth;
      const front = Math.max(0.18, hit - 0.24);
      position.copy(this.viewer).addScaledVector(ray, front);
      const perspective = front / Math.max(2.6, depth);
      const size = perspective * Math.min(1.36, Math.max(0.74, (at.actor?.scaleY ?? 1) * 0.68));
      const rays = 9 + streak * 3;
      for (let i = 0; i < rays; i++) {
        const a = i * 2.4 + Math.sin(i * 11) * 0.12;
        const radius = size * (0.48 + (i % 3) * 0.095 + streak * 0.08);
        normal.copy(this.right).multiplyScalar(Math.cos(a) * radius);
        normal.y += Math.sin(a) * radius;
        this.emit(
          "collapse",
          position,
          normal,
          0.033 * size * (0.75 + 0.14 * (i % 5)),
          0xffcb66,
          0.23,
          0.09 + (i % 3) * 0.018,
        );
        normal.multiplyScalar(2.9);
        normal.y += 0.96 * perspective;
        this.emit("spark", position, normal, 0.019 * size, i % 3 ? 0xff9523 : 0xffefaa, 0.41, 0.29);
      }
      if (streak > 1) {
        // A second, taller fan rises out of the first burst.
        for (let i = -5; i <= 5; i++) {
          normal.copy(this.right).multiplyScalar(i * 0.58 * perspective);
          normal.y = (5.9 - Math.abs(i) * 0.56 + Math.sin(7 * i)) * perspective;
          this.emit(
            "spark",
            position,
            normal,
            0.04 * perspective,
            0xffbd4c,
            0.61,
            0.41 + (i + 5) * 0.008,
          );
        }
      }
    }
    this.root.visible = true;
  }

  gateBeat(at: Point, yaw: number, exit: boolean) {
    const x = Math.cos(yaw),
      z = -Math.sin(yaw);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 24; i++) {
        const f = i / 23;
        // Passage depth is projected behind the threshold. Cast from the
        // near face of the arch so the stair cannot hide the crossing sparks.
        const offset = side * (exit ? 0.36 + f * 0.16 : 0.95);
        const depth = exit ? -0.085 : -0.43;
        position.set(
          at.x + offset * x + depth * z,
          at.y + (exit ? 1.22 + 0.51 * f : 2.58),
          at.z + offset * z - depth * x,
        );
        const spread = -side * (0.15 + Math.random() * 1.38);
        if (exit) normal.set(x * spread * 0.42, 2.1 + f, z * spread * 0.42);
        else normal.set(x * spread - z * f, -f * 3.7, z * spread + x * f);
        this.emit(
          "spark",
          position,
          normal,
          exit ? 0.006 + 0.005 * f : 0.021 + 0.016 * f,
          i % 2 ? 0xffbc4a : 0xffedac,
          exit ? 0.29 : 0.56,
          exit ? f * 0.09 : 0,
        );
        if (!exit && i % 4 === 0) {
          this.emit("chip", position, normal, 0.046, 0x886645, 0.58);
          this.emit("dust", position, normal, 0.5, 0xb79467, 0.52);
        }
      }
    }
    this.root.visible = true;
  }

  private trailTime = 0;
  slideTrail(eye: Point, yaw: number, floor: string, dt: number, slab: number) {
    this.trailTime += dt;
    const water = floor === "water" || floor === "ice",
      metal = floor === "metal";
    const x = Math.cos(yaw),
      z = -Math.sin(yaw);
    while (this.trailTime >= 1 / 55) {
      this.trailTime -= 1 / 55;
      for (let i = 0; i < 6; i++) {
        const side = (i % 2 ? 1 : -1) * (0.34 + Math.random() * 0.34);
        const d = 1.04 + Math.random() * 0.58;
        position.set(eye.x + side * x + d * z, slab + 0.08, eye.z + side * z - d * x);
        normal.set(x * side * 4 + z * 4, 1 + Math.random() * (water ? 3 : 2), z * side * 4 - x * 4);
        if (!water && i < 2) {
          normal.y *= 0.85;
          this.emit(
            "dust",
            position,
            normal,
            0.45 + Math.random() * 0.24,
            floor === "moss" ? 0x919863 : 0xe1c094,
            0.32 + Math.random() * 0.15,
          );
        } else if (!water && (metal || i === 3))
          this.emit("ember", position, normal, 0.009, 0xffbd66, 0.22);
        else
          this.emit(
            "chip",
            position,
            normal,
            0.019 + Math.random() * 0.025,
            water ? 0xbcd4dc : 0xb1916d,
            0.26,
          );
      }
      this.root.visible = true;
    }
  }

  private readonly seedPoint = new THREE.Vector3();
  private readonly surface = { wood: false };
  private seed = 0;
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  // Reuse the warm smoke pool. The wick stays in world space as the hand falls.
  extinguish(wick: Point, reduced: boolean) {
    this.root.visible = true;
    for (let i = 0; i < (reduced ? 2 : 6); i++) {
      const phase = i * 1.7;
      this.velocity.set(0.14 * Math.sin(phase), 0.07 + 0.036 * i, 0.12 * Math.cos(phase));
      this.emit(
        "smoke",
        wick,
        this.velocity,
        0.13 + i * 0.016,
        0xf1e7d5,
        0.58 + i * 0.066,
        i * 0.059,
      );
    }
  }

  private puff(p: Point, count: number, radius: number, delay: number, color: number) {
    const v = this.velocity;
    for (let i = 0; i < count; i++) {
      v.set(this.random() - 0.5, this.random() * 0.7, this.random() - 0.5);
      this.emit(
        "dust",
        p,
        v,
        radius * (0.65 + this.random()),
        color,
        0.39 + 0.42 * this.random(),
        delay + 0.05 * this.random(),
      );
    }
  }
  private scatter(
    p: Point,
    axis: Point,
    count: number,
    force: number,
    delay: number,
    metal = true,
  ) {
    const v = this.velocity;
    for (let i = 0; i < (this.reduced ? count * 0.4 : count); i++) {
      const chip = metal && i % 5 === 0;
      v.set(this.random() - 0.5, this.random() - 0.28, this.random() - 0.5)
        .addScaledVector(axis, 0.57)
        .multiplyScalar(force * (0.6 + this.random()));
      // Hot filings skate across the struck face before falling away.
      if (metal) v.addScaledVector(axis, 0.44 + 1.65 * this.random() - v.dot(axis));
      this.emit(
        chip ? "chip" : "ember",
        this.seedPoint.copy(p).addScaledVector(v, metal ? 0 : 0.008 + this.random() * 0.051),
        v,
        chip
          ? 0.007 + this.random() * 0.009
          : metal
            ? 0.006 + this.random() * 0.009
            : 0.002 + 0.003 * this.random(),
        chip ? (i % 2 ? 0xb3a596 : 0x756359) : 0xffebae,
        chip ? 0.53 : (metal ? 0.24 : 0.105) + this.random() * 0.22,
        delay,
      );
    }
  }

  triggerBlast({ origin, eye, direction, impacts = [], room, seed, reduced, fireShell }: Blast) {
    this.elapsed = 0;
    this.lastFireBlast = !!fireShell;
    this.fragmentFlashPending = true;
    this.backsplash = undefined;
    this.bounceActive = !!impacts.length && !reduced;
    this.bounce.gain = 0;
    let nearest = Infinity;
    let closest = 3.95;
    this.reduced = !!reduced;

    this.viewer.copy(eye ?? origin);
    const forward = this.forward.copy(direction);
    const right = this.right.crossVectors(forward, Y).normalize();
    const shell = fireShell
      ? this.fireShellSlots[this.nextFireShell++ % this.fireShellSlots.length]!
      : this.shellSlots[this.nextShell++ % this.shellSlots.length]!;
    shell.age = -0.336;
    shell.hull.visible = false;
    shell.bounces = 0;
    shell.hull.position.copy(origin);
    shell.floor = (room?.floor ?? 0) + 0.009;
    // Clear the port, staying in the lower right of the view before falling.
    const spin = Math.sin(seed * 5.31);
    shell.velocity
      .copy(right)
      .multiplyScalar(1.29 + 0.19 * spin)
      .addScaledVector(forward, 1.05);
    shell.velocity.y = 2.04 - 0.25 * spin;
    this.seed = (seed * 65536) | 0;
    const v = this.velocity;
    const outward = this.outward;
    const mouth = this.mouth.copy(origin);
    if (room) {
      const distance = shotSurface(room, origin, direction, 1, normal);
      mouth.addScaledVector(forward, Math.min(0.15, distance * 0.5));
    }
    // One rolling plume. The leading edge travels faster and parts around the victim.
    this.axis.crossVectors(right, forward);
    const swirl = this.random() * 6.28;
    const smokeCount = reduced ? 3 : fireShell ? 12 : 9;
    for (let i = 0; i < smokeCount; i++) {
      const f = i / smokeCount;
      const phase = swirl + f * 5.7;
      v.copy(forward)
        .multiplyScalar(2 + f * (fireShell ? 16 : 14))
        .addScaledVector(
          right,
          (i % 2 ? 1 : -1) * (1.25 + f * (impacts.length ? 5.25 : fireShell ? 3.1 : 1.5)) +
            0.8 * Math.sin(phase),
        )
        .addScaledVector(this.axis, Math.cos(phase) * 0.75 + 0.92);
      this.emit(
        "smoke",
        mouth,
        v,
        0.27 + f * (fireShell ? 0.78 : 0.6),
        fireShell ? 0xc97b43 : 0x94877b,
        0.87 + this.random() * 0.65,
        0.005 * i,
      );
    }
    // Only hot sparks leave the muzzle. Stone chips belong at the impact.
    this.scatter(mouth, forward, fireShell ? 34 : 18, fireShell ? 10.6 : 8.2, 0, false);
    for (const bit of this.pieces) {
      if ((bit.kind !== "smoke" && bit.kind !== "dust") || bit.age <= 0 || bit.age >= bit.life)
        continue;
      v.subVectors(bit.start, mouth);
      if (v.lengthSq() < 16) bit.speed.addScaledVector(v, 2.2);
    }
    let bodies = 0;
    for (const impact of impacts) {
      outward.copy(impact).sub(origin);
      const d = outward.length(),
        close = d < 4.25;
      outward.normalize();
      if (this.bounceActive && d < nearest) {
        nearest = d;
        this.bounce.point
          .copy(impact)
          .addScaledVector(outward, -Math.min(d * 0.31, 0.48))
          .addScaledVector(right, 0.32);
        this.bounce.point.y = Math.min(
          (room?.floor ?? 0) + (room?.height ?? 4) - 0.14,
          impact.y + 0.64,
        );
      }
      if (++bodies > 10) break;
      const stuff = impact.kind ? tissueFor(impact.kind, room) : blood;
      if (!reduced && d < closest) {
        this.backsplash = stuff;
        closest = d;
      }
      const side = impacts.length === 1 ? 0.16 : bodies % 3 === 1 ? -1 : bodies % 3 === 2 ? 1 : 0.1;
      // The short radial burst comes from the impact itself, even on a far hit.
      if (!reduced && bodies <= 3 && stuff !== oil)
        this.puff(impact, 5, close ? 0.24 : 0.38, 0, stuff.bright);
      if (impact.actor && room) {
        const kind = media.indexOf(stuff);
        const lever = d * (forward.z * outward.x - forward.x * outward.z);
        const launch = this.impactAxis
          .copy(outward)
          .lerp(forward, 0.45)
          .addScaledVector(right, side * 0.245);
        this.fragments?.launch(
          impact.actor,
          impact,
          launch,
          room,
          d,
          bodies - 1,
          Math.sign(Math.abs(lever) > 0.03 ? lever : side),
          !!reduced,
          kind,
          stuff.bright,
        );
        this.spray(
          position.copy(impact),
          launch,
          room,
          kind,
          reduced ? 6 : bodies > 3 ? 36 : close ? 110 : d < 6 ? 87 : 63,
          close ? 1.17 : 1,
          impacts.length > 3 ? bodies : 0,
        );
        // The muzzle projects this actor's frame below. Adding a second
        // ground oval would cross the wall even after the body has gone.
        continue;
      }
      outward.y = 0;
      outward.normalize();
      position.copy(impact);
      position.y = (room?.floor ?? 0) + 0.025;
      this.emit("shadow", position, outward, Math.min(2.8, 7 / Math.max(1, d)), 0x100907, 0.108);
    }
    this.fragments?.update(0, this.illumination, this.torch);
    this.columns.begin();
    this.silhouettes?.begin();
    if (room?.props && !reduced) {
      const floor = room.floor ?? 0;
      for (const actor of room.props.enemyRuntime?.actors ?? []) {
        if (actor.defeated || actor.phaseVisibility < 0.2 || actor.spawnReveal < 0.3) continue;
        const p = actor.position;
        this.silhouettes?.project(
          room,
          mouth,
          p.x,
          p.y + floor,
          p.z,
          actor.baseScale.x,
          actor.baseScale.y,
          actor,
        );
      }
      for (const impact of impacts) {
        const a = impact.actor;
        if (a)
          this.silhouettes?.project(
            room,
            mouth,
            impact.x,
            impact.y,
            impact.z,
            a.baseScale.x,
            a.baseScale.y,
            a,
          );
      }
      for (const c of room.props.colliders) {
        const h = c.maxY ?? room.height;
        if (h < 1.7) continue;
        const w = c.maxX - c.minX,
          d = c.maxZ - c.minZ;
        if (Math.max(w, d) > room.tile || Math.min(w, d) < 0.23) continue;
        this.columns.project(
          room,
          mouth,
          (c.minX + c.maxX) * 0.5,
          floor + h * 0.5,
          (c.minZ + c.maxZ) * 0.5,
          Math.max(w, d),
          h,
        );
      }
    }
    this.columns.end();
    this.silhouettes?.end();
    if (room) {
      let spark = 0;
      const pelletCount = fireShell ? FIRE_SHELL_PELLET_COUNT : SHOTGUN_PELLET_COUNT;
      const coneHalfAngle = fireShell ? FIRE_SHELL_CONE_HALF_ANGLE : SHOTGUN_CONE_HALF_ANGLE;
      const blastRange = fireShell ? FIRE_SHELL_RANGE : SHOTGUN_RANGE;
      for (const dir of fillShotgunPelletDirections(
        direction,
        seed,
        this.directions,
        pelletCount,
        coneHalfAngle,
      )) {
        const boundary = shotSurface(room, origin, dir, blastRange, normal);
        const distance = shotScenery(room, origin, dir, boundary, normal, this.surface);

        const wood = this.surface.wood;

        const metal = !wood && room.metal;
        const travel = Math.min(distance, blastRange);
        const delay = (SHOTGUN_PELLET_TRAVEL_SECONDS * travel) / blastRange;
        v.copy(dir).multiplyScalar(blastRange / SHOTGUN_PELLET_TRAVEL_SECONDS);
        this.emit(
          "trace",
          origin,
          v,
          fireShell ? 0.0024 : 0.0016,
          fireShell ? 0xff8222 : 0xffbb72,
          delay,
        );
        if (!Number.isFinite(distance)) continue;
        position.copy(origin).addScaledVector(dir, distance);
        const near = distance < 3;
        if (fireShell && !reduced) {
          this.scatter(position, normal, 4, 4.4, delay, false);
        }
        if (!wood && !metal) {
          if (distance === boundary) {
            if (normal.y < 0) position.y -= CEILING_INSET;
            const size = scarSize(room, position, normal, 0.117 + this.random() * 0.093);
            if (size > 0.008)
              this.emit("scar", position, normal, size, 0xffffff, 6 + this.random() * 2, delay);
          }
          this.breakStone(position, normal, room, delay, near ? 1.12 : 0.85, !!reduced);
          if (!reduced && (fireShell || spark++ % 4 === 0)) {
            v.copy(dir).reflect(normal).multiplyScalar(3.7).addScaledVector(normal, 0.65);
            this.emit(
              "ember",
              position,
              v,
              fireShell ? 0.0048 : 0.0034,
              fireShell ? 0xff9a30 : 0xffdb86,
              0.088 + this.random() * 0.059,
              delay,
            );
          }
          continue;
        }
        position.addScaledVector(normal, 0.012);
        this.emit(
          "mark",
          position,
          normal,
          0.059 + this.random() * 0.057,
          metal ? 0x211b1a : 0x231b19,
          6 + this.random() * 2,
          delay,
        );
        if (wood) {
          for (let j = 0; j < 9; j++) {
            v.set(this.random() - 0.5, this.random() - 0.35, this.random() - 0.5)
              .addScaledVector(normal, 0.6)
              .multiplyScalar(4.7);
            this.emit(
              "debris",
              position,
              v,
              0.065 + this.random() * 0.065,
              j % 3 ? 0xc68750 : 0xffcf89,
              0.36 + this.random() * 0.4,
              delay,
            );
          }
        } else this.scatter(position, normal, 19, 8, delay);
        this.puff(position, near ? 3 : 1, 0.3, delay, wood ? 0x93623c : 0x877462);
      }
    }
    if (room && !reduced) {
      // Loose grit follows the pressure wave along the ceiling, beyond the sight line.
      const ceiling = (room.floor ?? 0) + room.height - 0.06;
      const reach = Math.min(5.2, shotSurface(room, origin, forward, 5.2, normal));
      for (let i = 0; i < 14; i++) {
        const d = reach * (0.29 + 0.66 * this.random());
        position
          .copy(origin)
          .addScaledVector(forward, d)
          .addScaledVector(right, (this.random() - 0.5) * 1.45);
        position.y = ceiling;
        const delay = 0.056 + d * 0.031;
        v.set(0, -this.random(), 0).addScaledVector(forward, 0.55);
        this.stoneChip(position, v, 0.012 + this.random() * 0.014, 0x897964, delay, room);
        if (i % 3 === 0) this.emit("powder", position, v, 0.36, 0x998675, 0.46, delay);
      }
    }
    this.draw(0);
  }

  setWarmupVisible(on: boolean, p: Point) {
    this.fragments?.warmup(on);
    this.columns.warmup(on);
    this.splashes.warmup(on);
    this.silhouettes?.warmup(on);
    this.warm = on;
    this.root.visible = on;
    box.position.copy(p);
    box.scale.setScalar(0.1);
    box.updateMatrix();
    for (const m of this.pools) {
      m.count = on ? 1 : 0;
      m.setMatrixAt(0, box.matrix);
      m.instanceMatrix.needsUpdate = true;
    }
    const shell = this.shellSlots[0]!.hull;
    shell.visible = on;
    shell.position.copy(p);
    const fireShell = this.fireShellSlots[0]!.hull;
    fireShell.visible = on;
    fireShell.position.copy(p);
  }

  update(
    dt: number,
    viewer?: Point,
    frameDelta = dt,
    torch = 0,
    shellPort?: THREE.Object3D,
    camera?: THREE.PerspectiveCamera,
  ) {
    if (this.warm || !this.root.visible) return;
    this.quiet -= dt;
    if (!this.moving) {
      this.root.visible = this.splashes.update(dt);
      return;
    }
    this.splashes.view(camera);
    this.elapsed += frameDelta;
    this.bounce.gain = this.bounceActive
      ? 1 - THREE.MathUtils.smoothstep(this.elapsed, 0.14, 0.88)
      : 0;
    this.torch = torch;
    // The flash burns off in real time. Keep the victim and spray together during hit stop.
    const flash = this.fragmentFlashPending && this.elapsed < 0.05 ? this.illumination : 0;
    this.fragmentFlashPending = false;
    for (const jet of this.jets) {
      if (!jet.room) continue;
      jet.time += dt;
      const end =
        jet.time >= jet.duration ? jet.count : Math.floor((jet.time * jet.count) / jet.duration);
      if (end <= jet.emitted) continue;
      this.eject(jet.at, jet.axis, jet.room, jet.kind, jet.count, jet.impulse, jet.emitted, end);
      jet.emitted = end;
      if (end === jet.count) jet.room = undefined;
    }
    this.fragments?.update(dt, flash, torch);
    if (viewer) this.viewer.copy(viewer);
    for (const item of this.pieces) {
      if (item.age >= item.life) continue;
      item.age += item.kind === "drop" ? dt : frameDelta;
      if (item.kind === "drop" && item.age >= 0) this.fallDrop(item, dt);
      if (item.kind === "stone" && item.age > 0 && item.age < item.life && item.bounces < 3)
        fallStone(item, item.room!, Math.min(item.age, frameDelta));
    }
    for (const slots of [this.shellSlots, this.fireShellSlots]) {
      for (const s of slots) {
        if (s.age >= 4.5) continue;
        const step = Math.min(dt, Math.max(0, s.age + dt));
        s.age += dt;
        if (s.age < 0) continue;
        const { hull, velocity } = s;
        // Read the receiver pose when the action opens, after recoil.
        if (!hull.visible && shellPort) shellPort.getWorldPosition(hull.position);
        hull.visible = s.age < 4.5;
        if (s.bounces >= 3) continue;
        hull.rotation.set(s.age * 19, s.age * 7, s.age * 13);
        hull.position.addScaledVector(velocity, step);
        hull.position.y -= 4.905 * step * step;
        velocity.y -= 9.81 * step;
        if (hull.position.y <= s.floor) {
          hull.position.y = s.floor;
          velocity.multiplyScalar(0.53);
          velocity.y *= -0.73;
          if (++s.bounces === 3) hull.rotation.set(0, s.age * 7, Math.PI / 2);
        }
      }
    }
    this.draw(dt);
  }

  private draw(dt: number) {
    const illumination = this.illumination;
    this.silhouettes?.update(illumination);
    this.columns.update(illumination);
    for (const m of this.pools) m.count = 0;
    for (const bit of this.pieces) {
      const { age: t, life, kind, speed, size } = bit;
      if (t < 0 || t >= life) continue;
      const f = t / life;
      const mesh =
        kind === "drop"
          ? this.fluid
          : kind === "stone" || kind === "chip" || kind === "debris"
            ? this.shards
            : kind === "mark" || kind === "scar"
              ? this.stains
              : kind === "mist" || kind === "smoke" || kind === "dust" || kind === "powder"
                ? this.haze
                : kind === "shadow"
                  ? this.shadows
                  : this.grit;
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      box.position.copy(bit.start);
      const aligned = kind === "drop" || mesh === this.grit;
      if (!aligned) box.rotation.set(0, 0, 0);
      switch (kind) {
        case "collapse":
          box.position.addScaledVector(speed, 1 - f * f);
          position.copy(bit.start).addScaledVector(speed, 2);
          box.scale.set(size, size, size * (3 + 8 * f));
          break;
        case "spark":
          box.position.addScaledVector(speed, t);
          box.position.y -= 4.905 * t * t;
          position.copy(box.position).add(speed);
          position.y -= 9.81 * t;
          box.scale.set(size * (1 - f), size * (1 - f), size * 7 * (1 - f));
          break;
        case "shadow":
          box.position.addScaledVector(speed, size * 0.54);
          box.rotation.set(-Math.PI / 2, Math.atan2(speed.x, speed.z), 0, "YXZ");
          box.scale.set(1.13, size * 1.74 * (1 - f * f), 1);
          break;
        case "drop": {
          box.position.addScaledVector(speed, t);
          box.position.y -= 9 * t * t;
          position.copy(box.position).add(speed);
          position.y -= 18 * t;
          const radius = size * (1 - 0.54 * f);
          box.scale.set(
            radius,
            radius,
            Math.min(size > 0.05 ? 0.39 : 0.12, radius + speed.length() * Math.min(0.026, t)) *
              (1 - 0.81 * f),
          );
          break;
        }
        case "scar":
        case "mark": {
          const width = size * Math.min(1, (1 - f) * 5);
          box.quaternion.setFromUnitVectors(UP, speed);
          box.rotateZ(speed.y ? bit.angle : Math.sin(bit.angle) * 0.62);
          box.scale.set(width, width, 1);
          break;
        }
        case "stone": {
          const r = size * (1 - THREE.MathUtils.smoothstep(f, 0.86, 1));
          const slab = bit.room!.floor ?? 0;
          const gap = box.position.y - slab;
          // Ground the last hop with a short contact shadow from the existing pool.
          if (gap < 0.12 && this.shadows.count < 22) {
            const spread = r * (2.1 - 12 * gap);
            box.position.y = slab + 0.0004;
            box.rotation.set(-Math.PI / 2, bit.angle * 0.71, 0, "YXZ");
            box.scale.set(spread, spread * 0.68, 1);
            box.updateMatrix();
            this.shadows.setMatrixAt(this.shadows.count, box.matrix);
            this.shadows.setColorAt(this.shadows.count++, tint.setHex(0x100e0c));
            box.position.y = slab + gap;
          }
          const turn = bit.bounces === 3 ? 0 : bit.angle;
          box.rotation.set(turn, bit.angle * 0.71, turn * 0.46);
          box.scale.set(r * 1.27, r * 0.49, r * 0.81);
          break;
        }
        case "mist": {
          const travel = 0.14 * (1 - Math.exp(-10 * t));
          box.position.addScaledVector(speed, travel);
          box.position.y -= t * t * 0.86;
          box.lookAt(this.viewer);
          box.rotateZ(bit.angle + t * 1.3);
          const w =
            size *
            (0.32 + Math.sin(f * 2.7)) *
            (1 - THREE.MathUtils.smoothstep(f, 0.47, 1)) *
            THREE.MathUtils.smoothstep(box.position.distanceTo(this.viewer), 0.42, 1.35);
          box.scale.set(w * 1.66, w, 1);
          break;
        }
        case "powder": {
          const drag = 0.21 * (1 - Math.exp(-7 * t));
          box.position.addScaledVector(speed, drag);
          box.position.y += t * (0.24 - 0.43 * t);
          box.lookAt(this.viewer);
          box.rotateZ(bit.angle + t * 0.63);
          const r =
            size *
            (0.21 + 4.3 * drag) *
            (1 - THREE.MathUtils.smoothstep(f, 0.54, 1)) *
            THREE.MathUtils.smoothstep(box.position.distanceTo(this.viewer), 0.23, 0.86);
          box.scale.set(r * 1.27, r, 1);
          break;
        }
        case "dust":
        case "smoke": {
          // Forward momentum drops rapidly, then the plume curls into the updraft.
          const phase = bit.angle + t * 3.8;
          box.position.addScaledVector(speed, (1 - Math.exp(-5 * t)) * 0.2);
          box.position.y += t * (kind === "dust" ? 0.22 : 0.39) + 0.045 * Math.cos(phase);
          box.position.x += Math.sin(phase) * 0.15 * f;
          box.position.z += Math.cos(phase) * 0.12 * f;
          box.lookAt(this.viewer);
          box.rotateZ(phase * 0.37);
          const r = size * (0.41 + 1.22 * Math.sin(Math.PI * f)) * (1 - f * f);
          if (kind === "smoke") {
            box.rotateZ(Math.sin(phase) * 0.34);
            const spread = r * (0.49 + 0.51 * THREE.MathUtils.smoothstep(t, 0.12, 0.44));
            box.scale.set(spread * 1.4, spread * 0.82, 1);
          } else {
            // Dust kicked up by the slide can cross the eye on the following dash.
            const radius =
              r * THREE.MathUtils.smoothstep(box.position.distanceTo(this.viewer), 0.46, 1.31);
            box.scale.set(radius, radius * 0.89, 1);
          }
          break;
        }
        case "trace":
          box.position.addScaledVector(speed, Math.max(0, t - 0.002));
          position.copy(box.position).add(speed);
          box.scale.set(size, size, Math.min(0.35, t * 135));
          break;
        default:
          box.position.addScaledVector(speed, t);
          box.position.y -= 4.905 * t * t;
          box.scale.setScalar(size * (1 - f * f));
          if (kind === "ember") {
            position.copy(box.position).add(speed);
            position.y -= 9.81 * t;
            box.scale.z =
              Math.min(0.15, speed.length() * (size > 0.005 ? 0.021 : 0.011)) * (1 - f * f);
          } else if (kind === "debris") {
            box.lookAt(position.copy(box.position).add(speed));
            box.rotateX(t * (9 + 4 * Math.sin(bit.angle)));
            box.scale.x *= 0.5;
            box.scale.y *= 0.38;
            box.scale.z *= 1.7;
          } else box.rotation.set(t * 17, size * 61, t * 11);
      }
      // Drops and grit face their target directly. Build the instance matrix
      // without updating a world transform or converting through Euler angles.
      if (aligned)
        box.matrix.lookAt(position, box.position, Y).scale(box.scale).setPosition(box.position);
      else box.updateMatrix();
      mesh.setMatrixAt(mesh.count, box.matrix);
      tint.set(bit.color);
      if (kind === "collapse" || kind === "spark")
        tint.multiplyScalar(kind === "collapse" ? 3 + f * 7 : 7 - 6 * f);
      if (kind === "ember")
        tint
          .setRGB(1, 0.76, 0.32)
          .lerp(hot, Math.min(1, 3 * f))
          .multiplyScalar((size > 0.005 ? 3.6 : 1) * (1 - f * f));
      if (kind === "mark" && bit.color === 0x211b1a && t < 0.48)
        tint.lerp(hot, (1 - THREE.MathUtils.smoothstep(t, 0.025, 0.48)) ** 2);
      if (kind === "debris") tint.multiplyScalar(1 + 2.6 * Math.exp(-t * 6));
      if (kind === "mist") tint.multiplyScalar(1.26 * (1 - f));
      if (kind === "drop") tint.multiplyScalar(1.4 + 0.7 * (1 - f));
      if (kind === "smoke")
        tint
          .lerp(fire, Math.min(1, illumination * 1.52 + this.torch * 0.32))
          .multiplyScalar(0.92 * (1 - f));
      if (kind === "powder" || kind === "dust" || kind === "stone" || kind === "scar") {
        const p = box.position;
        const inset = kind === "scar" ? 0.14 : 0;
        if (this.grid)
          this.grid.sampleAir(p.x + speed.x * inset, p.z + speed.z * inset, this.light);
        else this.light.setScalar(0);
        const bounce = 0.15 * Math.max(this.light.r, this.light.g, this.light.b);
        const base = (kind === "powder" || kind === "dust" ? 0.178 : 0.064) + bounce;
        this.light.addScalar(base).lerp(fire, illumination * 0.81);
        tint.multiply(this.light);
        if (kind === "powder") tint.multiplyScalar(1 - 0.76 * f);
      }
      mesh.setColorAt(mesh.count++, tint);
    }
    let active = this.elapsed < 4.85 || this.jets.some((jet) => jet.room);
    for (const mesh of this.pools)
      if (mesh.count) {
        markDrawnRange(mesh.instanceMatrix, mesh.count);
        markDrawnRange(mesh.instanceColor!, mesh.count);
        active = true;
      }
    this.moving = active;
    this.root.visible = this.splashes.update(dt) || active;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.pools) m.dispose();
    this.disposer.dispose(this.root);
  }
}
