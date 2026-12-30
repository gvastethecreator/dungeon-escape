import { inBreach, wallSide, wallDepth, BREACH_DEPTH } from "../dungeon/Breach";
import { stairLanding, type StairLanding } from "../world/FloorStair";
import { motionPreference } from "../game/MotionPreference";
import * as THREE from "three";

import {
  canOccupy,
  feetClearColliderTop,
  gridToWorld,
  moveWithCollision,
  overlapsWorldCollider,
  worldToGridInto,
  WorldColliderSpatialIndex,
  type VerticalCollisionRange,
  type WorldCollider,
} from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import { PLAYER_COMBAT_EYE_HEIGHT } from "./CombatPose";
import {
  stepCameraMotion,
  type CameraMotionInput,
  type CameraMotionProjection,
} from "./CameraMotionProjection";
import {
  BODYCAM_CHEST_FORWARD_RADIUS,
  BodycamCameraRig,
  bodycamChestDrop,
  type BodycamCameraInput,
  type BodycamCameraPose,
} from "./BodycamRig";
import { BODYCAM_LENS_DEFAULT, computeBodycamLens } from "../systems/BodycamOptics";
import { DISCRETE_ACTIONS, type InputFrame, type DiscreteAction } from "../input";
import { PACE } from "../game/PaceTuning";
import { advanceStride, footPlanted } from "./WalkCycle";
import { MOBILITY_BOOST_SPEED_MULTIPLIER } from "../game/MobilityBoost";
import { SLOW_CURSE_SPEED_MULTIPLIER } from "../game/SlowCurse";
import {
  createVerticalMotionState,
  FOOT_CLEARANCE,
  resetVerticalMotion,
  stepVerticalMotion,
  VERTICAL_EVENT,
  type VerticalMotionConfig,
  type VerticalMotionState,
} from "./VerticalMotion";
import {
  DEFAULT_WALL_JUMP_CONFIG,
  createWallJumpState,
  resetWallJumpState,
  stepWallJump,
  type WallJumpContact,
  type WallJumpFrame,
  type WallJumpResult,
} from "./WallJump";

/** Discrete keyboard Q/E facing change (radians). */
const SNAP_TURN_YAW = Math.PI / 2;
/** Look damp response while easing a Q/E quarter-turn (~0.35s settle). */
const SNAP_TURN_LOOK_RESPONSE = 9;
/** Clear snap easing once remaining yaw error is this small (radians). */
const SNAP_TURN_SETTLE_EPSILON = 0.012;

const MAX_LOOK_PITCH = 1.18;
export {
  computeStrafeLeanTarget,
  STRAFE_LEAN_MAX,
  STRAFE_LEAN_RESPONSE,
} from "./CameraMotionProjection";

export interface ControllerState {
  locked: boolean;
  position: { x: number; y: number; z: number };
  cell: GridCell | null;
  distanceTravelled: number;
  speed: number;
  /** World-space horizontal walk velocity (m/s). */
  velocityX: number;
  velocityZ: number;
  moving: boolean;
  sprinting: boolean;
  sliding: boolean;
  dashing: boolean;
  slideDepth: number;
  /** 0..1 dash charge. */
  stamina: number;
  /** Dash never exhausts movement. */
  staminaExhausted: boolean;
  stridePhase: number;
  cameraMotion: number;
  lookYaw: number;
  lookPitch: number;
  grounded: boolean;
  jumping: boolean;
  verticalSpeed: number;
  landingSpeed: number;
  jumpHeight: number;
  intents: (DiscreteAction | "forward" | "backward" | "left" | "right")[];
}

export interface ControllerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  distanceTravelled?: number;
}

interface RestorablePoseOptions {
  readonly tileSize: number;
  readonly eyeHeight: number;
  readonly radius: number;
  readonly headClearance: number;
  readonly isBlockedCell?: (cell: GridCell) => boolean;
  readonly colliders?: readonly WorldCollider[];
}

export function resolveRestorableControllerPose(
  dungeon: DungeonData,
  pose: ControllerPose,
  options: RestorablePoseOptions,
): Required<ControllerPose> | null {
  const distanceTravelled = pose.distanceTravelled ?? 0;
  if (
    ![pose.x, pose.y, pose.z, pose.yaw, pose.pitch, distanceTravelled].every(Number.isFinite) ||
    distanceTravelled < 0 ||
    distanceTravelled > 1_000_000
  ) {
    return null;
  }
  if (Math.abs(pose.y) > 1_000_000) return null;
  // Preserve the saved eye height during a jump.
  const tucked =
    dungeon.hiddenRoom &&
    inBreach(dungeon, dungeon.hiddenRoom, pose, options.tileSize, options.radius);
  const restoredY = tucked
    ? options.eyeHeight - FOOT_CLEARANCE + dungeon.hiddenRoom!.sill
    : Number.isFinite(pose.y) && pose.y >= options.eyeHeight * 0.5
      ? pose.y
      : options.eyeHeight;
  const feetY = restoredY - options.eyeHeight + FOOT_CLEARANCE;
  const verticalRange = {
    minY: feetY,
    maxY: restoredY + options.headClearance - (tucked ? PACE.slide.crouch : 0),
  };
  const blockingColliders = (options.colliders ?? []).filter((collider) => {
    if (collider.maxY === undefined || !Number.isFinite(collider.maxY)) return true;
    return feetY < collider.maxY - 0.05;
  });
  if (
    !canOccupy(
      dungeon,
      pose,
      options.tileSize,
      options.radius,
      options.isBlockedCell,
      blockingColliders,
      verticalRange,
    )
  ) {
    return null;
  }
  return {
    x: pose.x,
    y: restoredY,
    z: pose.z,
    yaw: Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw)),
    pitch: THREE.MathUtils.clamp(pose.pitch, -MAX_LOOK_PITCH, MAX_LOOK_PITCH),
    distanceTravelled,
  };
}

export interface ControllerUpdate {
  moved: boolean;
  changedCell: boolean;
  blockedX: boolean;
  blockedZ: boolean;
  cell: GridCell | null;
  atExit: boolean;
  interactPressed: boolean;
  /** One trigger press, consumed only by an equipped shotgun. */
  firePressed: boolean;
  reloadPressed: boolean;
  footstep: boolean;
  jumped: boolean;
  wallJumped: boolean;
  landed: boolean;
  hitCeiling: boolean;
  /** Dash never exhausts movement. */
  justExhausted: boolean;
  slideStarted?: boolean;
  dashStarted?: boolean;
  /** 0..1 fill for the stamina meter. */
  stamina: number;
  staminaExhausted: boolean;
}

interface ControllerOptions {
  lockedGate?: () => WorldCollider | null;
  constrainMovement?: (
    start: { x: number; y: number; z: number },
    end: { x: number; z: number },
    push: "run" | "slide" | "dash" | false,
    delta: number,
    eyeHeight: number,
  ) => boolean | undefined;
  tileSize?: number;
  eyeHeight?: number;
  radius?: number;
  moveSpeed?: number;
  sprintMultiplier?: number;
  acceleration?: number;
  deceleration?: number;
  /** Horizontal steer response while airborne with input held. */
  airAcceleration?: number;
  /** Horizontal coast decay while airborne with no input. */
  airDeceleration?: number;
  cameraMotion?: number;
  ceilingHeight?: number;
  jumpSpeed?: number;
  gravity?: number;
  /** Extra jumps after leaving the ground (1 = double jump). */
  maxAirJumps?: number;
  onLockChange?: (locked: boolean, message: string) => void;
}

export class FirstPersonController {
  readonly camera: THREE.PerspectiveCamera;
  readonly domElement: HTMLElement;
  readonly position = new THREE.Vector3();

  private baseFov: number;
  private readonly tileSize: number;
  private readonly eyeHeight: number;
  private readonly radius: number;
  private readonly lockedGate: ControllerOptions["lockedGate"];
  private crossingEnemy = false;
  private readonly constrainMovement: ControllerOptions["constrainMovement"];
  private readonly moveSpeed: number;
  speedScale = 1;
  private readonly sprintMultiplier: number;
  private readonly acceleration: number;
  private readonly deceleration: number;
  private readonly airAcceleration: number;
  private readonly airDeceleration: number;
  private readonly onLockChange: (locked: boolean, message: string) => void;
  private cameraMotion: number;
  private criticalMovementDrift = 0;
  private surfaceSpeedScale = 1;
  private surfaceTraction = 1;
  private mobilityBoostActive = false;
  private slowCurseActive = false;
  private yawBias = 0;
  private sensitivityScale = 1;
  private readonly verticalConfig: VerticalMotionConfig;
  private readonly verticalState: VerticalMotionState;
  private running = false;
  private slideSpeed = 0;
  private slideDepth = 0;
  private tapReady = false;
  private runBlocked = 0;
  private carry = 0;
  private slick = false;
  private readonly slideDirection = new THREE.Vector3();
  private dashCooldown = 0;
  private readonly dashDirection = new THREE.Vector3();
  private readonly wallJumpState = createWallJumpState();
  private readonly wallJumpContact: WallJumpContact = {
    touching: false,
    normalX: 0,
    normalZ: 0,
    climbable: false,
  };
  private readonly wallJumpFrame: WallJumpFrame = {
    delta: 0,
    jumpRequested: false,
    grounded: true,
    velocityX: 0,
    velocityZ: 0,
    eyeY: 0,
    ceilingEyeY: 0,
    contact: this.wallJumpContact,
  };
  private readonly wallJumpResult: WallJumpResult = {
    jumped: false,
    velocityX: 0,
    velocityZ: 0,
    verticalSpeed: 0,
    normalX: 0,
    normalZ: 0,
  };
  private readonly wallNormals = { x: 0, z: 0 };
  private dungeon: DungeonData | null = null;
  private readonly blockedCells = new Set<number>();
  private solidColliders: WorldCollider[] = [];
  private solidColliderIndex: WorldColliderSpatialIndex | null = null;
  /**
   * Prop colliders the player has already cleared with their feet while airborne.
   * Kept until the player is grounded and free of that footprint so landing on a
   * crate mid-vault does not re-trap the capsule inside the solid.
   */
  private readonly vaultedColliderIds = new Set<number>();
  private readonly nearbyColliderIds: number[] = [];
  /** Scratch list rebuilt each move — no per-frame allocation growth beyond capacity. */
  private activeColliders: WorldCollider[] = [];
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly velocity = new THREE.Vector2();
  /** Separate decay impulse for hit knockback (XZ; y slot = Z). */
  private readonly knockVel = new THREE.Vector2();
  private lookYaw = 0;
  private lookPitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  /** When > 0, yaw uses this damp response instead of mouse look response. */
  private snapTurnLookResponse = 0;
  private stridePhase = 0;
  private stepWeight = 0;
  private limp = 0;
  private elapsed = 0;
  private landingDip = 0;
  /** Smoothed camera roll while strafing (radians, Z in YXZ euler). */
  private strafeLean = 0;
  private readonly cameraMotionInput: CameraMotionInput = {
    delta: 0,
    moved: false,
    sprinting: false,
    reducedMotion: false,
    motionScale: 0,
    velocityX: 0,
    velocityZ: 0,
    rightX: 0,
    rightZ: 0,
    maxSpeed: 1,
    stridePhase: 0,
    elapsed: 0,
    landingDip: 0,
    strafeLean: 0,
    currentFov: 0,
    baseFov: 0,
    mobilityBoost: false,
  };
  private readonly cameraMotionProjection: CameraMotionProjection = {
    rightOffset: 0,
    verticalOffset: 0,
    landingDip: 0,
    roll: 0,
    fov: 0,
  };
  private bodycamEnabled = false;
  private bodycamLensStrength = BODYCAM_LENS_DEFAULT;
  private readonly bodycamRig = new BodycamCameraRig();
  private readonly bodycamInput: BodycamCameraInput = {
    delta: 0,
    moved: false,
    grounded: true,
    sprinting: false,
    sliding: false,
    dashing: false,
    slideDepth: 0,
    reducedMotion: false,
    motionScale: 0,
    stepWeight: 0,
    stridePhase: 0,
    limp: 0,
    lookYaw: 0,
    lookPitch: 0,
    turnRate: 0,
    velocityX: 0,
    velocityZ: 0,
    maxSpeed: 1,
    footstep: false,
    landed: false,
    landingSpeed: 0,
    jumped: false,
    wallJumped: false,
    wallJumpSide: 0,
    slideStarted: false,
    dashStarted: false,
    wallTight: false,
    mobilityBoost: false,
  };
  private locked = false;
  private enabled = true;
  private distanceTravelled = 0;
  private readonly lastCell: GridCell = { x: 0, y: 0 };
  private hasLastCell = false;
  /**
   * Cell computed during update(); reused by getState() so we never call
   * worldToGrid twice per frame. Stays null when the controller has no dungeon.
   */
  private readonly currentCell: GridCell = { x: 0, y: 0 };
  private readonly movementDelta = { x: 0, z: 0 };
  private readonly collisionVerticalRange: VerticalCollisionRange = { minY: 0, maxY: 0 };
  private readonly isBlockedCell = (cell: GridCell): boolean =>
    this.blockedCells.has(cell.y * 65536 + cell.x);
  // Hot-path scratch — getState() mutates these in place instead of allocating.
  private readonly stateScratch: ControllerState = {
    locked: false,
    position: { x: 0, y: 0, z: 0 },
    cell: null,
    distanceTravelled: 0,
    speed: 0,
    velocityX: 0,
    velocityZ: 0,
    moving: false,
    sprinting: false,
    sliding: false,
    dashing: false,
    slideDepth: 0,
    stamina: 1,
    staminaExhausted: false,
    stridePhase: 0,
    cameraMotion: 0,
    lookYaw: 0,
    lookPitch: 0,
    grounded: true,
    jumping: false,
    verticalSpeed: 0,
    landingSpeed: 0,
    jumpHeight: 0,
    intents: [],
  };
  /** Cached reduced-motion query (matchMedia per frame is wasteful). */
  private readonly reducedMotionQuery = motionPreference;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    options: ControllerOptions = {},
  ) {
    this.camera = camera;
    this.baseFov = camera.fov;
    this.domElement = domElement;
    this.tileSize = options.tileSize ?? 2.4;
    this.eyeHeight = options.eyeHeight ?? PLAYER_COMBAT_EYE_HEIGHT;
    this.radius = options.radius ?? 0.32;
    this.lockedGate = options.lockedGate;
    this.constrainMovement = options.constrainMovement;
    this.moveSpeed = options.moveSpeed ?? 5.1;
    this.sprintMultiplier = options.sprintMultiplier ?? 1.55;
    this.acceleration = options.acceleration ?? 24;
    this.deceleration = options.deceleration ?? 28;
    // Air steer is intentional: redirect quickly toward held WASD, coast when released.
    this.airAcceleration = options.airAcceleration ?? 22;
    this.airDeceleration = options.airDeceleration ?? 2.4;
    this.cameraMotion = options.cameraMotion ?? 0.72;
    this.verticalConfig = {
      eyeHeight: this.eyeHeight,
      floorEyeY: this.eyeHeight - FOOT_CLEARANCE,
      ceilingHeight: options.ceilingHeight ?? 4.4,
      headClearance: 0.18,
      gravity: options.gravity ?? 17,
      jumpSpeed: options.jumpSpeed ?? 5.8,
      maxAirJumps: options.maxAirJumps ?? 1,
    };
    this.verticalState = createVerticalMotionState(this.eyeHeight, this.verticalConfig.maxAirJumps);
    this.onLockChange = options.onLockChange ?? (() => undefined);
    document.addEventListener("pointerlockchange", this.handlePointerLockChange);
    document.addEventListener("pointerlockerror", this.handlePointerLockError);
  }

  private stair?: StairLanding;

  setDungeon(dungeon: DungeonData, entranceYaw?: number): void {
    this.dungeon = dungeon;
    this.stair = dungeon.floor?.index ? stairLanding(dungeon) : undefined;
    const spawn = gridToWorld(dungeon, dungeon.spawn, this.tileSize);
    const exit = gridToWorld(dungeon, dungeon.exit, this.tileSize);
    this.position.set(spawn.x, this.eyeHeight, spawn.z);
    this.velocity.set(0, 0);
    this.knockVel.set(0, 0);
    this.surfaceSpeedScale = 1;
    this.surfaceTraction = 1;
    this.mobilityBoostActive = false;
    this.slowCurseActive = false;
    this.yawBias = 0;
    this.sensitivityScale = 1;
    this.vaultedColliderIds.clear();
    resetVerticalMotion(this.verticalState, this.eyeHeight, this.verticalConfig.maxAirJumps);
    resetWallJumpState(this.wallJumpState);
    this.wallJumpContact.touching = false;
    this.wallJumpContact.climbable = false;
    this.running = false;
    this.tapReady = false;
    this.slideSpeed = this.slideDepth = this.carry = this.runBlocked = 0;
    this.slick = false;
    this.dashCooldown = 0;
    this.landingDip = 0;
    this.distanceTravelled = 0;
    this.currentCell.x = dungeon.spawn.x;
    this.currentCell.y = dungeon.spawn.y;
    this.lastCell.x = dungeon.spawn.x;
    this.lastCell.y = dungeon.spawn.y;
    this.hasLastCell = true;
    this.lookPitch = 0;
    this.lookYaw = entranceYaw ?? Math.atan2(-(exit.x - spawn.x), -(exit.z - spawn.z));
    this.targetPitch = this.lookPitch;
    this.targetYaw = this.lookYaw;
    this.stridePhase = 0;
    this.stepWeight = 0;
    this.elapsed = 0;
    this.strafeLean = 0;
    this.bodycamRig.resetHistory();
    this.euler.set(this.lookPitch, this.lookYaw, 0, "YXZ");
    this.camera.quaternion.setFromEuler(this.euler);
    this.syncCameraPosition();
  }

  /** Change the local coordinate frame at the sill. Preserve the actual step,
   * including its overshoot, camera offsets, look target and momentum. */
  crossFloor(
    dungeon: DungeonData,
    gate: THREE.Vector3Like,
    yaw: number,
    landing: StairLanding,
    from: THREE.Vector3,
  ) {
    this.dungeon = dungeon;
    this.stair = landing;
    const angle = landing.yaw - yaw;
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const rebase = (v: THREE.Vector3) => {
      v.sub(gate).applyQuaternion(turn);
      v.x += landing.anchor.x;
      v.z += landing.anchor.z;
    };
    rebase(this.position);
    rebase(this.camera.position);
    rebase(from);
    const height = landing.elevation(this.position);
    this.position.y += height;
    this.camera.position.y += height;
    from.y += landing.elevation(from);
    this.camera.quaternion.premultiply(turn);
    this.lookYaw += angle;
    this.targetYaw += angle;
    const zero = new THREE.Vector2();
    this.velocity.rotateAround(zero, -angle);
    this.knockVel.rotateAround(zero, -angle);
    this.slideDirection.applyQuaternion(turn);
    this.dashDirection.applyQuaternion(turn);
    this.wallJumpContact.touching = false;
    this.wallJumpContact.climbable = false;
    worldToGridInto(dungeon, this.position, this.tileSize, this.currentCell);
    this.hasLastCell = false;
  }

  /** Keep old saves beside changed scenery. Do not relax exact placement for other callers. */
  restoreSavedPose(pose: ControllerPose): boolean {
    if (this.restorePose(pose)) return true;
    const gate = this.lockedGate?.();
    if (
      !this.dungeon ||
      (gate && overlapsWorldCollider(pose, this.radius, gate)) ||
      !canOccupy(this.dungeon, pose, this.tileSize, this.radius, this.isBlockedCell)
    )
      return false;
    const gap = this.radius + 1e-5; // Tangency still counts as overlap.
    for (const box of this.solidColliders) {
      const dx = pose.x - THREE.MathUtils.clamp(pose.x, box.minX, box.maxX);
      const dz = pose.z - THREE.MathUtils.clamp(pose.z, box.minZ, box.maxZ);
      const distance = Math.hypot(dx, dz);
      if (distance > this.radius) continue;
      if (distance > 0) {
        // Follow the contact normal, including at corners. Recheck the whole body.
        const step = (gap - distance) / distance;
        if (this.restorePose({ ...pose, x: pose.x + dx * step, z: pose.z + dz * step }))
          return true;
      } else {
        // A thin obstacle can now cover the centre. Try its nearest free face first.
        const exits = [
          { x: box.minX - gap, z: pose.z },
          { x: box.maxX + gap, z: pose.z },
          { x: pose.x, z: box.minZ - gap },
          { x: pose.x, z: box.maxZ + gap },
        ];
        const shift = (p: { x: number; z: number }) => Math.hypot(p.x - pose.x, p.z - pose.z);
        exits.sort((a, b) => shift(a) - shift(b));
        for (const exit of exits) {
          if (shift(exit) > 2 * gap) break;
          if (this.restorePose({ ...pose, ...exit })) return true;
        }
      }
    }
    return false;
  }

  /**
   * Place the player at a saved pose after setDungeon. Keeps dungeon collision
   * bindings; only body, look, and distance resume.
   */
  restorePose(pose: ControllerPose): boolean {
    if (!this.dungeon) return false;
    const restoreColliders = this.solidColliderIndex
      ? this.solidColliderIndex.queryAroundInto(pose, this.radius, this.activeColliders)
      : this.solidColliders;
    const gate = this.lockedGate?.();
    if (gate && overlapsWorldCollider(pose, this.radius, gate)) return false;
    const restored = resolveRestorableControllerPose(this.dungeon, pose, {
      tileSize: this.tileSize,
      eyeHeight: this.eyeHeight,
      radius: this.radius,
      headClearance: this.verticalConfig.headClearance,
      isBlockedCell: this.isBlockedCell,
      colliders: restoreColliders,
    });
    if (!restored) return false;
    this.slideDepth =
      this.dungeon.hiddenRoom &&
      inBreach(this.dungeon, this.dungeon.hiddenRoom, restored, this.tileSize, this.radius)
        ? 1
        : 0;
    this.slideSpeed = 0;
    this.position.set(restored.x, restored.y, restored.z);
    this.velocity.set(0, 0);
    this.knockVel.set(0, 0);
    this.vaultedColliderIds.clear();
    resetVerticalMotion(
      this.verticalState,
      restored.y - (this.stair?.elevation(restored) ?? 0),
      this.verticalConfig.maxAirJumps,
    );
    resetWallJumpState(this.wallJumpState);
    this.wallJumpContact.touching = false;
    this.wallJumpContact.climbable = false;
    this.landingDip = 0;
    this.distanceTravelled = restored.distanceTravelled;
    this.lookYaw = restored.yaw;
    this.lookPitch = restored.pitch;
    this.targetYaw = restored.yaw;
    this.targetPitch = restored.pitch;
    this.stridePhase = 0;
    this.stepWeight = 0;
    this.strafeLean = 0;
    this.bodycamRig.resetHistory();
    worldToGridInto(this.dungeon, this.position, this.tileSize, this.currentCell);
    this.lastCell.x = this.currentCell.x;
    this.lastCell.y = this.currentCell.y;
    this.hasLastCell = true;
    this.euler.set(this.lookPitch, this.lookYaw, 0, "YXZ");
    this.camera.quaternion.setFromEuler(this.euler);
    this.syncCameraPosition();
    return true;
  }

  setBlockedCells(cells: readonly GridCell[]): void {
    this.blockedCells.clear();
    for (const cell of cells) this.blockedCells.add(cell.y * 65536 + cell.x);
  }

  setSolidColliders(colliders: readonly WorldCollider[]): void {
    this.solidColliders = colliders.map((collider) => ({ ...collider }));
    this.solidColliderIndex = new WorldColliderSpatialIndex(this.solidColliders, this.tileSize * 2);
    this.vaultedColliderIds.clear();
    this.activeColliders = [];
  }

  continueStride(phase: number) {
    this.stridePhase = phase;
    this.bodycamRig.resetHistory();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stateScratch.intents.length = 0;
      this.running = false;
      this.tapReady = false;
      this.slideSpeed = this.carry = 0;
      this.dashDirection.set(0, 0, 0);
      this.velocity.set(0, 0);
      this.knockVel.set(0, 0);
      this.targetYaw = this.lookYaw;
      this.targetPitch = this.lookPitch;
      this.snapTurnLookResponse = 0;
    }
  }

  /**
   * Instant XZ push (unit direction preferred). Used when enemies land a hit.
   * strength is m/s impulse; decays independently of walk input.
   */
  applyKnockback(dirX: number, dirZ: number, strength = 9.2): void {
    const len = Math.hypot(dirX, dirZ);
    let nx = dirX;
    let nz = dirZ;
    if (len < 1e-4) {
      // Fall back to camera rear if source and player overlap.
      nx = Math.sin(this.lookYaw);
      nz = Math.cos(this.lookYaw);
    } else {
      nx /= len;
      nz /= len;
    }
    this.knockVel.x += nx * strength;
    this.knockVel.y += nz * strength;
    // Cap so stacked hits stay readable, not teleporty.
    const knockLen = this.knockVel.length();
    if (knockLen > 14) this.knockVel.multiplyScalar(14 / knockLen);
  }

  setFieldOfView(degrees: number) {
    this.baseFov = degrees;
    this.camera.fov = this.resolveBaseFov();
    this.camera.updateProjectionMatrix();
  }

  get bodycam(): boolean {
    return this.bodycamEnabled;
  }

  get bodycamPose(): Readonly<BodycamCameraPose> {
    return this.bodycamRig.pose;
  }

  setBodycam(
    enabled: boolean,
    lensStrength = this.bodycamLensStrength,
    reducedMotion?: boolean,
  ): void {
    const nextEnabled = enabled === true;
    const nextLens = Number.isFinite(lensStrength)
      ? THREE.MathUtils.clamp(lensStrength, 0, 1)
      : BODYCAM_LENS_DEFAULT;
    const reduced = reducedMotion ?? this.reducedMotionQuery.matches;
    const nextFov = computeBodycamLens(nextEnabled, nextLens, this.baseFov, reduced).renderFov;
    const changed =
      nextEnabled !== this.bodycamEnabled ||
      nextLens !== this.bodycamLensStrength ||
      Math.abs(nextFov - this.camera.fov) > 0.001;
    this.bodycamEnabled = nextEnabled;
    this.bodycamLensStrength = nextLens;
    if (!nextEnabled || reduced) this.bodycamRig.resetHistory();
    if (changed) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
      this.euler.set(
        this.lookPitch,
        this.lookYaw,
        nextEnabled && !reduced ? this.bodycamRig.pose.roll : 0,
        "YXZ",
      );
      this.camera.quaternion.setFromEuler(this.euler);
      this.syncCameraPosition(reduced);
    }
  }

  kickBodycamRecoil(side: number, reducedMotion: boolean): void {
    if (!this.bodycamEnabled) return;
    this.bodycamRig.kickRecoil(side, this.cameraMotion, reducedMotion);
  }

  nudgeBodycamReload(reducedMotion: boolean): void {
    if (!this.bodycamEnabled) return;
    this.bodycamRig.nudgeReload(this.cameraMotion, reducedMotion);
  }

  private resolveBaseFov(): number {
    return computeBodycamLens(
      this.bodycamEnabled,
      this.bodycamLensStrength,
      this.baseFov,
      this.reducedMotionQuery.matches,
    ).renderFov;
  }

  setCameraMotion(value: number): void {
    this.cameraMotion = THREE.MathUtils.clamp(value, 0, 1);
  }

  setCriticalMovementDrift(value: number, limp = 0): void {
    this.limp = limp;
    this.criticalMovementDrift = THREE.MathUtils.clamp(value, -0.1, 0.1);
  }

  setSurfaceMovement(speedScale: number, traction: number, slick = false): void {
    this.slick = slick;
    this.surfaceSpeedScale = THREE.MathUtils.clamp(speedScale, 0.45, 1.2);
    this.surfaceTraction = THREE.MathUtils.clamp(traction, 0.12, 1.2);
  }

  setMobilityBoost(active: boolean): void {
    this.mobilityBoostActive = active;
  }

  setSlowCurse(active: boolean): void {
    this.slowCurseActive = active;
  }

  /**
   * Spin affects sensitivity and yaw. The mirror acts on the final image.
   * Values are absolute (not stacked) so the host can clear them each frame.
   */
  setControlMods(mods: { yawBias?: number; sensitivityScale?: number }): void {
    this.yawBias = Number.isFinite(mods.yawBias) ? (mods.yawBias as number) : 0;
    this.sensitivityScale =
      Number.isFinite(mods.sensitivityScale) && (mods.sensitivityScale as number) > 0
        ? (mods.sensitivityScale as number)
        : 1;
  }

  /**
   * Single locomotion seam for mobility, slow, and control curses.
   * Expand-contract: setMobilityBoost / setSlowCurse / setControlMods still work.
   */
  setLocomotionMods(mods: {
    mobilityActive?: boolean;
    slowActive?: boolean;
    yawBias?: number;
    sensitivityScale?: number;
  }): void {
    if (mods.mobilityActive !== undefined) this.mobilityBoostActive = mods.mobilityActive === true;
    if (mods.slowActive !== undefined) this.slowCurseActive = mods.slowActive === true;
    this.setControlMods(mods);
  }

  requestPointerLock(): void {
    if (this.locked || !this.domElement.requestPointerLock || !this.enabled) return;
    const result = this.domElement.requestPointerLock();
    if (result?.catch)
      void result.catch(() =>
        this.onLockChange(false, "Could not capture the pointer. Click the scene to retry."),
      );
  }

  releasePointerLock(): void {
    if (document.pointerLockElement === this.domElement) void document.exitPointerLock();
  }

  update(delta: number, input: InputFrame | null): ControllerUpdate {
    const intents = this.stateScratch.intents;
    intents.length = 0;
    if (!this.dungeon || !this.enabled || !input)
      return {
        moved: false,
        changedCell: false,
        blockedX: false,
        blockedZ: false,
        cell: null,
        atExit: false,
        interactPressed: false,
        firePressed: false,
        reloadPressed: false,
        footstep: false,
        jumped: false,
        wallJumped: false,
        landed: false,
        hitCeiling: false,
        justExhausted: false,
        stamina: 1 - this.dashCooldown / PACE.dash.cooldown,
        staminaExhausted: false,
      };

    this.elapsed += delta;
    const { actions, moveX, moveY } = input;
    if (moveY) intents.push(moveY > 0 ? "forward" : "backward");
    if (moveX) intents.push(moveX > 0 ? "right" : "left");
    for (const action of DISCRETE_ACTIONS) if (actions[action].held) intents.push(action);
    const previousYaw = this.lookYaw;
    this.targetYaw -= input.lookYaw * this.sensitivityScale;
    this.targetPitch = clampLookPitch(this.targetPitch + input.lookPitch * this.sensitivityScale);
    const snapTurnDirection =
      Number(actions.snapTurnRight.pressed) - Number(actions.snapTurnLeft.pressed);
    if (snapTurnDirection !== 0) {
      const snap = snapTurnDirection * SNAP_TURN_YAW;
      this.targetYaw -= snap;
      if (this.reducedMotionQuery.matches) {
        this.lookYaw -= snap;
        this.snapTurnLookResponse = 0;
      } else {
        // Animate the camera through the quarter-turn instead of hard-cutting yaw.
        this.snapTurnLookResponse = SNAP_TURN_LOOK_RESPONSE;
      }
    }
    if (Math.abs(this.yawBias) > 1e-6) {
      this.targetYaw += this.yawBias * delta;
    }

    this.lookYaw =
      this.snapTurnLookResponse > 0
        ? dampAngle(this.lookYaw, this.targetYaw, this.snapTurnLookResponse, delta)
        : this.targetYaw;
    if (this.snapTurnLookResponse > 0) {
      const remaining = Math.abs(
        Math.atan2(
          Math.sin(this.targetYaw - this.lookYaw),
          Math.cos(this.targetYaw - this.lookYaw),
        ),
      );
      if (remaining <= SNAP_TURN_SETTLE_EPSILON) {
        this.lookYaw = this.targetYaw;
        this.snapTurnLookResponse = 0;
      }
    }
    this.lookPitch = this.targetPitch;
    const rawYawStep = Math.atan2(
      Math.sin(this.lookYaw - previousYaw),
      Math.cos(this.lookYaw - previousYaw),
    );
    // Ignore sudden crossing reorientations so they never create a turn-rate spike.
    this.cameraMotionInput.turnRate =
      Math.abs(rawYawStep) > 0.7 ? 0 : rawYawStep / Math.max(0.001, delta);

    const hasIntent = moveY !== 0 || moveX !== 0;
    this.dashCooldown = Math.max(0, this.dashCooldown - delta);
    const crouch = actions.slide;
    const hole = this.dungeon.hiddenRoom;
    const tucked = hole && inBreach(this.dungeon, hole, this.position, this.tileSize, this.radius);
    const underCover = tucked || this.underLowCover();
    this.verticalConfig.floorEyeY = this.eyeHeight - FOOT_CLEARANCE + (tucked ? hole!.sill : 0);
    if (tucked) {
      // Carry the sole over the sill; upward momentum must not push
      // the camera through the return after a running jump.
      this.verticalState.velocity = Math.min(0, this.verticalState.velocity);
      this.verticalState.jumpBufferRemaining = 0;
      this.wallJumpState.jumpBufferRemaining = 0;
      this.verticalState.y = Math.max(this.verticalState.y, this.verticalConfig.floorEyeY);
    }
    const slidingPress = crouch.pressed && this.running && this.verticalState.grounded;
    if (crouch.pressed) this.tapReady = !slidingPress && !this.dashCooldown && !this.slideSpeed;
    const dashStarted =
      actions.dash.pressed &&
      hasIntent &&
      !this.dashCooldown &&
      !this.slideSpeed &&
      (this.tapReady || (!crouch.pressed && actions.dash.held));
    if (!crouch.held) this.tapReady = false;
    const jumpPressed = actions.jump.pressed && !underCover;
    const wallJumpFrame = this.wallJumpFrame;
    wallJumpFrame.delta = delta;
    wallJumpFrame.jumpRequested = jumpPressed;
    wallJumpFrame.grounded = this.verticalState.grounded;
    wallJumpFrame.velocityX = this.velocity.x;
    wallJumpFrame.velocityZ = this.velocity.y;
    wallJumpFrame.eyeY = this.verticalState.y;
    wallJumpFrame.ceilingEyeY =
      this.verticalConfig.ceilingHeight - this.verticalConfig.headClearance;
    const wallJump = stepWallJump(this.wallJumpState, wallJumpFrame, this.wallJumpResult);
    if (wallJump.jumped) {
      this.verticalState.grounded = false;
      this.verticalState.velocity = wallJump.verticalSpeed;
    }
    const verticalEvents = stepVerticalMotion(
      this.verticalState,
      delta,
      jumpPressed && !wallJump.jumped,
      this.verticalConfig,
    );
    const ordinaryJumped = (verticalEvents & VERTICAL_EVENT.jumped) !== 0;
    if (ordinaryJumped) this.wallJumpState.jumpBufferRemaining = 0;
    const jumped = ordinaryJumped || wallJump.jumped;
    const landed = (verticalEvents & VERTICAL_EVENT.landed) !== 0;
    const hitCeiling = (verticalEvents & VERTICAL_EVENT.hitCeiling) !== 0;
    if (landed) {
      this.landingDip = -Math.min(0.125, this.verticalState.landingSpeed * 0.018);
    } else if (jumped) {
      this.landingDip = wallJump.jumped ? -0.094 : -0.051;
      if (wallJump.jumped) {
        const { usedNormalX, usedNormalZ } = this.wallJumpState;
        const side = usedNormalX * Math.cos(this.lookYaw) - usedNormalZ * Math.sin(this.lookYaw);
        this.strafeLean = side * 0.062 * this.cameraMotion;
      }
    }
    this.position.y = this.verticalState.y;
    // Foot skin: slightly above true sole so floor-flush collider tops clear mid-jump.
    const feetY = this.verticalState.y - this.eyeHeight + FOOT_CLEARANCE;
    this.updateVaultedColliders(feetY);
    let blockedX = false;
    let blockedZ = false;

    this.forward.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
    this.right.crossVectors(this.forward, this.camera.up).normalize();
    this.desired.set(0, 0, 0);
    if (hasIntent) {
      this.desired.addScaledVector(this.forward, moveY).addScaledVector(this.right, moveX);
      if (Math.abs(this.criticalMovementDrift) > 0.0001) {
        const desiredX = this.desired.x;
        const desiredZ = this.desired.z;
        this.desired.x += -desiredZ * this.criticalMovementDrift;
        this.desired.z += desiredX * this.criticalMovementDrift;
        this.desired.setLength(Math.hypot(moveX, moveY));
      }
    }

    if (dashStarted) {
      this.dashCooldown = PACE.dash.cooldown;
      this.dashDirection.copy(this.desired).normalize();
      this.carry = 0;
      this.knockVel.set(0, 0);
    }
    const dashing =
      this.dashDirection.lengthSq() > 0 &&
      this.dashCooldown > PACE.dash.cooldown - PACE.dash.duration;
    if (dashing) {
      this.desired.copy(this.dashDirection);
    }
    const walkSpeed =
      this.moveSpeed *
      this.speedScale *
      this.surfaceSpeedScale *
      (this.mobilityBoostActive ? MOBILITY_BOOST_SPEED_MULTIPLIER : 1) *
      (this.slowCurseActive ? SLOW_CURSE_SPEED_MULTIPLIER : 1);
    this.runBlocked = Math.max(0, this.runBlocked - delta);
    const wantsRun = actions.run.held && moveY > 0.2 && !this.runBlocked;
    const slideStarted =
      slidingPress &&
      wantsRun &&
      this.verticalState.grounded &&
      this.dashCooldown === 0 &&
      this.velocity.length() > walkSpeed * 0.72 &&
      this.slideSpeed === 0;
    if (slideStarted) {
      this.dashDirection.setScalar(0);
      this.dashCooldown = PACE.dash.cooldown;
      this.slideSpeed = Math.max(
        this.velocity.length(),
        PACE.slide.speed * (walkSpeed / this.moveSpeed),
      );
      this.slideDirection.set(this.velocity.x, 0, this.velocity.y).normalize();
    } else if (this.slideSpeed > 0) {
      if (jumped) this.carry = this.slideSpeed;
      const drag = this.slick || this.surfaceTraction < 0.7 ? 0.63 : 1;
      this.slideSpeed -= PACE.slide.drag * delta * drag * (walkSpeed / this.moveSpeed);
      if (jumped || this.slideSpeed <= walkSpeed * 0.95) this.slideSpeed = 0;
    }
    if (landed || wallJump.jumped) this.carry = 0;
    if (this.slideSpeed > 0) {
      if (hasIntent && this.desired.dot(this.slideDirection) > 0)
        this.slideDirection.lerp(this.desired, 1 - Math.exp(-2.1 * delta)).normalize();
      this.desired.copy(this.slideDirection);
    }
    this.running = wantsRun && !crouch.held && !underCover && !this.slideSpeed && !dashing;
    const sprinting = dashing || this.running || this.slideSpeed > 0;
    const targetSpeed = dashing
      ? PACE.dash.speed
      : this.slideSpeed ||
        (hasIntent
          ? Math.max(this.carry, walkSpeed * (this.running ? this.sprintMultiplier : 1))
          : 0);
    // While airborne, steer toward the held direction so double-jumps can
    // re-commit horizontally; without input, keep air momentum (light coast).
    const airborne = !this.verticalState.grounded;
    const baseResponse = airborne
      ? targetSpeed > 0
        ? this.airAcceleration
        : this.airDeceleration
      : targetSpeed > 0
        ? this.acceleration
        : this.deceleration;
    const response =
      dashing || this.slideSpeed
        ? 100
        : this.carry && !hasIntent
          ? 0.18
          : this.running && !airborne
            ? 17 * this.surfaceTraction
            : baseResponse * this.surfaceTraction;
    this.velocity.x = THREE.MathUtils.damp(
      this.velocity.x,
      this.desired.x * targetSpeed,
      response,
      delta,
    );
    this.velocity.y = THREE.MathUtils.damp(
      this.velocity.y,
      this.desired.z * targetSpeed,
      response,
      delta,
    );
    const launch = this.wallJumpState;
    if (dashing || landed) launch.exitRemaining = 0;
    if (wallJump.jumped) {
      this.velocity.x = wallJump.velocityX;
      this.velocity.y = wallJump.velocityZ;
    } else if (launch.exitRemaining > 0) {
      // Preserve only the outward component. Tangential steering remains live.
      const nx = launch.usedNormalX;
      const nz = launch.usedNormalZ;
      const normal = this.velocity.x * nx + this.velocity.y * nz;
      const correction = Math.max(0, DEFAULT_WALL_JUMP_CONFIG.awaySpeed - normal);
      this.velocity.x += nx * correction;
      this.velocity.y += nz * correction;
    }
    // Knockback decays fast so the shove reads as a hit, not a long slide.
    this.knockVel.x = THREE.MathUtils.damp(this.knockVel.x, 0, 7.5, delta);
    this.knockVel.y = THREE.MathUtils.damp(this.knockVel.y, 0, 7.5, delta);
    if (this.knockVel.lengthSq() < 0.0004) this.knockVel.set(0, 0);

    // The raised lip invites a normal jump. Tuck on approach from
    // either side; passing along the wall must not change the stance.
    let vault = false;
    if (
      airborne &&
      hole?.sill &&
      Math.abs(wallSide(this.dungeon, hole, this.position.x, this.position.z, this.tileSize)) < 0.65
    ) {
      const t = wallDepth(this.dungeon, hole, this.position.x, this.position.z, this.tileSize);
      const toward = this.desired.x * hole.dx + this.desired.z * hole.dy;
      vault = t > -1.8 && t < BREACH_DEPTH + 1.8 && (BREACH_DEPTH / 2 - t) * toward > 0;
    }
    const low =
      vault || this.slideSpeed > 0 || crouch.held || crouch.pressed || dashing || underCover;
    this.slideDepth = THREE.MathUtils.damp(this.slideDepth, low ? 1 : 0, low ? 23 : 15, delta);
    const totalVx = this.velocity.x + this.knockVel.x;
    const totalVz = this.velocity.y + this.knockVel.y;
    const moving = totalVx * totalVx + totalVz * totalVz > 0.0025;
    let movedDistance = 0;

    if (moving || this.crossingEnemy || !this.verticalState.grounded) {
      this.movementDelta.x = totalVx * delta;
      this.movementDelta.z = totalVz * delta;
      this.collisionVerticalRange.minY = feetY;
      this.collisionVerticalRange.maxY =
        this.verticalState.y +
        this.verticalConfig.headClearance -
        PACE.slide.crouch * this.slideDepth;
      this.rebuildActiveColliders();
      const gate = this.lockedGate?.();
      if (gate) this.activeColliders.push(gate);
      const result = moveWithCollision(
        this.dungeon,
        this.position,
        this.movementDelta,
        this.tileSize,
        this.radius,
        this.isBlockedCell,
        this.activeColliders,
        this.collisionVerticalRange,
        this.wallNormals,
      );
      const wallX = result.position.x;
      const wallZ = result.position.z;
      this.crossingEnemy =
        this.constrainMovement?.(
          this.position,
          result.position,
          dashing
            ? "dash"
            : this.slideSpeed
              ? "slide"
              : this.running && this.verticalState.grounded
                ? "run"
                : false,
          delta,
          this.eyeHeight - FOOT_CLEARANCE,
        ) ?? false;
      if (
        (result.position.x !== wallX || result.position.z !== wallZ) &&
        !canOccupy(
          this.dungeon,
          result.position,
          this.tileSize,
          this.radius,
          this.isBlockedCell,
          this.activeColliders,
          this.collisionVerticalRange,
        )
      ) {
        result.position.x = this.position.x;
        result.position.z = this.position.z;
      }
      movedDistance = Math.hypot(
        result.position.x - this.position.x,
        result.position.z - this.position.z,
      );
      this.position.set(result.position.x, this.verticalState.y, result.position.z);
      this.distanceTravelled += movedDistance;
      if (delta > 0 && sprinting && movedDistance < Math.hypot(totalVx, totalVz) * delta * 0.65) {
        this.running = false;
        this.runBlocked = 0.18;
        this.slideSpeed = this.carry = 0;
        this.dashDirection.setScalar(0);
        this.velocity.set(0, 0);
      }
      if (result.position.x !== wallX || result.position.z !== wallZ) {
        this.wallNormals.x = this.wallNormals.z = 0;
      }
      blockedX = result.blockedX;
      blockedZ = result.blockedZ;
      if (blockedX) {
        this.velocity.x = 0;
        this.knockVel.x = 0;
      }
      if (blockedZ) {
        this.velocity.y = 0;
        this.knockVel.y = 0;
      }
    }
    if ((blockedX || blockedZ) && this.velocity.lengthSq() < 1e-10) this.velocity.set(0, 0);
    const contact = this.wallJumpContact;
    contact.touching = false;
    contact.climbable = false;
    if (moving) {
      const { x, z } = this.wallNormals;
      const useX = x !== 0 && (!z || Math.abs(totalVx) >= Math.abs(totalVz));
      contact.touching = blockedX || blockedZ;
      contact.climbable = !!(x || z);
      contact.normalX = useX ? x : 0;
      contact.normalZ = useX ? 0 : z;
      if ((blockedX && launch.usedNormalX) || (blockedZ && launch.usedNormalZ))
        launch.exitRemaining = 0;
    }

    const groundedTravel =
      this.verticalState.grounded && !landed && !this.slideSpeed && !dashing ? movedDistance : 0;
    const previous = this.stridePhase;
    this.stridePhase = advanceStride(
      previous,
      groundedTravel,
      delta,
      this.running,
      this.mobilityBoostActive,
      this.limp,
    );
    const footstep = footPlanted(previous, this.stridePhase);
    // Only the body settles after braking. Never ease the controls or the aim.
    const effort = Math.min(1, groundedTravel / Math.max(0.001, delta * this.moveSpeed));
    const weight = effort * (this.running ? 1.25 : 1) * (1 - this.slideDepth * 0.48);
    this.stepWeight = THREE.MathUtils.damp(this.stepWeight, weight, weight ? 14 : 11, delta);
    this.cameraMotionInput.stepWeight = this.stepWeight;
    this.cameraMotionInput.limp = this.limp;
    if (this.bodycamEnabled) {
      const bc = this.bodycamInput;
      bc.footstep = footstep;
      bc.landed = landed;
      bc.landingSpeed = this.verticalState.landingSpeed;
      bc.jumped = jumped;
      bc.wallJumped = wallJump.jumped;
      bc.wallJumpSide = wallJump.jumped
        ? this.wallJumpState.usedNormalX * Math.cos(this.lookYaw) -
          this.wallJumpState.usedNormalZ * Math.sin(this.lookYaw)
        : 0;
      bc.slideStarted = slideStarted;
      bc.dashStarted = dashStarted;
      bc.wallTight = blockedX || blockedZ || this.wallJumpContact.touching;
    }
    if (this.stair) this.position.y += this.stair.elevation(this.position);
    this.syncCameraTransform(delta, movedDistance > 0.0001, sprinting);

    const cell = worldToGridInto(this.dungeon, this.position, this.tileSize, this.currentCell);
    const changedCell =
      !this.hasLastCell || cell.x !== this.lastCell.x || cell.y !== this.lastCell.y;
    this.lastCell.x = cell.x;
    this.lastCell.y = cell.y;
    this.hasLastCell = true;
    const interactPressed = actions.interact.pressed;
    const firePressed = actions.fire.pressed;
    return {
      moved: movedDistance > 0.0001,
      changedCell,
      blockedX,
      blockedZ,
      cell,
      atExit: cell.x === this.dungeon.exit.x && cell.y === this.dungeon.exit.y,
      interactPressed,
      firePressed,
      reloadPressed: actions.reload.pressed,
      footstep,
      jumped,
      wallJumped: wallJump.jumped,
      landed,
      hitCeiling,
      justExhausted: false,
      slideStarted,
      dashStarted,
      stamina: 1 - this.dashCooldown / PACE.dash.cooldown,
      staminaExhausted: false,
    };
  }

  getState(): ControllerState {
    const s = this.stateScratch;
    s.locked = this.locked;
    s.position.x = this.position.x;
    s.position.y = this.position.y;
    s.position.z = this.position.z;
    s.cell = this.dungeon ? this.currentCell : null;
    s.distanceTravelled = this.distanceTravelled;
    s.speed = this.velocity.length();
    s.velocityX = this.velocity.x;
    s.velocityZ = this.velocity.y;
    s.moving = this.velocity.lengthSq() > 0.0025;
    s.slideDepth = this.slideDepth;
    s.sliding = this.slideSpeed > 0;
    s.dashing =
      this.dashDirection.lengthSq() > 0 &&
      this.dashCooldown > PACE.dash.cooldown - PACE.dash.duration;
    s.sprinting = this.running || s.sliding || s.dashing;
    s.stamina = 1 - this.dashCooldown / PACE.dash.cooldown;
    s.staminaExhausted = false;
    s.stridePhase = this.stridePhase;
    s.cameraMotion = this.cameraMotion;
    s.lookYaw = this.lookYaw;
    s.lookPitch = this.lookPitch;
    s.grounded = this.verticalState.grounded;
    s.jumping = !this.verticalState.grounded;
    s.verticalSpeed = this.verticalState.velocity;
    s.landingSpeed = this.verticalState.landingSpeed;
    s.jumpHeight = this.verticalState.y - this.eyeHeight;
    return s;
  }

  dispose(): void {
    this.releasePointerLock();
    document.removeEventListener("pointerlockchange", this.handlePointerLockChange);
    document.removeEventListener("pointerlockerror", this.handlePointerLockError);
  }

  /**
   * While airborne, mark props whose tops the feet have cleared. Keep them
   * ignored until the player is free of that footprint so landing mid-vault
   * cannot re-embed the capsule.
   */
  private updateVaultedColliders(feetY: number): void {
    if (!this.verticalState.grounded) {
      const nearby = this.nearbyColliderIds;
      if (this.solidColliderIndex) {
        this.solidColliderIndex.queryAabbIndicesInto(
          this.position.x - this.tileSize,
          this.position.x + this.tileSize,
          this.position.z - this.tileSize,
          this.position.z + this.tileSize,
          nearby,
        );
      } else {
        nearby.length = 0;
        for (let index = 0; index < this.solidColliders.length; index += 1) nearby.push(index);
      }
      for (const index of nearby) {
        const collider = this.solidColliders[index]!;
        if (feetClearColliderTop(collider, feetY)) this.vaultedColliderIds.add(index);
      }
      return;
    }
    if (this.vaultedColliderIds.size === 0) return;
    for (const index of this.vaultedColliderIds) {
      const collider = this.solidColliders[index];
      if (!collider || !overlapsWorldCollider(this.position, this.radius * 1.05, collider)) {
        this.vaultedColliderIds.delete(index);
      }
    }
  }

  private underLowCover(): boolean {
    if (!this.slideDepth || !this.solidColliderIndex) return false;
    const head = this.verticalState.y + this.verticalConfig.headClearance;
    for (const box of this.solidColliderIndex.queryAroundInto(
      this.position,
      this.radius,
      this.activeColliders,
    )) {
      if (
        box.minY !== undefined &&
        box.minY > this.verticalState.y - this.eyeHeight &&
        box.minY < head &&
        overlapsWorldCollider(this.position, this.radius, box)
      )
        return true;
    }
    return false;
  }

  private rebuildActiveColliders(): void {
    const active = this.activeColliders;
    if (this.solidColliderIndex) {
      this.solidColliderIndex.querySweepInto(
        this.position,
        this.movementDelta,
        this.radius,
        active,
        this.vaultedColliderIds,
      );
      return;
    }
    active.length = 0;
    for (let index = 0; index < this.solidColliders.length; index += 1) {
      if (!this.vaultedColliderIds.has(index)) active.push(this.solidColliders[index]!);
    }
  }

  private readonly handlePointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.domElement;
    this.targetYaw = this.lookYaw;
    this.targetPitch = this.lookPitch;
    this.snapTurnLookResponse = 0;
    if (this.locked) this.domElement.focus();
    this.onLockChange(
      this.locked,
      this.locked ? "Pointer active." : "Pointer released. The run is paused.",
    );
  };

  private readonly handlePointerLockError = (): void =>
    this.onLockChange(false, "The browser blocked the pointer. Click the scene to retry.");
  private syncCameraPosition(reducedMotion?: boolean): void {
    this.camera.position.copy(this.position);
    this.camera.position.y -= PACE.slide.crouch * this.slideDepth;
    if (this.bodycamEnabled) {
      const drop = bodycamChestDrop(this.slideDepth);
      const forward = BODYCAM_CHEST_FORWARD_RADIUS * 0.35;
      this.camera.position.x -= Math.sin(this.lookYaw) * forward;
      this.camera.position.z -= Math.cos(this.lookYaw) * forward;
      this.camera.position.y -= drop;
      const fov = computeBodycamLens(
        this.bodycamEnabled,
        this.bodycamLensStrength,
        this.baseFov,
        reducedMotion ?? this.reducedMotionQuery.matches,
      ).renderFov;
      if (Math.abs(fov - this.camera.fov) > 0.001) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  private syncCameraTransform(delta: number, moved: boolean, sprinting: boolean): void {
    if (this.bodycamEnabled) {
      const reduced = this.reducedMotionQuery.matches;
      const maxSpeed = this.moveSpeed * this.sprintMultiplier;
      const bc = this.bodycamInput;
      bc.delta = delta;
      bc.moved = moved;
      bc.grounded = this.verticalState.grounded;
      bc.sprinting = sprinting;
      bc.sliding = this.slideSpeed > 0;
      bc.dashing =
        this.dashDirection.lengthSq() > 0 &&
        this.dashCooldown > PACE.dash.cooldown - PACE.dash.duration;
      bc.slideDepth = this.slideDepth;
      bc.reducedMotion = reduced;
      bc.motionScale = this.cameraMotion;
      bc.stepWeight = this.stepWeight;
      bc.stridePhase = this.stridePhase;
      bc.limp = this.limp;
      bc.lookYaw = this.lookYaw;
      bc.lookPitch = this.lookPitch;
      bc.turnRate = this.cameraMotionInput.turnRate ?? 0;
      bc.velocityX = this.velocity.x;
      bc.velocityZ = this.velocity.y;
      bc.maxSpeed = maxSpeed;
      bc.mobilityBoost = this.mobilityBoostActive;
      const pose = this.bodycamRig.step(bc);
      this.landingDip = THREE.MathUtils.damp(this.landingDip, 0, 13, delta);
      this.strafeLean = pose.roll;
      this.camera.position
        .copy(this.position)
        .addScaledVector(this.right, pose.rightOffset)
        .addScaledVector(this.forward, pose.forwardOffset);
      this.camera.position.y += pose.verticalOffset - PACE.slide.crouch * this.slideDepth;
      // Only Z roll is written before stepRun; aim direction stays strictly on (lookYaw, lookPitch).
      this.euler.set(this.lookPitch, this.lookYaw, pose.roll, "YXZ");
      this.camera.quaternion.setFromEuler(this.euler);
      const effectiveBaseFov = this.resolveBaseFov();
      const speedRatio = THREE.MathUtils.clamp(
        this.velocity.length() / Math.max(0.001, maxSpeed),
        0,
        1,
      );
      const stride = moved ? speedRatio : 0;
      const boostKick = this.mobilityBoostActive ? (sprinting ? 6 : 3.5) * stride : 0;
      const targetFov =
        reduced || this.cameraMotion <= 0
          ? effectiveBaseFov
          : Math.min(
              110,
              effectiveBaseFov +
                ((sprinting ? 2.2 * stride : stride * 0.5) + boostKick) * this.cameraMotion,
            );
      const nextFov =
        reduced || this.cameraMotion <= 0
          ? effectiveBaseFov
          : THREE.MathUtils.damp(this.camera.fov, targetFov, sprinting ? 18 : 10, delta);
      if (reduced ? nextFov !== this.camera.fov : Math.abs(nextFov - this.camera.fov) > 0.001) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const input = this.cameraMotionInput;
    input.delta = delta;
    input.moved = moved;
    input.sprinting = sprinting;
    input.reducedMotion = this.reducedMotionQuery.matches;
    input.motionScale = this.cameraMotion;
    input.velocityX = this.velocity.x;
    input.velocityZ = this.velocity.y;
    input.rightX = this.right.x;
    input.rightZ = this.right.z;
    input.maxSpeed = this.moveSpeed * this.sprintMultiplier;
    input.stridePhase = this.stridePhase;
    input.elapsed = this.elapsed;
    input.landingDip = this.landingDip;
    input.strafeLean = this.strafeLean;
    input.currentFov = this.camera.fov;
    input.baseFov = this.baseFov;
    input.mobilityBoost = this.mobilityBoostActive;
    const projection = stepCameraMotion(input, this.cameraMotionProjection);

    this.landingDip = projection.landingDip;
    this.strafeLean = projection.roll;
    this.camera.position.copy(this.position).addScaledVector(this.right, projection.rightOffset);
    this.camera.position.y += projection.verticalOffset - PACE.slide.crouch * this.slideDepth;
    this.euler.set(
      this.lookPitch,
      this.lookYaw,
      this.strafeLean +
        (input.reducedMotion || !this.slideSpeed ? 0 : this.slideDepth * 0.068 * this.cameraMotion),
      "YXZ",
    );
    this.camera.quaternion.setFromEuler(this.euler);
    if (
      input.reducedMotion
        ? projection.fov !== this.camera.fov
        : Math.abs(projection.fov - this.camera.fov) > 0.001
    ) {
      this.camera.fov = projection.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}

export function dampAngle(
  current: number,
  target: number,
  response: number,
  delta: number,
): number {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * (1 - Math.exp(-response * delta));
}

export function clampLookPitch(value: number): number {
  return THREE.MathUtils.clamp(value, -MAX_LOOK_PITCH, MAX_LOOK_PITCH);
}

/**
 * Map world-space walk velocity onto camera roll.
 * Positive lateral speed (along camera right) leans into the right (negative Z).
 */
