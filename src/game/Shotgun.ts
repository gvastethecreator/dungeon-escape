import { ITEM_RULES } from "./ItemRules";
/**
 * Runtime rules for the chest shotgun: six shells, pump after every shot, cone hitscan.
 * Presentation stays in the viewmodel; this module owns ammo and hit tests.
 */

export const SHOTGUN_SHELLS = 6;
/** Distance where the upper barrel and visual trails meet the eye ray. */
export const SHOTGUN_ZERO_DISTANCE = 4.5;
/** Horizontal + vertical reach of one blast (meters). */
export const SHOTGUN_RANGE = 9.2;
/** Half-angle of the pellet cone (radians). ~18°. */
export const SHOTGUN_CONE_HALF_ANGLE = 0.314;
export const SHOTGUN_CONE_COS = Math.cos(SHOTGUN_CONE_HALF_ANGLE);
/** Visible pellets per blast. Combat stays hitscan; these are presentation. */
export const SHOTGUN_PELLET_COUNT = 10;
/** Broader incendiary blast reach and cone (~30° half-angle). */
export const FIRE_SHELL_RANGE = 11.4;
export const FIRE_SHELL_CONE_HALF_ANGLE = 0.52;
export const FIRE_SHELL_CONE_COS = Math.cos(FIRE_SHELL_CONE_HALF_ANGLE);
export const FIRE_SHELL_PELLET_COUNT = 16;
export type ShotgunShellKind = "standard" | "fire";
/** Seconds for a pellet to cover `SHOTGUN_RANGE`. */
export const SHOTGUN_PELLET_TRAVEL_SECONDS = 0.1;
/** Pump delay between shots. */
export const SHOTGUN_PUMP_SECONDS = 0.78;
/** Rack sound starts on the first pull. */
export const SHOTGUN_PUMP_SOUND_DELAY = 0.22;
export const SHOTGUN_MIN_PHASE_VISIBILITY = 0.04;
export const SHOTGUN_ENEMY_REACH_MIN = 0.28;
export const SHOTGUN_ENEMY_REACH_SCALE = 0.2;

export interface ShotgunState {
  armed: boolean;
  spare: number;
  /** Floor rule only. Saves still contain a finite, full reserve. */
  unlimited?: boolean;
  load: number;
  shells: number;
  /** Incendiary shells loaded at the front of the tube (fired first). */
  fireLoaded: number;
  /** Incendiary shells carried in pouch (unarmed or across floors); never infinite. */
  fireSpare: number;
  /** True while the active reload cycle is seating an incendiary shell. */
  loadingFire?: boolean;
  /** Kind of the most recently fired shot. */
  lastShotKind?: ShotgunShellKind;
  pumpSeconds: number;
}

export interface ShotgunEnemyPose {
  defeated: boolean;
  scaleX: number;
  scaleY: number;
  phaseVisibility: number;
  position: { x: number; y: number; z: number };
  baseScaleX?: number;
  baseScaleY?: number;
}

export function createShotgunState(): ShotgunState {
  return {
    armed: false,
    spare: 0,
    load: 0,
    shells: 0,
    fireLoaded: 0,
    fireSpare: 0,
    pumpSeconds: 0,
  };
}

export function fireShellTotal(state: ShotgunState): number {
  return state.fireLoaded + state.fireSpare;
}

export function canCollectFireShell(state: ShotgunState): boolean {
  return fireShellTotal(state) < ITEM_RULES.fireShellLimit;
}

export function isNextShotFireShell(state: ShotgunState): boolean {
  return state.shells > 0 && state.fireLoaded > 0;
}

/**
 * Collect finite incendiary shells. When armed, feeds them directly into the
 * front of the tube without losing displaced ordinary shells.
 */
export function collectFireShell(
  state: ShotgunState,
  count: number = ITEM_RULES.fireShell,
): number {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  const space = Math.max(0, ITEM_RULES.fireShellLimit - fireShellTotal(state));
  const added = Math.min(safeCount, space);
  if (added <= 0) return 0;
  if (!state.armed) {
    state.fireSpare += added;
    return added;
  }
  for (let i = 0; i < added; i += 1) {
    if (state.shells < SHOTGUN_SHELLS) {
      state.shells += 1;
      state.fireLoaded += 1;
    } else if (state.fireLoaded < SHOTGUN_SHELLS) {
      state.fireLoaded += 1;
      if (!state.unlimited) state.spare = Math.min(reserveCapacity(state), state.spare + 1);
    } else {
      state.fireSpare += 1;
    }
  }
  if (state.shells >= SHOTGUN_SHELLS && state.fireSpare === 0) {
    state.load = 0;
    delete state.loadingFire;
  }
  return added;
}

/** Picking up a shotgun always restores a full tube and chambers any carried fire shells. */
export function activateShotgun(state: ShotgunState): void {
  state.armed = true;
  const chamber = Math.min(SHOTGUN_SHELLS, ITEM_RULES.fireShellLimit, Math.max(0, state.fireSpare));
  state.fireLoaded = chamber;
  state.fireSpare = Math.max(0, state.fireSpare - chamber);
  state.spare = Math.min(reserveCapacity(state), state.spare + ITEM_RULES.starterShells + chamber);
  state.load = 0;
  delete state.loadingFire;
  state.shells = SHOTGUN_SHELLS;
  state.pumpSeconds = 0;
}

/** A request during the pump waits for the action to close. */
export function reloadShotgun(state: ShotgunState): void {
  if (!state.armed || state.load) return;
  const canFill = state.shells < SHOTGUN_SHELLS && (state.fireSpare > 0 || state.spare > 0);
  const canChamberFire =
    state.shells === SHOTGUN_SHELLS && state.fireSpare > 0 && state.fireLoaded < SHOTGUN_SHELLS;
  if (canFill || canChamberFire) {
    state.load = ITEM_RULES.loadSeconds;
    if (state.fireSpare > 0) state.loadingFire = true;
    else delete state.loadingFire;
  }
}

export function tickShotgun(state: ShotgunState, delta: number): void {
  if (!Number.isFinite(state.shells) || state.shells < 0) state.shells = 0;
  if (!Number.isFinite(state.fireLoaded) || state.fireLoaded < 0) state.fireLoaded = 0;
  if (!Number.isFinite(state.fireSpare) || state.fireSpare < 0) state.fireSpare = 0;
  state.fireLoaded = Math.min(state.fireLoaded, state.shells, ITEM_RULES.fireShellLimit);
  state.fireSpare = Math.min(state.fireSpare, ITEM_RULES.fireShellLimit - state.fireLoaded);
  const safeDelta = Number.isFinite(delta) ? Math.max(0, delta) : 0;
  const elapsed = Math.max(0, safeDelta - state.pumpSeconds);
  state.pumpSeconds = Math.max(
    0,
    (Number.isFinite(state.pumpSeconds) ? state.pumpSeconds : 0) - safeDelta,
  );
  const canContinue = () =>
    state.armed &&
    ((state.shells < SHOTGUN_SHELLS && (state.fireSpare > 0 || state.spare > 0)) ||
      (state.shells === SHOTGUN_SHELLS &&
        state.fireSpare > 0 &&
        state.fireLoaded < SHOTGUN_SHELLS));
  if (!state.load || !canContinue()) {
    state.load = 0;
    delete state.loadingFire;
    return;
  }
  state.load -= elapsed;
  while (state.load <= 0) {
    if (
      state.fireSpare > 0 &&
      state.fireLoaded < ITEM_RULES.fireShellLimit &&
      (state.shells < SHOTGUN_SHELLS || state.fireLoaded < SHOTGUN_SHELLS)
    ) {
      state.fireSpare -= 1;
      state.fireLoaded += 1;
      if (state.shells < SHOTGUN_SHELLS) state.shells += 1;
      else if (!state.unlimited) state.spare = Math.min(reserveCapacity(state), state.spare + 1);
    } else if (state.shells < SHOTGUN_SHELLS && state.spare > 0) {
      state.shells += 1;
      if (!state.unlimited) state.spare -= 1;
    } else {
      state.load = 0;
      delete state.loadingFire;
      break;
    }
    if (!canContinue()) {
      state.load = 0;
      delete state.loadingFire;
      break;
    }
    if (state.fireSpare > 0) state.loadingFire = true;
    else delete state.loadingFire;
    state.load += ITEM_RULES.loadSeconds;
  }
}

export function isShotgunEquipped(state: ShotgunState): boolean {
  return state.armed;
}

/**
 * Spend one shell and start the pump, including after the last round.
 * Returns false when empty or still pumping.
 */
export function tryFireShotgun(state: ShotgunState): boolean {
  if (state.shells <= 0) {
    reloadShotgun(state);
    return false;
  }
  if (state.pumpSeconds > 0.0001) return false;
  const fire = state.fireLoaded > 0;
  state.load = 0;
  delete state.loadingFire;
  state.shells -= 1;
  if (fire) state.fireLoaded -= 1;
  state.lastShotKind = fire ? "fire" : "standard";
  state.pumpSeconds = SHOTGUN_PUMP_SECONDS;
  return true;
}

export function restoreShotgun(
  state: ShotgunState,
  shells = 0,
  pumpSeconds = 0,
  spare = 0,
  load = 0,
  armed = false,
  fireLoaded = 0,
  fireSpare = 0,
): void {
  const safeShells = Math.max(0, Math.floor(Number.isFinite(shells) ? shells : 0));
  const safePump = Math.max(0, Number.isFinite(pumpSeconds) ? pumpSeconds : 0);
  state.shells = Math.min(SHOTGUN_SHELLS, safeShells);
  state.pumpSeconds = Math.min(SHOTGUN_PUMP_SECONDS, safePump);
  state.armed = armed || state.shells > 0 || state.pumpSeconds > 0.0001 || load > 0;
  const safeFireLoaded = Math.max(0, Math.floor(Number.isFinite(fireLoaded) ? fireLoaded : 0));
  const safeFireSpare = Math.max(0, Math.floor(Number.isFinite(fireSpare) ? fireSpare : 0));
  state.fireLoaded = Math.min(state.shells, ITEM_RULES.fireShellLimit, safeFireLoaded);
  state.fireSpare = Math.min(ITEM_RULES.fireShellLimit - state.fireLoaded, safeFireSpare);
  delete state.lastShotKind;
  if (state.unlimited) {
    // Travel resets the carried gun. A resumed empty tube must still be reloaded.
    // Fire shells remain strictly finite even in Inferno.
    if (!state.armed) activateShotgun(state);
    state.spare = reserveCapacity(state);
  } else {
    state.spare = Math.min(reserveCapacity(state), Math.max(0, Math.floor(spare)));
  }
  state.load = state.spare || state.fireSpare ? load : 0;
  if (state.load > 0 && state.fireSpare > 0) state.loadingFire = true;
  else delete state.loadingFire;
}

export function reserveCapacity(state: ShotgunState) {
  return ITEM_RULES.spareLimit + (state.armed ? ITEM_RULES.starterShells : 0);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smooth01(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

export interface ShotgunRackPose {
  /** Weight transferred to the support wrist. */
  dip: number;
  /** Extra pitch down (radians). */
  pitch: number;
  /** 0 rest, 1 pump fully back. */
  pumpSlide: number;
}

/**
 * The hand pulls at 220 ms and pushes after a short hold.
 */
export function shotgunRackPose(
  pumpSeconds: number,
  out: ShotgunRackPose = { dip: 0, pitch: 0, pumpSlide: 0 },
): ShotgunRackPose {
  if (!Number.isFinite(pumpSeconds) || pumpSeconds <= 0.0001) {
    out.dip = 0;
    out.pitch = 0;
    out.pumpSlide = 0;
    return out;
  }
  const t = SHOTGUN_PUMP_SECONDS - pumpSeconds;
  const pull = smooth01((t - 0.22) / 0.123);
  const push = smooth01((t - 0.452) / 0.128);
  out.pumpSlide = pull - push;
  out.dip = smooth01((t - 0.15) / 0.17) - smooth01((t - 0.47) / 0.27);
  out.pitch = -0.058 * out.dip + 0.047 * push * (1 - smooth01((t - 0.58) / 0.19));
  // Let each end of travel land without rolling the receiver.
  const stop = Math.sin(Math.PI * smooth01((t - 0.319) / 0.092));
  out.pitch += 0.037 * stop;
  return out;
}

/**
 * Camera-forward unit vector matching FirstPersonController (Euler YXZ applied to 0,0,−1).
 * Positive pitch looks down in Three.js, so Y goes negative.
 */
export function shotgunLookDirection(
  yaw: number,
  pitch: number,
  out: { x: number; y: number; z: number } = { x: 0, y: 0, z: -1 },
): { x: number; y: number; z: number } {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  out.x = -sy * cp;
  out.y = -sp;
  out.z = -cy * cp;
  return out;
}

export function shotgunEnemyReach(enemy: ShotgunEnemyPose): number {
  const scaleX = enemy.baseScaleX ?? enemy.scaleX;
  const scaleY = enemy.baseScaleY ?? enemy.scaleY;
  const body = Math.min(scaleX, scaleY) * SHOTGUN_ENEMY_REACH_SCALE;
  return Math.max(SHOTGUN_ENEMY_REACH_MIN, body);
}

/**
 * True when the blast origin+direction kills this enemy pose.
 * Skips defeated, near-zero scale, and spectral low-visibility seats.
 */
export function shotgunHitsEnemy(
  origin: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number },
  enemy: ShotgunEnemyPose,
  range: number = SHOTGUN_RANGE,
  coneCos: number = SHOTGUN_CONE_COS,
): boolean {
  if (
    enemy.defeated ||
    enemy.scaleX <= 0.001 ||
    enemy.scaleY <= 0.001 ||
    enemy.phaseVisibility < SHOTGUN_MIN_PHASE_VISIBILITY
  ) {
    return false;
  }
  const dx = enemy.position.x - origin.x;
  const dy = enemy.position.y - origin.y;
  const dz = enemy.position.z - origin.z;
  const distance = Math.hypot(dx, dy, dz);
  const reach = shotgunEnemyReach(enemy);
  if (distance > range + reach) return false;
  if (distance <= reach) return true;
  const inv = 1 / Math.max(distance, 1e-4);
  const dot = dx * inv * direction.x + dy * inv * direction.y + dz * inv * direction.z;
  return dot >= coneCos;
}

export interface ShotgunVec3 {
  x: number;
  y: number;
  z: number;
}

function shotgunHash01(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function normalizeInto(vec: ShotgunVec3): ShotgunVec3 {
  const length = Math.hypot(vec.x, vec.y, vec.z);
  if (length < 1e-6) {
    vec.x = 0;
    vec.y = 0;
    vec.z = -1;
    return vec;
  }
  const inv = 1 / length;
  vec.x *= inv;
  vec.y *= inv;
  vec.z *= inv;
  return vec;
}

/** Camera-right from a look direction (Y-up, matches Three.js look -Z). */
export function shotgunAimRight(
  aim: ShotgunVec3,
  out: ShotgunVec3 = { x: 1, y: 0, z: 0 },
): ShotgunVec3 {
  const length = Math.hypot(aim.x, aim.y, aim.z);
  const fx = length > 1e-6 ? aim.x / length : 0;
  const fz = length > 1e-6 ? aim.z / length : -1;
  out.x = -fz;
  out.y = 0;
  out.z = fx;
  if (Math.hypot(out.x, out.z) < 1e-4) {
    out.x = 1;
    out.y = 0;
    out.z = 0;
    return out;
  }
  return normalizeInto(out);
}

/**
 * World-space muzzle in front of the right-hand viewmodel.
 * `eye` is the camera/player eye; `aim` is camera-forward.
 */
export function shotgunMuzzleWorldOrigin(
  eye: ShotgunVec3,
  aim: ShotgunVec3,
  local: ShotgunVec3,
  out: ShotgunVec3 = { x: 0, y: 0, z: 0 },
): ShotgunVec3 {
  const length = Math.hypot(aim.x, aim.y, aim.z);
  const fx = length > 1e-6 ? aim.x / length : 0;
  const fy = length > 1e-6 ? aim.y / length : 0;
  const fz = length > 1e-6 ? aim.z / length : -1;
  const { x, y, z } = eye;
  const right = shotgunAimRight(aim, out);
  // Rebuild camera up from right x forward. The visual muzzle descends with
  // the view, but combat always uses the eye ray through the reticle.
  const rx = right.x,
    rz = right.z;
  out.x = x - fx * local.z + rx * local.x - rz * fy * local.y;
  out.y = y - fy * local.z + (rz * fx - rx * fz) * local.y;
  out.z = z - fz * local.z + rz * local.x + rx * fy * local.y;
  return out;
}

/**
 * Unit direction for pellet `index` inside the combat cone.
 * Index 0 is dead-center (matches hitscan). Others fill a disk using `seed`.
 */
export function shotgunPelletDirection(
  aim: ShotgunVec3,
  index: number,
  seed = 0,
  out: ShotgunVec3 = { x: 0, y: 0, z: -1 },
  coneHalfAngle: number = SHOTGUN_CONE_HALF_ANGLE,
): ShotgunVec3 {
  const length = Math.hypot(aim.x, aim.y, aim.z);
  const fx = length > 1e-6 ? aim.x / length : 0;
  const fy = length > 1e-6 ? aim.y / length : 0;
  const fz = length > 1e-6 ? aim.z / length : -1;
  if (index <= 0) {
    out.x = fx;
    out.y = fy;
    out.z = fz;
    return out;
  }
  const right = shotgunAimRight(aim, out);
  const upX = right.y * fz - right.z * fy;
  const upY = right.z * fx - right.x * fz;
  const upZ = right.x * fy - right.y * fx;
  const radius = coneHalfAngle * Math.sqrt(shotgunHash01(seed * 1.91 + index * 19.17));
  const angle = shotgunHash01(seed * 0.73 + index * 7.91) * Math.PI * 2;
  const ox = Math.cos(angle) * Math.tan(radius);
  const oy = Math.sin(angle) * Math.tan(radius);
  out.x = fx + right.x * ox + upX * oy;
  out.y = fy + right.y * ox + upY * oy;
  out.z = fz + right.z * ox + upZ * oy;
  return normalizeInto(out);
}

export function fillShotgunPelletDirections(
  aim: ShotgunVec3,
  seed = 0,
  out: ShotgunVec3[] = [],
  count: number = SHOTGUN_PELLET_COUNT,
  coneHalfAngle: number = SHOTGUN_CONE_HALF_ANGLE,
): ShotgunVec3[] {
  for (let index = 0; index < count; index += 1) {
    const slot = out[index] ?? { x: 0, y: 0, z: -1 };
    shotgunPelletDirection(aim, index, seed, slot, coneHalfAngle);
    out[index] = slot;
  }
  out.length = count;
  return out;
}
