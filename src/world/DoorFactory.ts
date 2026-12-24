import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { DOOR_DEFAULT_OPEN_DISTANCE } from "./DoorOpenPolicy";
import type { DungeonMaterials } from "./MaterialLibrary";
import { normalizeGeometryForMerge } from "./MergeGeometryNormalize";
import {
  bevelBoxGeometry,
  projectBoxUvs,
  reliefBlockGeometry,
  studGeometry,
} from "./ObjectGeometryKit";

/** One repeat of the masonry texture on door frames and arches. */
const STONE_TILE_METERS = 1.2;
const JAMB_WIDTH = 0.28;
const DOOR_ARCH_RISE = 0.62;

export type DungeonDoorStyle = "dungeon" | "office";

export interface DungeonArchOptions {
  width?: number;
  doorLeaf?: boolean;
  /** Full masonry height so the frame seals the room to the ceiling. */
  wallHeight?: number;
  /** Clear height of the walkable opening under the lintel. */
  openingHeight?: number;
  /** Office doors stay square; dungeon doors gain a curved masonry trim. */
  style?: DungeonDoorStyle;
  curvedArch?: boolean;
  frameMaterial?: THREE.Material;
  /** Smooth stone of the door surround. It must differ from the wall behind it. */
  surroundMaterial?: THREE.Material;
  leafMaterial?: THREE.Material;
  hardwareMaterial?: THREE.Material;
}

/** World placement for a doorway on a room/corridor boundary. */
export interface DoorwayPlacement {
  x: number;
  z: number;
  rotation: number;
}

function boxGeometry(
  size: readonly [number, number, number],
  position: readonly [number, number, number],
  rotationZ = 0,
): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(...size);
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let index = 0; index < uv.count; index += 1) {
    const normalX = Math.abs(normal.getX(index));
    const normalY = Math.abs(normal.getY(index));
    const uScale = (normalX > 0.5 ? size[2] : size[0]) / STONE_TILE_METERS;
    const vScale = (normalY > 0.5 ? size[2] : size[1]) / STONE_TILE_METERS;
    uv.setXY(index, uv.getX(index) * uScale, uv.getY(index) * vScale);
  }
  uv.needsUpdate = true;
  geometry.rotateZ(rotationZ);
  geometry.translate(...position);
  return geometry;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const baked = parts.map((part) => normalizeGeometryForMerge(part, new THREE.Matrix4()));
  const merged = mergeGeometries(baked, false);
  if (!merged) throw new Error("Door geometry parts could not be merged");
  for (const part of [...parts, ...baked]) part.dispose();
  return merged;
}

function projectLeafUvs(
  geometry: THREE.BufferGeometry,
  side: -1 | 1,
  leafWidth: number,
  leafHeight: number,
  leafDepth: number,
): void {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  const halfMin = side < 0 ? 0 : 0.5;
  const halfMax = side < 0 ? 0.5 : 1;
  // The generated plate reserves almost all pixels for the front and rear.
  // Use a narrow strip at each edge for the leaf thickness so every textured
  // triangle has area without pulling a full painted panel around the sides.
  const edgeSpan = 1 / 64;
  for (let index = 0; index < position.count; index += 1) {
    const inwardRatio = THREE.MathUtils.clamp((position.getX(index) * -side) / leafWidth, 0, 1);
    const panelU = side < 0 ? inwardRatio * 0.5 : 1 - inwardRatio * 0.5;
    const panelV = THREE.MathUtils.clamp(position.getY(index) / leafHeight, 0, 1);
    const depthRatio = THREE.MathUtils.clamp(position.getZ(index) / leafDepth + 0.5, 0, 1);
    const normalX = normal.getX(index);
    const normalY = normal.getY(index);

    // Chamfers that face the viewer continue the painted panel.
    if (Math.abs(normal.getZ(index)) > 0.3) {
      uv.setXY(index, panelU, panelV);
    } else if (Math.abs(normalX) > 0.5) {
      const edgeU = Math.abs(panelU - halfMin) < Math.abs(panelU - halfMax) ? halfMin : halfMax;
      const direction = edgeU === halfMin ? 1 : -1;
      uv.setXY(index, edgeU + direction * depthRatio * edgeSpan, panelV);
    } else {
      uv.setXY(index, panelU, normalY < 0 ? depthRatio * edgeSpan : 1 - depthRatio * edgeSpan);
    }
  }
  uv.needsUpdate = true;
}

type ArchPoint = (angle: number, offset: number) => [number, number];

/** Elliptic arch. The offset follows the normal, so a ring keeps one thickness. */
function archCurve(half: number, springline: number, rise: number): ArchPoint {
  return (angle, offset) => {
    const nx = Math.cos(angle) / half;
    const ny = Math.sin(angle) / rise;
    const length = Math.hypot(nx, ny);
    return [
      Math.cos(angle) * half + (nx / length) * offset,
      springline + Math.sin(angle) * rise + (ny / length) * offset,
    ];
  };
}

/** Flat masonry over an arch, from the curve up to `top`. */
function archPanel(
  pointAt: ArchPoint,
  half: number,
  springline: number,
  top: number,
  depth: number,
  offset = 0,
): THREE.BufferGeometry {
  const segments = 14;
  const shape = new THREE.Shape();
  shape.moveTo(half, springline);
  for (let index = 0; index <= segments; index += 1)
    shape.lineTo(...pointAt((index / segments) * Math.PI, offset));
  shape.lineTo(-half, springline);
  shape.lineTo(-half, top);
  shape.lineTo(half, top);
  shape.closePath();
  const panel = new THREE.ExtrudeGeometry(shape, { depth, steps: 1, bevelEnabled: false });
  panel.translate(0, 0, -depth / 2);
  return projectBoxUvs(panel, "y", [0, 0], STONE_TILE_METERS);
}

/**
 * Smooth dressed stones around a door, on both faces. They stand well proud of the
 * masonry, so the arch keeps a lit edge and a shadow when the wall is dark.
 */
function addDoorSurround(
  parts: THREE.BufferGeometry[],
  pointAt: ArchPoint,
  half: number,
  springline: number,
  faceZ: number,
): void {
  // The step beside the opening leaves room for the leaf that swings past it.
  const inner = 0.075;
  const proud = 0.12;
  const block = (corners: readonly (readonly [number, number])[], relief: number): void => {
    for (const face of [1, -1] as const)
      parts.push(reliefBlockGeometry(corners, face * faceZ, face * (faceZ + relief), 0.034, 2.6));
  };
  const courses = 3;
  const base = 0.34;
  for (const side of [-1, 1] as const) {
    const near = side * (half + inner);
    block(
      [
        [side * (half + 0.04), 0],
        [side * (half + 0.5), 0],
        [side * (half + 0.5), base],
        [side * (half + 0.04), base],
      ],
      proud + 0.07,
    );
    for (let index = 0; index < courses; index += 1) {
      const pitch = (springline - base) / courses;
      const [low, high] = [base + pitch * index + 0.014, base + pitch * (index + 1) - 0.014];
      const far = side * (half + (index % 2 === 0 ? 0.3 : 0.42));
      block(
        [
          [near, low],
          [far, low],
          [far, high],
          [near, high],
        ],
        proud,
      );
    }
  }
  const stones = 7;
  const joint = 0.026;
  for (let index = 0; index < stones; index += 1) {
    const from = (index / stones) * Math.PI + joint;
    const to = ((index + 1) / stones) * Math.PI - joint;
    const key = index === (stones - 1) / 2;
    const outer = key ? 0.52 : index % 2 === 0 ? 0.34 : 0.4;
    block(
      [pointAt(from, inner), pointAt(from, outer), pointAt(to, outer), pointAt(to, inner)],
      key ? proud + 0.08 : proud,
    );
  }
}

/** Wall panel with a true arched opening, its ring of voussoirs, posts and imposts. */
function addStoneArch(
  parts: THREE.BufferGeometry[],
  width: number,
  openingWidth: number,
  wallHeight: number,
  depth: number,
): { springline: number; apex: number } {
  const half = openingWidth / 2;
  const postWidth = (width - openingWidth) / 2;
  const springline = 1.92;
  const rise = Math.min(half, wallHeight - 0.62 - springline);
  const pointAt = archCurve(half, springline, rise);
  parts.push(archPanel(pointAt, half, springline, wallHeight, depth));

  for (const side of [-1, 1]) {
    const x = side * (half + postWidth / 2);
    parts.push(
      boxGeometry([postWidth, wallHeight, depth], [x, wallHeight / 2, 0]),
      // The plinth and the impost break the post where the weight changes.
      bevelBlock([postWidth + 0.09, 0.3, depth + 0.13], [x, 0.15, 0]),
      bevelBlock([postWidth + 0.1, 0.15, depth + 0.15], [x, springline - 0.075, 0]),
    );
  }

  const stones = 9;
  const joint = 0.022;
  for (let index = 0; index < stones; index += 1) {
    const from = (index / stones) * Math.PI + joint;
    const to = ((index + 1) / stones) * Math.PI - joint;
    const key = index === (stones - 1) / 2;
    const outer = key ? 0.4 : index % 2 === 0 ? 0.27 : 0.32;
    for (const face of [1, -1] as const) {
      parts.push(
        reliefBlockGeometry(
          [pointAt(from, 0), pointAt(from, outer), pointAt(to, outer), pointAt(to, 0)],
          (face * depth) / 2,
          face * (depth / 2 + (key ? 0.1 : 0.055)),
          0.026,
          STONE_TILE_METERS,
        ),
      );
    }
  }
  return { springline, apex: springline + rise };
}

function bevelBlock(
  size: readonly [number, number, number],
  position: readonly [number, number, number],
): THREE.BufferGeometry {
  const geometry = bevelBoxGeometry(size, 0.03);
  projectBoxUvs(geometry, "y", [position[1], position[0]], STONE_TILE_METERS);
  return geometry.translate(...position);
}

function addRectangularDoorFrame(
  parts: THREE.BufferGeometry[],
  width: number,
  openingHeight: number,
  wallHeight: number,
  depth: number,
): void {
  const jambWidth = JAMB_WIDTH;
  const openingWidth = width - jambWidth * 2;
  const framedHeight = openingHeight + 0.32;
  const jambX = width / 2 - jambWidth / 2;
  const face = depth + 0.05;
  parts.push(
    boxGeometry([jambWidth, wallHeight, depth], [-jambX, wallHeight / 2, 0]),
    boxGeometry([jambWidth, wallHeight, depth], [jambX, wallHeight / 2, 0]),
    boxGeometry(
      [openingWidth, wallHeight - openingHeight, depth],
      [0, (openingHeight + wallHeight) / 2, 0],
    ),
    // The leaves close against this stop, so no gap shows above them.
    boxGeometry([openingWidth, 0.16, 0.1], [0, openingHeight - 0.08, 0]),
    boxGeometry([0.13, framedHeight, face], [-openingWidth / 2 - 0.065, framedHeight / 2, 0]),
    boxGeometry([0.13, framedHeight, face], [openingWidth / 2 + 0.065, framedHeight / 2, 0]),
    boxGeometry([openingWidth, 0.13, face], [0, openingHeight + 0.065, 0]),
  );
}

/** Masonry around an arched double door. The dressed surround is a separate stone. */
function addArchedDoorFrame(
  parts: THREE.BufferGeometry[],
  pointAt: ArchPoint,
  half: number,
  springline: number,
  wallHeight: number,
  depth: number,
): void {
  for (const side of [-1, 1])
    parts.push(
      boxGeometry(
        [JAMB_WIDTH, wallHeight, depth],
        [side * (half + JAMB_WIDTH / 2), wallHeight / 2, 0],
      ),
    );
  parts.push(
    archPanel(pointAt, half, springline, wallHeight, depth),
    // Thin ledge behind the leaves: they close against it and no gap shows.
    archPanel(pointAt, half, springline, springline + DOOR_ARCH_RISE + 0.02, 0.08, -0.07),
  );
}

/**
 * Sit the frame on the wall plane between a floor cell and the outside opening.
 * Faces into the room so leaves swing clear of the corridor.
 */
export function doorwayPlacement(
  cellWorld: { x: number; z: number },
  outDx: number,
  outDy: number,
  tileSize: number,
): DoorwayPlacement {
  return {
    x: cellWorld.x + outDx * tileSize * 0.5,
    z: cellWorld.z + outDy * tileSize * 0.5,
    // Local +Z is the room-facing side of the frame.
    rotation: Math.atan2(-outDx, -outDy),
  };
}

export function createDungeonArch(
  materials: DungeonMaterials,
  {
    width = 2.06,
    doorLeaf = false,
    wallHeight = 4.4,
    openingHeight = 2.35,
    style = "dungeon",
    curvedArch = style !== "office",
    frameMaterial = materials.stone,
    surroundMaterial = materials.stone,
    leafMaterial = materials.wood,
    hardwareMaterial = materials.iron,
  }: DungeonArchOptions = {},
): THREE.Group {
  const safeWidth = Math.max(1.64, width);
  const safeWallHeight = Math.max(2.8, wallHeight);
  const safeOpening = Math.min(Math.max(2.05, openingHeight), safeWallHeight - 0.55);
  const postHalfWidth = 0.14;
  const frameDepth = 0.42;
  const root = new THREE.Group();
  root.name = doorLeaf ? "Closed dungeon doorway" : "Passable creation arch";
  root.userData.passable = !doorLeaf;
  root.userData.closed = doorLeaf;
  root.userData.clearance = safeWidth - postHalfWidth * 4;
  root.userData.wallHeight = safeWallHeight;
  root.userData.openingHeight = safeOpening;
  root.userData.doorStyle = style;
  root.userData.curvedArch = curvedArch;
  const archedDoor = doorLeaf && style !== "office";
  root.userData.frameShape = archedDoor || (!doorLeaf && curvedArch) ? "curved" : "rectangular";
  root.userData.rearClosed = doorLeaf;
  root.userData.asset = style === "office" ? "office-door" : "dungeon-door";
  root.userData.reference = `assets-source/imagegen/model-references-v2/architecture/${root.userData.asset}-three-view.png`;
  root.userData.qualityContract = `.scratch/img2threejs/model-references-v2/architecture/${root.userData.asset}/spec.json`;
  root.userData.collider = {
    type: "box-frame",
    size: [safeWidth, safeWallHeight, frameDepth],
    opening: [root.userData.clearance, safeOpening],
  };
  const openingWidth = safeWidth - postHalfWidth * 4;

  const half = openingWidth / 2;
  const doorSpringline = safeOpening - DOOR_ARCH_RISE;
  const doorCurve = archCurve(half, doorSpringline, DOOR_ARCH_RISE);
  const stoneParts: THREE.BufferGeometry[] = [];
  if (archedDoor) {
    addArchedDoorFrame(stoneParts, doorCurve, half, doorSpringline, safeWallHeight, frameDepth);
  } else if (!doorLeaf && curvedArch) {
    const { springline, apex } = addStoneArch(
      stoneParts,
      safeWidth,
      openingWidth,
      safeWallHeight,
      frameDepth,
    );
    root.userData.springline = springline;
    root.userData.apex = apex;
  } else {
    addRectangularDoorFrame(stoneParts, safeWidth, safeOpening, safeWallHeight, frameDepth);
  }

  const frame = new THREE.Mesh(mergeParts(stoneParts), frameMaterial);
  frame.name = "Joined stone door frame";
  frame.castShadow = true;
  frame.receiveShadow = true;
  root.add(frame);
  if (!doorLeaf) return root;
  if (archedDoor) {
    const surroundParts: THREE.BufferGeometry[] = [];
    addDoorSurround(surroundParts, doorCurve, half, doorSpringline, frameDepth / 2);
    const surround = new THREE.Mesh(mergeParts(surroundParts), surroundMaterial);
    surround.name = "Dressed stone door surround";
    surround.castShadow = true;
    surround.receiveShadow = true;
    root.add(surround);
  }

  const opening = root.userData.clearance as number;
  const centerSeam = 0.012;
  const leafWidth = opening / 2 - centerSeam / 2;
  const leafBottom = 0.045;
  const leafHeight = safeOpening - (archedDoor ? leafBottom + 0.015 : 0.12);
  const makeLeaf = (side: -1 | 1): THREE.Group => {
    const inward = -side;
    const hinge = new THREE.Group();
    hinge.name = side < 0 ? "Door leaf hinge" : "Right door leaf hinge";
    hinge.position.set((side * opening) / 2, leafBottom, 0.12);
    hinge.userData.socket = {
      type: "hinge",
      axis: [0, 1, 0],
      limit: side < 0 ? [-1.42, 0] : [0, 1.42],
    };
    hinge.userData.closedRotation = 0;
    hinge.userData.openRotation = side < 0 ? -1.38 : 1.38;
    hinge.userData.collider = {
      type: "box",
      size: [leafWidth, leafHeight, 0.14],
      center: [inward * leafWidth * 0.5, leafHeight * 0.5, 0],
    };

    const centerX = inward * leafWidth * 0.5;
    // Closed outline of one leaf, from the hinge to the seam. `inset` moves it inward.
    const leafOutline = (inset: number): THREE.Vector2[] => {
      const x = (value: number): number => inward * value;
      const outline = [
        new THREE.Vector2(x(inset), inset),
        new THREE.Vector2(x(leafWidth - inset), inset),
      ];
      const steps = 7;
      for (let index = steps; index >= 0; index -= 1) {
        const [px, py] = doorCurve((index / steps) * (Math.PI / 2), -0.015 - inset);
        const across = THREE.MathUtils.clamp(half - px, inset, leafWidth - inset);
        outline.push(new THREE.Vector2(x(across), py - leafBottom));
      }
      return outline;
    };
    let leafGeometry: THREE.BufferGeometry;
    if (archedDoor) {
      leafGeometry = new THREE.ExtrudeGeometry(new THREE.Shape(leafOutline(0.008)), {
        depth: 0.1,
        steps: 1,
        bevelEnabled: false,
      }).translate(0, 0, -0.05);
    } else {
      leafGeometry = bevelBoxGeometry([leafWidth, leafHeight, 0.12], 0.016);
      leafGeometry.translate(centerX, leafHeight / 2, 0);
    }
    projectLeafUvs(leafGeometry, side, leafWidth, leafHeight, 0.12);
    const leaf = new THREE.Mesh(leafGeometry, leafMaterial);
    leaf.name = side < 0 ? "Left closed iron-bound door leaf" : "Right closed iron-bound door leaf";
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    leaf.userData.component = style === "office" ? "painted-steel-panel" : "oak-plank-leaf";
    hinge.add(leaf);

    const ironParts: THREE.BufferGeometry[] = [];
    if (style === "office") {
      const barY = leafHeight * 0.55;
      const barLength = leafWidth * 0.62;
      const pushBar = new THREE.CylinderGeometry(0.035, 0.035, barLength, 8);
      pushBar.rotateZ(Math.PI / 2);
      pushBar.translate(centerX - inward * leafWidth * 0.08, barY, 0.11);
      ironParts.push(
        pushBar,
        boxGeometry(
          [leafWidth * 0.72, leafHeight * 0.11, 0.035],
          [centerX, leafHeight * 0.12, 0.08],
        ),
      );
      for (const offset of [-0.31, 0.31]) {
        ironParts.push(
          boxGeometry([0.09, 0.15, 0.11], [centerX + inward * leafWidth * offset, barY, 0.065]),
        );
      }
    } else {
      // Forged edge band. It draws the arch of the leaf and stands proud of the planks.
      const band = new THREE.Shape(leafOutline(0));
      band.holes.push(new THREE.Path(leafOutline(0.068)));
      ironParts.push(
        projectBoxUvs(
          new THREE.ExtrudeGeometry(band, {
            depth: 0.15,
            steps: 1,
            bevelEnabled: false,
          }).translate(0, 0, -0.075),
          "y",
        ),
      );
      const handleX = inward * leafWidth * 0.7;
      const handleY = leafHeight * 0.47;
      for (const face of [1, -1] as const) {
        const ring = new THREE.TorusGeometry(0.135, 0.025, 4, 8);
        ring.translate(handleX, handleY, face * 0.085);
        const boss = studGeometry(0.075);
        boss.translate(handleX, handleY + 0.14, face * 0.07);
        ironParts.push(ring, boss);
      }
    }

    for (const y of [leafHeight * 0.18, leafHeight * 0.5, leafHeight * 0.82]) {
      const barrel = new THREE.CylinderGeometry(0.045, 0.045, 0.18, 5);
      barrel.translate(inward * 0.015, y, 0.075);
      ironParts.push(barrel);
    }

    const ironBatch = new THREE.Mesh(mergeParts(ironParts), hardwareMaterial);
    ironBatch.name =
      style === "office"
        ? side < 0
          ? "Left office push bar"
          : "Right office push bar"
        : side < 0
          ? "Left door iron straps"
          : "Right door iron straps";
    ironBatch.castShadow = true;
    ironBatch.receiveShadow = true;
    ironBatch.userData.repetitionSystem =
      style === "office" ? "push-bar-brackets-and-hinges" : "hinges-and-pull-ring";
    hinge.add(ironBatch);
    return hinge;
  };
  root.add(makeLeaf(-1), makeLeaf(1));
  root.userData.leafBottom = leafBottom;
  root.userData.centerSeam = centerSeam;
  root.userData.transomSealed = true;
  root.userData.openDistance = DOOR_DEFAULT_OPEN_DISTANCE;
  return root;
}

export function createDungeonDoor(
  materials: DungeonMaterials,
  width = 2.4,
  wallHeight = 4.4,
  appearance: Omit<DungeonArchOptions, "width" | "wallHeight" | "doorLeaf"> = {},
): THREE.Group {
  return createDungeonArch(materials, { ...appearance, width, doorLeaf: true, wallHeight });
}
