import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { getDungeonMaterialVariant } from "./MaterialLibrary";
import { normalizeGeometryForMerge } from "./MergeGeometryNormalize";

/**
 * Low-cost solids for the dungeon objects. Every edge has one flat chamfer that
 * catches the light, and texel density is the same on every part.
 */

/** Meters covered by one repeat of a model texture. */
export const OBJECT_TEXTURE_METERS = 1.15;

type Axis = "x" | "y" | "z";

export interface BevelBoxOptions {
  /** Horizontal scale at the bottom and top faces. */
  bottomScale?: number;
  topScale?: number;
  /** The texture grain (V) follows this axis. Default: the longest side. */
  grain?: Axis;
}

const AXES: readonly Axis[] = ["x", "y", "z"];

function component(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  index: number,
  axis: Axis,
): number {
  return axis === "x"
    ? attribute.getX(index)
    : axis === "y"
      ? attribute.getY(index)
      : attribute.getZ(index);
}

/** Repeatable offset, so two equal boards do not show the same knots. */
function sizeOffset(size: readonly number[], salt: number): number {
  const value = size[0]! * 12.9898 + size[1]! * 78.233 + size[2]! * 37.719 + salt;
  const wave = Math.sin(value) * 43_758.5453;
  return wave - Math.floor(wave);
}

/** Project UVs from the dominant normal at one texel density in meters. */
export function projectBoxUvs<T extends THREE.BufferGeometry>(
  geometry: T,
  grain: Axis,
  offset: readonly [number, number] = [0, 0],
  meters = OBJECT_TEXTURE_METERS,
): T {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = new Float32Array(position.count * 2);
  for (let index = 0; index < position.count; index += 1) {
    let facing: Axis = "x";
    let dominant = Math.abs(normal.getX(index));
    const y = Math.abs(normal.getY(index));
    if (y > dominant + 1e-4) {
      facing = "y";
      dominant = y;
    }
    if (Math.abs(normal.getZ(index)) > dominant + 1e-4) facing = "z";
    // Preserve XYZ order and use the second axis when the grain faces out.
    const first = facing === "x" ? "y" : "x";
    const second = facing === "z" ? "y" : "z";
    const along = grain === first ? first : second;
    const across = grain === first ? second : first;
    uv[index * 2] = component(position, index, across) / meters + offset[0];
    uv[index * 2 + 1] = component(position, index, along) / meters + offset[1];
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** Closed box with one flat chamfer per edge: 44 triangles, no shared normals. */
export function bevelBoxGeometry(
  size: readonly [number, number, number],
  bevel: number,
  { bottomScale = 1, topScale = 1, grain }: BevelBoxOptions = {},
): THREE.BufferGeometry {
  const half = size.map((value) => value / 2) as [number, number, number];
  const cut = Math.min(bevel, half[0] * 0.98, half[1] * 0.98, half[2] * 0.98);
  const inner = half.map((value) => value - cut) as [number, number, number];
  // Three vertices for each corner: one on each face that meets there.
  const corner = (sign: readonly number[], face: number): number[] =>
    [0, 1, 2].map((axis) => sign[axis]! * (axis === face ? half[axis]! : inner[axis]!));
  const positions: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], flip: boolean): void => {
    const order = flip ? [a, d, c, a, c, b] : [a, b, c, a, c, d];
    for (const point of order) positions.push(...point);
  };
  const signs = [-1, 1] as const;
  for (let face = 0; face < 3; face += 1) {
    const u = (face + 1) % 3;
    const v = (face + 2) % 3;
    for (const side of signs) {
      const at = (su: number, sv: number): number[] => {
        const sign = [0, 0, 0];
        sign[face] = side;
        sign[u] = su;
        sign[v] = sv;
        return corner(sign, face);
      };
      quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), side < 0);
    }
    // Chamfer along `face`, between the faces of `u` and `v`.
    for (const su of signs)
      for (const sv of signs) {
        const at = (along: number, owner: number): number[] => {
          const sign = [0, 0, 0];
          sign[face] = along;
          sign[u] = su;
          sign[v] = sv;
          return corner(sign, owner);
        };
        quad(at(-1, u), at(1, u), at(1, v), at(-1, v), su * sv > 0);
      }
  }
  for (const sx of signs)
    for (const sy of signs)
      for (const sz of signs) {
        const sign = [sx, sy, sz];
        const [a, b, c] = [corner(sign, 0), corner(sign, 1), corner(sign, 2)];
        positions.push(...a!, ...(sx * sy * sz > 0 ? [...b!, ...c!] : [...c!, ...b!]));
      }
  if (bottomScale !== 1 || topScale !== 1) {
    for (let index = 0; index < positions.length; index += 3) {
      const level = THREE.MathUtils.clamp(positions[index + 1]! / size[1] + 0.5, 0, 1);
      const scale = THREE.MathUtils.lerp(bottomScale, topScale, level);
      positions[index]! *= scale;
      positions[index + 2]! *= scale;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const longest = AXES[size.indexOf(Math.max(...size))]!;
  return projectBoxUvs(geometry, grain ?? longest, [sizeOffset(size, 1), sizeOffset(size, 7)]);
}

/** Forged stud. Reads as a round head at play distance for eight triangles. */
export function studGeometry(radius: number): THREE.BufferGeometry {
  return new THREE.OctahedronGeometry(radius * 1.08, 0);
}

export interface PlacedGeometry {
  geometry: THREE.BufferGeometry;
  position?: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: readonly [number, number, number];
}

/** Bake placed parts into one geometry and release the sources. */
export function mergePlaced(parts: readonly PlacedGeometry[]): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const baked = parts.map(({ geometry, position, rotation, scale }) => {
    quaternion.setFromEuler(new THREE.Euler(...(rotation ?? [0, 0, 0])));
    matrix.compose(
      new THREE.Vector3(...(position ?? [0, 0, 0])),
      quaternion,
      new THREE.Vector3(...(scale ?? [1, 1, 1])),
    );
    return normalizeGeometryForMerge(geometry, matrix);
  });
  const merged = mergeGeometries(baked, false);
  if (!merged) throw new Error("Object parts have incompatible geometry attributes.");
  for (const geometry of baked) geometry.dispose();
  for (const geometry of new Set(parts.map((part) => part.geometry))) geometry.dispose();
  return merged;
}

/** Long bone along Y: a thin shaft and two knuckles at each end. 42 triangles. */
export function createBoneGeometry(length: number, radius: number): THREE.BufferGeometry {
  const parts: PlacedGeometry[] = [
    { geometry: new THREE.CylinderGeometry(radius, radius * 0.86, length * 0.84, 5, 1, true) },
  ];
  for (const end of [-1, 1])
    for (const side of [-1, 1])
      parts.push({
        geometry: new THREE.OctahedronGeometry(radius * 1.75, 0),
        position: [side * radius * 0.95, end * (length / 2 - radius * 1.3), 0],
        rotation: [0, side * 0.5, side * end * -0.4],
        scale: [0.95, 1.05, 0.9],
      });
  return mergePlaced(parts);
}

/** Closed prism from a side profile in (depth, height), extruded along X and centered. */
export function profilePrism(
  points: readonly (readonly [number, number])[],
  width: number,
  bevel = 0,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = Math.max(0.001, width - bevel * 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: bevel > 0,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  // (z, y, x) -> world axes. A quarter turn keeps the winding.
  geometry.rotateY(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/** Curved flat bar in the YZ plane: points are the (depth, height) centerline. */
export function strapGeometry(
  points: readonly (readonly [number, number])[],
  thickness: number,
  width: number,
): THREE.BufferGeometry {
  const upper: [number, number][] = [];
  const lower: [number, number][] = [];
  points.forEach(([z, y], index) => {
    const before = points[Math.max(0, index - 1)]!;
    const after = points[Math.min(points.length - 1, index + 1)]!;
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]);
    const nz = (-(after[1] - before[1]) / length) * (thickness / 2);
    const ny = ((after[0] - before[0]) / length) * (thickness / 2);
    upper.push([z + nz, y + ny]);
    lower.unshift([z - nz, y - ny]);
  });
  return projectBoxUvs(profilePrism([...upper, ...lower], width), "y");
}

/**
 * Dressed stone that stands proud of a wall face: four corners in (x, y), a base
 * plane and a smaller front plane. The hidden back is open. Ten triangles.
 */
export function reliefBlockGeometry(
  corners: readonly (readonly [number, number])[],
  baseZ: number,
  frontZ: number,
  inset: number,
  meters = OBJECT_TEXTURE_METERS,
): THREE.BufferGeometry {
  const centerX = corners.reduce((sum, corner) => sum + corner[0], 0) / corners.length;
  const centerY = corners.reduce((sum, corner) => sum + corner[1], 0) / corners.length;
  const base = corners.map(([x, y]) => new THREE.Vector3(x, y, baseZ));
  const front = corners.map(([x, y]) => {
    const dx = centerX - x;
    const dy = centerY - y;
    const length = Math.max(Math.hypot(dx, dy), 1e-6);
    const pull = Math.min(inset * Math.SQRT2, length * 0.9) / length;
    return new THREE.Vector3(x + dx * pull, y + dy * pull, frontZ);
  });
  const center = new THREE.Vector3(centerX, centerY, baseZ);
  const positions: number[] = [];
  const edge = new THREE.Vector3();
  const other = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void => {
    edge.copy(b).sub(a);
    other.copy(d).sub(a);
    outward.copy(a).add(c).multiplyScalar(0.5).sub(center);
    const flip = edge.cross(other).dot(outward) < 0;
    for (const point of flip ? [a, d, c, a, c, b] : [a, b, c, a, c, d])
      positions.push(point.x, point.y, point.z);
  };
  quad(front[0]!, front[1]!, front[2]!, front[3]!);
  for (let index = 0; index < 4; index += 1) {
    const next = (index + 1) % 4;
    quad(base[index]!, base[next]!, front[next]!, front[index]!);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return projectBoxUvs(
    geometry,
    "y",
    [sizeOffset([centerX, centerY, 0], 3), sizeOffset([centerX, centerY, 0], 11)],
    meters,
  );
}

/** Shared material variant that also follows the biome tint of its base. */
export function objectMaterialVariant(
  base: THREE.MeshStandardMaterial,
  key: string,
  configure: (material: THREE.MeshStandardMaterial) => void,
): THREE.MeshStandardMaterial {
  return getDungeonMaterialVariant(base, `${key}:${base.color.getHexString()}`, configure);
}
