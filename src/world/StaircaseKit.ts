import * as THREE from "three";

import type { DungeonStairDirection } from "../dungeon/types";
import type { WorldCollider, WorldPoint } from "../dungeon/gridCollision";
import { getDungeonMaterialVariant, type DungeonMaterials } from "./MaterialLibrary";
import { bevelBoxGeometry, mergePlaced, profilePrism, projectBoxUvs } from "./ObjectGeometryKit";
import { DEFAULT_STORY_METRICS, STORY_STEP_COUNT, type StoryMetrics } from "./StoryMetrics";

/** Full walkable flight step count (story-height spanning). */
export const DUNGEON_STAIR_STEP_COUNT = STORY_STEP_COUNT;

export interface StairFlightBuild {
  root: THREE.Group;
  /** Walkable tread tops as world-space colliders (absolute after root placement). */
  treadColliders: WorldCollider[];
  stepCount: number;
  flightLength: number;
  stepRise: number;
  stepRun: number;
  stepWidth: number;
}

/** Vertical thickness of the masonry below the nose line. */
const SOFFIT_DEPTH = 0.34;
const STRINGER_RISE = 0.16;

/**
 * One stone step: worn nosing, riser and a sloped underside. Neighbours meet
 * edge to edge, so the flight reads as one solid ramp from below.
 */
function stepGeometry(width: number, rise: number, run: number): THREE.BufferGeometry {
  const front = -run / 2;
  const back = run / 2;
  const nose = 0.035;
  const chamfer = 0.03;
  const geometry = profilePrism(
    [
      [back, 0],
      [front - nose + chamfer, 0],
      [front - nose, -chamfer],
      [front - nose, -0.085],
      [front, -0.105],
      [front, -SOFFIT_DEPTH - rise * 0.5],
      [back, -SOFFIT_DEPTH + rise * 0.5],
    ],
    width,
  );
  return projectBoxUvs(geometry, "x");
}

/** Sloped side wall with a coping, a foot block and a head block. */
function stringerGeometry(
  width: number,
  rise: number,
  run: number,
  stepCount: number,
): THREE.BufferGeometry {
  const length = stepCount * run;
  const height = stepCount * rise;
  const slope = rise / run;
  const noseLine = (z: number): number => z * slope + rise * 0.5;
  const footTop = noseLine(0.3) + STRINGER_RISE + 0.12;
  const wall = profilePrism(
    [
      [0, 0],
      [0, noseLine(0) + STRINGER_RISE],
      [length, height + STRINGER_RISE],
      [length, height - SOFFIT_DEPTH - rise * 0.5],
      [(SOFFIT_DEPTH + rise * 0.5) / slope, 0],
    ],
    width,
  );
  const angle = Math.atan(slope);
  const copingLength = Math.hypot(length, length * slope);
  return projectBoxUvs(
    mergePlaced([
      { geometry: wall },
      {
        geometry: bevelBoxGeometry([width + 0.035, 0.09, copingLength], 0.025),
        position: [0, noseLine(length / 2) + STRINGER_RISE + 0.02, length / 2],
        rotation: [-angle, 0, 0],
      },
      {
        geometry: bevelBoxGeometry([width + 0.05, footTop, 0.34], 0.035),
        position: [0, footTop / 2, 0.12],
      },
      {
        geometry: bevelBoxGeometry([width + 0.05, 0.46, 0.3], 0.035),
        position: [0, height + STRINGER_RISE - 0.05, length - 0.13],
      },
    ]),
    "z",
  );
}

/** Three chevrons that point along local +Z. */
function directionSigilGeometry(tileSize: number): THREE.BufferGeometry {
  const half = tileSize * 0.17;
  const bar = tileSize * 0.045;
  const parts = [-1, 0, 1].map((index) => {
    const shape = new THREE.Shape([
      new THREE.Vector2(-half, 0),
      new THREE.Vector2(0, half * 0.62),
      new THREE.Vector2(half, 0),
      new THREE.Vector2(half, bar),
      new THREE.Vector2(0, half * 0.62 + bar),
      new THREE.Vector2(-half, bar),
    ]);
    const geometry = new THREE.ShapeGeometry(shape, 1);
    // Shape Y becomes +Z and the face looks up.
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(Math.PI);
    return { geometry, position: [0, 0, index * tileSize * 0.1] as const };
  });
  return mergePlaced(parts);
}

/**
 * Full story-height stair flight with one collider per tread.
 * Place `root` at the lower landing world position; treads climb local +Z.
 */
export function buildStairFlight(
  direction: DungeonStairDirection,
  materials: DungeonMaterials,
  tileSize: number,
  metrics: StoryMetrics = DEFAULT_STORY_METRICS,
): StairFlightBuild {
  const stepCount = metrics.stepCount;
  const stepRise = metrics.stepRise;
  const stepRun = metrics.stepRun;
  const width = metrics.stepWidth;
  const root = new THREE.Group();
  root.name =
    direction === "up"
      ? `Ascending ${stepCount}-step staircase`
      : `Descending ${stepCount}-step staircase`;

  const signal = getDungeonMaterialVariant(
    materials.brass,
    `stair-signal:${direction}`,
    (material) => {
      material.name = `${direction} stair signal inlay`;
      material.color.setHex(direction === "up" ? 0xc6b574 : 0x7898a4);
      material.emissive.setHex(direction === "up" ? 0x8a6c26 : 0x2f6580);
      material.emissiveMap = null;
      material.emissiveIntensity = 0.9;
    },
  );

  const treadColliders: WorldCollider[] = [];
  const instanceMatrix = new THREE.Matrix4();
  const flightLength = stepCount * stepRun;
  const treadThickness = Math.min(stepRise * 0.92, 0.2);
  const treadBatch = new THREE.InstancedMesh(
    stepGeometry(width, stepRise, stepRun),
    materials.stone,
    stepCount,
  );
  treadBatch.name = `${direction} stair tread batch`;
  treadBatch.receiveShadow = true;
  treadBatch.castShadow = true;
  // Local flight always climbs +Y as Z advances; "down" on upper floor faces reverse yaw.
  for (let index = 0; index < stepCount; index += 1) {
    const topY = (index + 1) * stepRise;
    const z = (index + 0.5) * stepRun;
    treadBatch.setMatrixAt(index, instanceMatrix.makeTranslation(0, topY, z));

    // Local-space colliders; caller offsets by root world position/yaw.
    treadColliders.push({
      minX: -width * 0.5,
      maxX: width * 0.5,
      minZ: z - stepRun * 0.47,
      maxZ: z + stepRun * 0.47,
      minY: topY - treadThickness,
      maxY: topY,
    });
  }
  treadBatch.instanceMatrix.needsUpdate = true;
  treadBatch.computeBoundingBox();
  treadBatch.computeBoundingSphere();
  root.add(treadBatch);

  // The stringers fill the gap between the walkable width and the shaft walls.
  const stringerWidth = Math.max(0.1, (tileSize - width) * 0.5 - 0.02);
  const railBatch = new THREE.InstancedMesh(
    stringerGeometry(stringerWidth, stepRise, stepRun, stepCount),
    materials.darkStone,
    2,
  );
  railBatch.name = `${direction} stair side rail batch`;
  railBatch.castShadow = true;
  railBatch.receiveShadow = true;
  ([-1, 1] as const).forEach((side, index) => {
    railBatch.setMatrixAt(
      index,
      instanceMatrix.makeTranslation(side * (width + stringerWidth) * 0.5, 0, 0),
    );
  });
  railBatch.instanceMatrix.needsUpdate = true;
  railBatch.computeBoundingBox();
  railBatch.computeBoundingSphere();
  root.add(railBatch);

  // Inlaid arrows on the floor in front of the flight point along the route.
  const landing = new THREE.Mesh(directionSigilGeometry(tileSize), signal);
  landing.name = `${direction} stair direction sigil`;
  landing.receiveShadow = true;
  landing.position.set(
    0,
    0.008,
    direction === "up" ? -tileSize * 0.26 : flightLength + tileSize * 0.26,
  );
  if (direction === "down") landing.rotation.y = Math.PI;
  root.add(landing);

  root.userData.stairDirection = direction;
  root.userData.stepCount = stepCount;
  root.userData.flightLength = flightLength;
  root.userData.stepRise = stepRise;
  root.userData.stepRun = stepRun;
  root.userData.stepWidth = width;
  root.userData.walkable = true;
  // No interaction radius — stairs are walked, not activated.

  return {
    root,
    treadColliders,
    stepCount,
    flightLength,
    stepRise,
    stepRun,
    stepWidth: width,
  };
}

/** Rotate a local XZ point by yaw (Y-up). */
export function rotateYaw(x: number, z: number, yaw: number): { x: number; z: number } {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // Match THREE.Object3D's positive Y rotation. The previous 2D convention
  // mirrored colliders across the root for quarter-turn stair flights.
  return { x: x * cos + z * sin, z: -x * sin + z * cos };
}

/**
 * Place a flight on the near edge of its first shaft cell. The local run then
 * ends on the far edge of the last shaft cell, next to the supported landing.
 */
export function stairFlightRootPosition(
  anchor: WorldPoint,
  yaw: number,
  tileSize: number,
): WorldPoint {
  const offset = rotateYaw(0, -tileSize * 0.5, yaw);
  return { x: anchor.x + offset.x, z: anchor.z + offset.z };
}

/** Map local tread colliders into world space given root origin and yaw. */
export function worldTreadColliders(
  local: readonly WorldCollider[],
  originX: number,
  originY: number,
  originZ: number,
  yaw: number,
): WorldCollider[] {
  return local.map((collider) => {
    const corners = [
      rotateYaw(collider.minX, collider.minZ, yaw),
      rotateYaw(collider.minX, collider.maxZ, yaw),
      rotateYaw(collider.maxX, collider.minZ, yaw),
      rotateYaw(collider.maxX, collider.maxZ, yaw),
    ];
    const xs = corners.map((c) => c.x + originX);
    const zs = corners.map((c) => c.z + originZ);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
      minY: originY + (collider.minY ?? 0),
      maxY: originY + (collider.maxY ?? 0),
    };
  });
}
