import * as THREE from "three";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import { createSeededRandom } from "../core/random";

// The macro mask follows the active slab. The much finer pore pattern repeats
// independently of its albedo. Both are filtered in the distance.
const SIZE = 768;

function filtered(data: Uint8Array, size: number) {
  const texture = new THREE.DataTexture(data, size, size);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Periodic grit, with the slope of the same grains in tangent space. */
function gritTexture() {
  const n = 256;
  const rng = createSeededRandom("pitted paving");
  const heights = new Float32Array(n * n);
  const data = new Uint8ClampedArray(n * n * 4);
  for (let pitch = 64; pitch >= 1; pitch >>= 1) {
    const count = n / pitch;
    const samples = Float32Array.from({ length: count * count }, () => rng.next() - 0.5);
    for (let y = 0; y < n; y++) {
      const row = Math.floor(y / pitch) * count;
      const next = (row + count) % samples.length;
      const v = THREE.MathUtils.smoothstep(y % pitch, 0, pitch);
      for (let x = 0; x < n; x++) {
        const left = Math.floor(x / pitch);
        const right = (left + 1) % count;
        const u = THREE.MathUtils.smoothstep(x % pitch, 0, pitch);
        const top = THREE.MathUtils.lerp(samples[row + left]!, samples[row + right]!, u);
        const bottom = THREE.MathUtils.lerp(samples[next + left]!, samples[next + right]!, u);
        const i = y * n + x;
        heights[i] =
          heights[i]! + THREE.MathUtils.lerp(top, bottom, v) * (pitch >= 8 ? 0.32 : 0.18);
        if (pitch === 8) data[i * 4 + 3] = 128 + heights[i]! * 310;
      }
    }
  }
  for (let i = 0; i < heights.length; i++) {
    const x = i % n;
    data[i * 4] =
      128 + 145 * (heights[x ? i - 1 : i + n - 1]! - heights[x === n - 1 ? i + 1 - n : i + 1]!);
    data[i * 4 + 1] =
      128 +
      145 *
        (heights[(i + heights.length - n) % heights.length]! - heights[(i + n) % heights.length]!);
    data[i * 4 + 2] = 128 + heights[i]! * 380;
  }
  const texture = filtered(new Uint8Array(data.buffer), n);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class FloorWear {
  private readonly pixels = new Uint8Array(SIZE * SIZE * 4);
  readonly mask = filtered(this.pixels, SIZE);
  readonly grain = gritTexture();
  readonly scale = new THREE.Vector2();
  readonly threshold = new THREE.Color();
  readonly deposit = new THREE.Vector3(0.46, 0.36, 0.22);
  readonly finish = new THREE.Vector3(0.77, 0.5, 0.13);

  /** Bake once after furniture and traps settle. R holds occlusion, G traffic,
   * B water margins, A the transition to the shared corridor palette. */
  bake(d: DungeonData, runtime: ResidentFloorRuntime, tile: number) {
    const pixels = this.pixels;
    pixels.fill(0);
    const sx = SIZE / (d.width * tile),
      sz = SIZE / (d.height * tile);
    this.scale.set(sx / SIZE, sz / SIZE);
    const stamp = (channel: number, x: number, z: number, w: number, h: number, fade: number) => {
      const cx = SIZE / 2 + x * sx,
        cy = SIZE / 2 + z * sz;
      const rx = (w + fade) * sx,
        ry = (h + fade) * sz;
      const x0 = Math.max(0, Math.floor(cx - rx)),
        x1 = Math.min(SIZE, Math.ceil(cx + rx));
      const y0 = Math.max(0, Math.floor(cy - ry)),
        y1 = Math.min(SIZE, Math.ceil(cy + ry));
      for (let j = y0; j < y1; j++) {
        const dz = Math.max(0, Math.abs(j + 0.5 - cy) / sz - h);
        for (let i = x0; i < x1; i++) {
          const dx = Math.max(0, Math.abs(i + 0.5 - cx) / sx - w);
          const k = (j * SIZE + i) * 4 + channel;
          const distance = Math.sqrt(dx * dx + dz * dz);
          pixels[k] = Math.max(pixels[k]!, 255 * (1 - distance / fade));
        }
      }
    };
    const X = (c: GridCell) => (c.x + 0.5 - d.width / 2) * tile;
    const Z = (c: GridCell) => (c.y + 0.5 - d.height / 2) * tile;
    const half = tile * 0.5;
    for (let y = 0; y < d.height; y++) {
      for (let x = 0; x < d.width; x++) {
        if (d.grid[y]![x] !== FLOOR) continue;
        const px = X({ x, y }),
          pz = Z({ x, y });
        if (d.grid[y]![x - 1] !== FLOOR) stamp(0, px - half, pz, 0, half, 1.13);
        if (d.grid[y]![x + 1] !== FLOOR) stamp(0, px + half, pz, 0, half, 1.13);
        if (d.grid[y - 1]?.[x] !== FLOOR) stamp(0, px, pz - half, half, 0, 1.13);
        if (d.grid[y + 1]?.[x] !== FLOOR) stamp(0, px, pz + half, half, 0, 1.13);
      }
    }
    for (const room of d.rooms) {
      const x = (room.x + room.width / 2 - d.width / 2) * tile;
      const z = (room.y + room.height / 2 - d.height / 2) * tile;
      for (const sign of [-1, 1]) {
        stamp(3, x + sign * room.width * half, z, 0, room.height * half, 1.42);
        stamp(3, x, z + sign * room.height * half, room.width * half, 0, 1.42);
      }
    }
    function track(a: GridCell, b: GridCell) {
      const dx = X(b) - X(a),
        dz = Z(b) - Z(a);
      const count = Math.ceil(Math.hypot(dx, dz) / 0.48);
      for (let i = 0; i < count; i++) {
        const x = X(a) + (dx * i) / count,
          z = Z(a) + (dz * i) / count;
        stamp(1, x + 0.22 * Math.sin(z * 0.86), z + 0.21 * Math.sin(x * 0.69), 0, 0, 1.32);
      }
    }
    for (const route of d.topology?.routes ?? []) {
      for (let i = 1; i < route.length; i++) track(route[i - 1]!, route[i]!);
    }
    for (const doorway of d.topology?.doorways ?? []) {
      const room = d.rooms.find((r) => r.id === doorway.roomId);
      if (room) track(room.center, doorway.outside);
    }
    for (const box of runtime.colliders) {
      if ((box.minY ?? 0) > 0.24) continue;
      stamp(
        0,
        (box.minX + box.maxX) / 2,
        (box.minZ + box.maxZ) / 2,
        (box.maxX - box.minX) * 0.44,
        (box.maxZ - box.minZ) * 0.44,
        0.84,
      );
    }
    for (const chest of runtime.chests) {
      const p = chest.root.position;
      stamp(0, p.x, p.z, 0.38, 0.32, 0.68);
    }
    for (const { cell } of runtime.hazardTileSystem?.placements ?? [])
      stamp(0, X(cell), Z(cell), half * 0.66, half * 0.66, 0.63);
    for (const cell of d.decoration ?? [])
      if (cell.kind === "pool" || cell.kind === "lake")
        stamp(2, X(cell), Z(cell), half, half, 1.16);
    this.mask.needsUpdate = true;
  }

  dispose() {
    this.mask.dispose();
    this.grain.dispose();
  }
}

/** The same material response is built as nodes in TextureTreatment.tsl.ts. */
export const floorUniforms = /* glsl */ `
uniform sampler2D uFootprint, uGrain;
uniform vec2 uFloorScale;
uniform vec3 uDeposit, uFinish, uThreshold;
`;

export const floorFragment = /* glsl */ `
#include <map_fragment>
vec2 p = vBfWorldPos.xz;
vec4 field = texture2D(uFootprint, p * uFloorScale + .5);
vec4 grain = texture2D(uGrain, vec2(p.x,-p.y)*.47);
float stone = texture2D(uGrain, mat2(.11,.074,-.074,.11)*p).a;
float closeUp = 1.0 - smoothstep(2.6,9.5,vViewPosition.z);
float relief = .52;
#ifdef USE_AOMAP
  relief = texture2D(aoMap,vAoMapUv).r;
#endif
float grit = grain.b-.5;
float mottling = (stone-.5)*.71 + (grain.a-.5)*.48 + grit*.42;
float edge = smoothstep(.02,.89,field.r + mottling*.49);
float contact = smoothstep(.68,1.,field.r);
float worn = smoothstep(.03,.87,field.g + mottling*.62)*(1.-edge);
float crust = smoothstep(.23,.6,field.r*.46 + mottling + (.52-relief)*.51)*(1.-worn*.78);
float water = smoothstep(.37,.56,field.b*.66 - mottling + (.52-relief)*.41) * uFinish.y;
float pores = uFinish.x * (1.+crust*.44-worn*.36-water*.78) * closeUp;
vec3 tone = mix(vec3(1.),uThreshold/max(diffuse,vec3(.001)),smoothstep(.0,.78,field.a));
tone *= mix(vec3(1.),uDeposit,min(1.,crust*.88+edge*.47));
tone *= (.92 + .28*worn + .43*mottling + grit*pores*.92)
      * (1.-.47*edge) * (1.-.69*contact) * (1.-.26*water);
diffuseColor.rgb *= tone * (.38+.7*smoothstep(.17,.73,relief));
`;
