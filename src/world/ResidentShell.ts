import { floorDrift } from "./FloorWear";
import * as THREE from "three";
import { FLOOR, WALL } from "../dungeon/generateDungeon";
import { gridToWorld, groupBySpatialChunk } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { roomTheme } from "./RoomArtDirection";
import type { RoomSurfaceSet, SurfaceTheme } from "./RoomSurfaceMaterials";
import type { DungeonMaterials } from "./MaterialLibrary";

/** Only kept between building the shell and placing the wall fixtures on one floor. */
export class WallSoot {
  private readonly panels = new Map<string, { wear: Float32Array; index: number }>();

  private key(wall: GridCell, dx: number, dy: number): string {
    return `${wall.x},${wall.y},${dx},${dy}`;
  }

  register(face: WallFaceSeat, wear: Float32Array, instance: number): void {
    this.panels.set(this.key(face.cell, face.intoDx, face.intoDy), {
      wear,
      index: instance * 2 + 1,
    });
  }

  mark(wall: GridCell, floor: GridCell): void {
    const panel = this.panels.get(this.key(wall, floor.x - wall.x, floor.y - wall.y));
    if (panel) panel.wear[panel.index] = 1;
  }
}

interface ShellOptions {
  soot: WallSoot;
  mood: DungeonMoodId;
  tileSize: number;
  wallHeight: number;
  surfaceMaterials: Record<SurfaceTheme, RoomSurfaceSet>;
  stone: DungeonMaterials["stone"];
  add(batch: THREE.InstancedMesh, chunkKey: string): void;
}
/** Coplanar tile faces meet edge-to-edge; overlap causes z-fighting grid seams. */
export const DUNGEON_SURFACE_TILE_SCALE = 1;
export function dungeonFloorUvOffset(cell: GridCell): readonly [number, number] {
  // The floor's V axis runs against world +Z.
  return [cell.x, -cell.y] as const;
}

/** The floor and the submerged paving share this affine mapping per tile. */
export function floorProjection(cell: GridCell, mood: DungeonMoodId) {
  const [x, y] = dungeonFloorUvOffset(cell);
  const u = floorDrift(mood, y),
    v = floorDrift(mood, x);
  return [x + u, y + v, floorDrift(mood, y + 1) - u, floorDrift(mood, x + 1) - v] as const;
}

export function dungeonCeilingUvOffset(cell: GridCell): readonly [number, number] {
  return [cell.x, cell.y] as const;
}

export function dungeonWallUvOffset(
  cell: GridCell,
  intoDx: number,
  intoDy: number,
): readonly [number, number] {
  // Plane local +X flips on south/east-facing rotations.
  return [intoDy !== 0 ? cell.x * intoDy : cell.y * -intoDx, 0] as const;
}

export const CARDINAL_NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function wallWeathering(mood: DungeonMoodId) {
  return mood === "backrooms"
    ? -2
    : mood === "sunken"
      ? 3
      : mood === "fungal"
        ? 2
        : mood === "ancient" || mood === "verdant"
          ? 1
          : -1;
}

export function* buildResidentShell(
  options: ShellOptions,
  dungeon: DungeonData,
  floorCells: readonly GridCell[],
  wallCells: readonly GridCell[],
): Generator<void> {
  const floorFootprint = options.tileSize * DUNGEON_SURFACE_TILE_SCALE;
  const wallFaceWidth = options.tileSize * DUNGEON_SURFACE_TILE_SCALE;
  // The vertical sides of adjacent boxes can show through the depth-biased
  // deck as dotted lines. Keep just the walkable face at the same height.
  const floorTemplate = new THREE.PlaneGeometry(floorFootprint, floorFootprint)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.05, 0);
  // Plane faces +Z; rotate to face down (-Y) so players look at the textured underside.
  const flesh = options.mood === "inferno";
  const cuts = flesh ? 6 : 1;
  const ceilingTemplate = new THREE.PlaneGeometry(floorFootprint, floorFootprint, cuts, cuts);
  if (flesh) foldSkin(ceilingTemplate);
  const ceilingOrientation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.PI / 2, 0, 0),
  );
  const wallFaceTemplate = createWallFaceGeometry(
    wallFaceWidth,
    options.wallHeight,
    options.tileSize,
    options.mood,
  );

  // About 6.24 m of continuous masonry by 5.23 m. The full wall height
  // stays within one tile so runoff always follows the courses downward.
  const scale = 0.62;
  const wallPatina = wallWeathering(options.mood);
  const uv = wallFaceTemplate.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * 0.74);
  }

  // Clone only the base surface templates per theme (instance UV attrs differ).
  // makeInstance reuses scratch matrices so tile fills do not allocate per cell.
  // The floor is continuous. Descent uses the gate.
  for (const [theme, cells] of partitionCells(dungeon, floorCells)) {
    const floorSeats = cells;
    const ceilingSeats = cells;
    if (floorSeats.length === 0 && ceilingSeats.length === 0) continue;

    if (floorSeats.length > 0) {
      for (const [chunkKey, chunkSeats] of groupBySpatialChunk(floorSeats, (cell) => cell)) {
        const floorOffsets = new Float32Array(chunkSeats.length * 2);
        const floorGeometry = floorTemplate.clone();
        const shear = new Float32Array(floorOffsets.length);
        chunkSeats.forEach((cell, instance) => {
          const floorUv = floorProjection(cell, options.mood);
          floorOffsets[instance * 2] = floorUv[0];
          floorOffsets[instance * 2 + 1] = floorUv[1];
          shear[instance * 2] = floorUv[2];
          shear[instance * 2 + 1] = floorUv[3];
        });
        floorGeometry.setAttribute(
          "aTileUvOffset",
          new THREE.InstancedBufferAttribute(floorOffsets, 2),
        );
        floorGeometry.setAttribute("aFloorShear", new THREE.InstancedBufferAttribute(shear, 2));
        const floor = new THREE.InstancedMesh(
          floorGeometry,
          options.surfaceMaterials[theme].floor,
          chunkSeats.length,
        );
        floor.name = `${theme} room floor chunk ${chunkKey}`;
        floor.receiveShadow = true;
        chunkSeats.forEach((cell, instance) => {
          const p = gridToWorld(dungeon, cell, options.tileSize);
          makeInstance(floor, instance, { x: p.x, y: -0.05, z: p.z });
        });
        floor.instanceMatrix.needsUpdate = true;
        options.add(floor, chunkKey);
        yield;
      }
    }

    if (ceilingSeats.length > 0) {
      for (const [chunkKey, chunkSeats] of groupBySpatialChunk(ceilingSeats, (cell) => cell)) {
        const ceilingOffsets = new Float32Array(chunkSeats.length * 2);
        const ceilingGeometry = ceilingTemplate.clone();
        chunkSeats.forEach((cell, instance) => {
          const ceilingUv = dungeonCeilingUvOffset(cell);
          ceilingOffsets[instance * 2] = ceilingUv[0];
          ceilingOffsets[instance * 2 + 1] = ceilingUv[1];
        });
        setTileUvOffsets(ceilingGeometry, ceilingOffsets);
        const ceiling = new THREE.InstancedMesh(
          ceilingGeometry,
          options.surfaceMaterials[theme].ceiling,
          chunkSeats.length,
        );
        ceiling.name = `${theme} room ceiling chunk ${chunkKey}`;
        chunkSeats.forEach((cell, instance) => {
          const p = gridToWorld(dungeon, cell, options.tileSize);
          makeInstance(
            ceiling,
            instance,
            { x: p.x, y: options.wallHeight - 0.01, z: p.z },
            { x: 1, y: 1, z: 1 },
            ceilingOrientation,
          );
        });
        ceiling.instanceMatrix.needsUpdate = true;
        options.add(ceiling, chunkKey);
        yield;
      }
    }
  }

  // Slab decks are sampled from a dense support field instead of joining the
  // solid collider index.

  // Masonry as exposed face panels (not solid cubes) — kills the grid of vertical seams.
  const faces = collectExposedWallFaces(dungeon, wallCells);
  const facesByTheme = new Map<SurfaceTheme, WallFaceSeat[]>();
  for (const face of faces) {
    const list = facesByTheme.get(face.theme) ?? [];
    list.push(face);
    facesByTheme.set(face.theme, list);
  }
  const wallFaceAxis = new THREE.Vector3(0, 1, 0);
  const wallFaceQuaternion = new THREE.Quaternion();
  for (const [theme, themeFaces] of facesByTheme) {
    for (const [chunkKey, chunkFaces] of groupBySpatialChunk(themeFaces, (face) => face.cell)) {
      const wallOffsets = new Float32Array(chunkFaces.length * 2);
      const wallGeometry = wallFaceTemplate.clone();
      const wear = new Float32Array(chunkFaces.length * 2);
      chunkFaces.forEach((face, instance) => {
        const uv = dungeonWallUvOffset(face.cell, face.intoDx, face.intoDy);
        wallOffsets[instance * 2] = uv[0] * scale;
        if (options.mood === "molten") {
          const run = face.intoDy ? face.cell.y : face.cell.x;
          wallOffsets[instance * 2 + 1] = 0.083 * Math.sin(2.91 * run);
        }
        // Signed wetness selects moss, submerged algae or dry volcanic ash.
        wear[instance * 2] = wallPatina;
        options.soot.register(face, wear, instance);
      });
      setTileUvOffsets(wallGeometry, wallOffsets, wear);

      const walls = new THREE.InstancedMesh(
        wallGeometry,
        options.surfaceMaterials[theme].wall,
        chunkFaces.length,
      );
      walls.name = `${theme} room masonry faces chunk ${chunkKey}`;
      walls.castShadow = true;
      walls.receiveShadow = true;
      chunkFaces.forEach((face, instance) => {
        const p = gridToWorld(dungeon, face.cell, options.tileSize);
        // Sit on the wall–floor plane, slightly into the room to avoid z-fight with colliders.
        const x = p.x + face.intoDx * options.tileSize * 0.5;
        const z = p.z + face.intoDy * options.tileSize * 0.5;
        const rotation = wallFaceQuaternion.setFromAxisAngle(
          wallFaceAxis,
          Math.atan2(face.intoDx, face.intoDy),
        );
        makeInstance(
          walls,
          instance,
          { x, y: options.wallHeight / 2, z },
          { x: 1, y: 1, z: 1 },
          rotation,
        );
      });
      walls.instanceMatrix.needsUpdate = true;
      options.add(walls, chunkKey);
      yield;
    }
  }

  // Thin solid fill inside wall cells so tops/corners don't show sky through masonry.
  addWallCellCaps(options, dungeon, wallCells);

  floorTemplate.dispose();
  ceilingTemplate.dispose();
  wallFaceTemplate.dispose();
}

/** Opaque wall volume that closes gaps behind the textured face panels. */
function addWallCellCaps(
  options: ShellOptions,
  dungeon: DungeonData,
  wallCells: readonly GridCell[],
): void {
  if (wallCells.length === 0) return;
  // Keep the structural fill behind the authored face panels. The previous
  // 1.002 overlap put its dark cloned material in front of those panels and
  // made one wall alternate between two texture treatments at corners.
  const core = options.tileSize * 0.994;
  const geometry = new THREE.BoxGeometry(core, options.wallHeight, core);
  // Reuse the biome wall map so exposed caps and corners never become flat
  // black blocks. The darker multiplier keeps them behind the face panels.
  const material = options.stone.clone();
  material.color.multiplyScalar(0.34);
  material.roughness = Math.max(0.92, material.roughness);
  material.metalness = 0.02;
  material.emissive.multiplyScalar(0.22);
  material.emissiveIntensity = Math.min(0.16, material.emissiveIntensity);
  material.userData.sharedDungeonMaterial = false;
  for (const [chunkKey, chunkCells] of groupBySpatialChunk(wallCells, (cell) => cell)) {
    const mesh = new THREE.InstancedMesh(geometry, material, chunkCells.length);
    mesh.name = `Wall core fill chunk ${chunkKey}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    chunkCells.forEach((cell, instance) => {
      const p = gridToWorld(dungeon, cell, options.tileSize);
      makeInstance(mesh, instance, { x: p.x, y: options.wallHeight / 2, z: p.z });
    });
    mesh.instanceMatrix.needsUpdate = true;
    options.add(mesh, chunkKey);
  }
}
const makeInstanceMatrix = new THREE.Matrix4();
const makeInstancePosition = new THREE.Vector3();
const makeInstanceScale = new THREE.Vector3();
const makeInstanceIdentity = new THREE.Quaternion();

export function makeInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  position: THREE.Vector3Like,
  scale: THREE.Vector3Like = { x: 1, y: 1, z: 1 },
  quaternion: THREE.Quaternion = makeInstanceIdentity,
): void {
  makeInstancePosition.set(position.x, position.y, position.z);
  makeInstanceScale.set(scale.x, scale.y, scale.z);
  makeInstanceMatrix.compose(makeInstancePosition, quaternion, makeInstanceScale);
  mesh.setMatrixAt(index, makeInstanceMatrix);
}

// Keep the perimeter flush with neighbouring tiles, breaches and portals.
// A grazing torch picks up shallow folds even between the larger rib bays.
function foldSkin(geometry: THREE.PlaneGeometry) {
  const uv = geometry.getAttribute("uv"),
    p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i);
    const edge = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
    const fold = Math.cos(14 * u + 2.5 * Math.sin(7 * v));
    p.setZ(i, edge * (0.041 + 0.023 * fold));
  }
  geometry.computeVertexNormals();
}

/**
 * Exposed wall face (plane). U stays 0..1 across one tile so neighbor offsets of +1
 * meet exactly; V scales by wall height / tileSize for masonry aspect.
 * Slight width > tileSize overlaps posts without stretching UV past one unit.
 */
function createWallFaceGeometry(
  width: number,
  height: number,
  tileSize: number,
  mood: DungeonMoodId,
): THREE.PlaneGeometry {
  const kiln = mood === "molten";
  const geometry =
    mood === "inferno"
      ? new THREE.PlaneGeometry(width, height, 8, 12)
      : new THREE.PlaneGeometry(width, height, kiln ? 5 : 1, kiln ? 9 : 1);
  if (mood === "inferno") foldSkin(geometry);
  const uv = geometry.attributes.uv;
  if (!uv) return geometry;
  const vScale = height / Math.max(0.001, tileSize);
  for (let i = 0; i < uv.count; i += 1) {
    // Keep U in 0..1 (do not scale by width) so aTileUvOffset steps stay continuous.
    const x = uv.getX(i),
      y = uv.getY(i);
    // Kiln heat buckles the courses. Both borders share one displacement
    // so albedo, normals and mortar still meet exactly between panels.
    if (kiln) {
      const bow = Math.sin(x * Math.PI);
      uv.setX(i, x + 0.019 * Math.sin(y * 21) + bow * 0.018 * Math.cos(13 * y + x * 8));
      uv.setY(i, y * vScale + bow * 0.019 * Math.sin(11 * y - x * 6));
    } else uv.setY(i, y * vScale);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** Attach per-instance UV offsets (geometry must not be shared across meshes). */
export function setTileUvOffsets(
  geometry: THREE.BufferGeometry,
  offsets: Float32Array,
  wear = new Float32Array(offsets.length),
): void {
  geometry.setAttribute("aWallWear", new THREE.InstancedBufferAttribute(wear, 2));
  geometry.setAttribute("aTileUvOffset", new THREE.InstancedBufferAttribute(offsets, 2));
}

interface WallFaceSeat {
  cell: GridCell;
  /** Grid step from wall cell into the adjacent floor (face looks this way). */
  intoDx: number;
  intoDy: number;
  theme: SurfaceTheme;
}

/** One plane per wall-to-floor adjacency — no cube grid lines on masonry. */
function collectExposedWallFaces(
  dungeon: DungeonData,
  wallCells: readonly GridCell[],
): WallFaceSeat[] {
  const faces: WallFaceSeat[] = [];
  for (const cell of wallCells) {
    for (const [intoDx, intoDy] of CARDINAL_NEIGHBORS) {
      const floor = { x: cell.x + intoDx, y: cell.y + intoDy };
      if (dungeon.grid[floor.y]?.[floor.x] !== FLOOR) continue;
      faces.push({
        cell,
        intoDx,
        intoDy,
        theme: surfaceThemeForCell(dungeon, floor),
      });
    }
  }
  return faces;
}

export function collectBoundaryWalls(dungeon: DungeonData): GridCell[] {
  const walls: GridCell[] = [];
  for (let y = 0; y < dungeon.height; y += 1) {
    for (let x = 0; x < dungeon.width; x += 1) {
      if (dungeon.grid[y]?.[x] !== WALL) continue;
      if (
        CARDINAL_NEIGHBORS.some(
          ([offsetX, offsetY]) => dungeon.grid[y + offsetY]?.[x + offsetX] === FLOOR,
        )
      )
        walls.push({ x, y });
    }
  }
  return walls;
}

/** Resolve authored room material for a floor cell. */
export function surfaceThemeForCell(dungeon: DungeonData, cell: GridCell): SurfaceTheme {
  const room = dungeon.rooms.find(
    (candidate) =>
      cell.x >= candidate.x &&
      cell.x < candidate.x + candidate.width &&
      cell.y >= candidate.y &&
      cell.y < candidate.y + candidate.height,
  );
  const theme = room ? roomTheme(dungeon, room) : "corridor";
  return ["entrance", "combat", "elite", "treasure", "shrine", "boss"].includes(theme)
    ? (theme as SurfaceTheme)
    : theme === "crypt"
      ? "grave"
      : "corridor";
}

function partitionCells(
  dungeon: DungeonData,
  cells: readonly GridCell[],
): Map<SurfaceTheme, GridCell[]> {
  const batches = new Map<SurfaceTheme, GridCell[]>();
  for (const cell of cells) {
    const theme = surfaceThemeForCell(dungeon, cell);
    const batch = batches.get(theme);
    if (batch) batch.push(cell);
    else batches.set(theme, [cell]);
  }
  return batches;
}
