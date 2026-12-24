/**
 * Close-quarters arsenal: fists and kick are always ready, chests hand out the
 * rest. Pure rules (slots, ammo, cooldown, windup); hits resolve in DungeonWorld
 * and the sprite viewmodel reads the same state.
 */

export type WeaponId =
  | "fists"
  | "cleaver"
  | "sword"
  | "mace"
  | "hand-cannon"
  | "crossbow"
  | "shotgun";
export type StrikeId = WeaponId | "kick";

export interface StrikeSpec {
  readonly id: StrikeId;
  readonly label: string;
  readonly ranged: boolean;
  readonly damage: number;
  readonly range: number;
  readonly coneCos: number;
  /** Enemies one strike can damage, nearest first. */
  readonly maxTargets: number;
  /** Initial horizontal fling speed (m/s) for a standard-weight enemy. */
  readonly knockback: number;
  /** Initial upward speed (m/s); the arc sells the hit. */
  readonly lift: number;
  /** Seconds between the press and the contact frame. */
  readonly windup: number;
  /** Seconds from press until the next strike may start. */
  readonly cooldown: number;
  /** Max rounds; 0 for melee. */
  readonly ammo: number;
}

const spec = (value: StrikeSpec): StrikeSpec => Object.freeze(value);

export const STRIKES: Readonly<Record<StrikeId, StrikeSpec>> = Object.freeze({
  fists: spec({
    id: "fists",
    label: "Fists",
    ranged: false,
    damage: 1,
    range: 1.95,
    coneCos: Math.cos(0.55),
    maxTargets: 1,
    knockback: 5.5,
    lift: 1.8,
    windup: 0.06,
    cooldown: 0.3,
    ammo: 0,
  }),
  kick: spec({
    id: "kick",
    label: "Kick",
    ranged: false,
    damage: 1,
    range: 2.15,
    coneCos: Math.cos(0.65),
    maxTargets: 2,
    knockback: 13,
    lift: 3.8,
    windup: 0.1,
    cooldown: 0.62,
    ammo: 0,
  }),
  cleaver: spec({
    id: "cleaver",
    label: "Cleaver",
    ranged: false,
    damage: 2,
    range: 2.1,
    coneCos: Math.cos(0.6),
    maxTargets: 1,
    knockback: 6.5,
    lift: 2.2,
    windup: 0.09,
    cooldown: 0.36,
    ammo: 0,
  }),
  sword: spec({
    id: "sword",
    label: "Bastard sword",
    ranged: false,
    damage: 3,
    range: 2.7,
    coneCos: Math.cos(1.0),
    maxTargets: 4,
    knockback: 7.5,
    lift: 2.4,
    windup: 0.12,
    cooldown: 0.58,
    ammo: 0,
  }),
  mace: spec({
    id: "mace",
    label: "War mace",
    ranged: false,
    damage: 4,
    range: 2.35,
    coneCos: Math.cos(0.75),
    maxTargets: 3,
    knockback: 11,
    lift: 4.6,
    windup: 0.19,
    cooldown: 0.82,
    ammo: 0,
  }),
  "hand-cannon": spec({
    id: "hand-cannon",
    label: "Hand cannon",
    ranged: true,
    damage: 5,
    range: 22,
    coneCos: Math.cos(0.07),
    maxTargets: 1,
    knockback: 9,
    lift: 2.6,
    windup: 0,
    cooldown: 0.9,
    ammo: 8,
  }),
  crossbow: spec({
    id: "crossbow",
    label: "Crossbow",
    ranged: true,
    damage: 4,
    range: 26,
    coneCos: Math.cos(0.05),
    maxTargets: 3,
    knockback: 6,
    lift: 1.4,
    windup: 0,
    cooldown: 0.7,
    ammo: 12,
  }),
  // The pump shotgun keeps its own rules in Shotgun.ts; this row is its slot.
  shotgun: spec({
    id: "shotgun",
    label: "Shotgun",
    ranged: true,
    damage: 99,
    range: 0,
    coneCos: 1,
    maxTargets: 0,
    knockback: 0,
    lift: 0,
    windup: 0,
    cooldown: 0,
    ammo: 0,
  }),
});

/** Slot order for the number keys and the wheel. */
export const WEAPON_ORDER: readonly WeaponId[] = Object.freeze([
  "fists",
  "cleaver",
  "sword",
  "mace",
  "hand-cannon",
  "crossbow",
  "shotgun",
]);

/** Order chests hand weapons out in; the shotgun keeps its own chest reward. */
export const CHEST_WEAPON_ORDER: readonly WeaponId[] = Object.freeze([
  "cleaver",
  "hand-cannon",
  "mace",
  "crossbow",
  "sword",
]);

/** What the hand takes when a gun runs dry, best first. */
const DRY_GUN_ORDER: readonly WeaponId[] = Object.freeze(["sword", "mace", "cleaver"]);

export interface ActiveStrike {
  strike: StrikeId;
  /** Seconds since the press. */
  age: number;
  /** True once the contact frame resolved. */
  landed: boolean;
  /** Alternates hands for consecutive punches. */
  hand: 0 | 1;
}

export interface ArsenalState {
  current: WeaponId;
  owned: WeaponId[];
  ammo: Partial<Record<WeaponId, number>>;
  /** Seconds until the held weapon may strike again. */
  cooldown: number;
  kickCooldown: number;
  swing: ActiveStrike | null;
  kick: ActiveStrike | null;
  punches: number;
}

export function createArsenal(): ArsenalState {
  return {
    current: "fists",
    owned: ["fists"],
    ammo: {},
    cooldown: 0,
    kickCooldown: 0,
    swing: null,
    kick: null,
    punches: 0,
  };
}

export function resetArsenal(state: ArsenalState): void {
  Object.assign(state, createArsenal());
}

/** What a run save keeps: fists are implicit, the shotgun follows its shells. */
export interface ArsenalProgress {
  owned: WeaponId[];
  current: WeaponId;
  ammo: Partial<Record<WeaponId, number>>;
}

function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === "string" && (WEAPON_ORDER as readonly string[]).includes(value);
}

/** Save-boundary check: known ids, no duplicates, ammo inside each gun's tube. */
export function isArsenalProgress(value: unknown): value is ArsenalProgress {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.owned) || !record.owned.every(isWeaponId)) return false;
  if (new Set(record.owned).size !== record.owned.length) return false;
  if (!isWeaponId(record.current)) return false;
  if (typeof record.ammo !== "object" || record.ammo === null) return false;
  for (const [id, rounds] of Object.entries(record.ammo)) {
    if (!isWeaponId(id) || !STRIKES[id].ranged || id === "shotgun") return false;
    if (!Number.isInteger(rounds) || (rounds as number) < 0) return false;
    if ((rounds as number) > STRIKES[id].ammo) return false;
  }
  return true;
}

export function snapshotArsenal(state: Readonly<ArsenalState>): ArsenalProgress {
  const ammo: Partial<Record<WeaponId, number>> = {};
  for (const id of state.owned) {
    if (STRIKES[id].ammo > 0) ammo[id] = state.ammo[id] ?? 0;
  }
  return {
    owned: state.owned.filter((id) => id !== "fists" && id !== "shotgun"),
    current: state.current,
    ammo,
  };
}

/**
 * Rebuild the arsenal from a save. The shotgun slot exists only while its tube
 * still holds shells, so the caller passes that fact from Shotgun.ts.
 */
export function restoreArsenal(
  state: ArsenalState,
  progress: ArsenalProgress | undefined,
  shotgunEquipped: boolean,
): void {
  resetArsenal(state);
  const saved = new Set(progress?.owned ?? []);
  if (shotgunEquipped) saved.add("shotgun");
  state.owned = WEAPON_ORDER.filter((id) => id === "fists" || saved.has(id));
  for (const id of state.owned) {
    const max = STRIKES[id].ammo;
    if (max > 0) state.ammo[id] = Math.min(max, Math.max(0, progress?.ammo[id] ?? 0));
  }
  const current = progress?.current;
  if (current && state.owned.includes(current)) state.current = current;
  else if (shotgunEquipped && !progress) state.current = "shotgun";
}

/**
 * Advance timers. Returns the strikes whose contact frame lands this tick.
 * Callers resolve hits for each returned id.
 */
export function tickArsenal(state: ArsenalState, delta: number, out: StrikeId[] = []): StrikeId[] {
  out.length = 0;
  const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
  state.cooldown = Math.max(0, state.cooldown - dt);
  state.kickCooldown = Math.max(0, state.kickCooldown - dt);
  for (const active of [state.swing, state.kick]) {
    if (!active) continue;
    active.age += dt;
    if (!active.landed && active.age >= STRIKES[active.strike].windup) {
      active.landed = true;
      out.push(active.strike);
    }
  }
  if (state.swing && state.swing.age >= STRIKES[state.swing.strike].cooldown + 0.2) {
    state.swing = null;
  }
  if (state.kick && state.kick.age >= STRIKES.kick.cooldown + 0.15) state.kick = null;
  return out;
}

/**
 * Start a strike with the held weapon. The shotgun is fired by Shotgun.ts;
 * this returns "shotgun" so the caller routes the press there.
 * An empty gun drops back to the best owned blade, or to fists.
 */
export function tryAttack(state: ArsenalState): StrikeId | null {
  if (state.current === "shotgun") return "shotgun";
  if (state.cooldown > 0) return null;
  const weapon = STRIKES[state.current];
  if (weapon.ranged) {
    const rounds = state.ammo[state.current] ?? 0;
    if (rounds <= 0) {
      selectWeapon(state, closeWeapon(state));
      return null;
    }
    state.ammo[state.current] = rounds - 1;
  }
  state.cooldown = weapon.cooldown;
  state.punches += state.current === "fists" ? 1 : 0;
  state.swing = {
    strike: state.current,
    age: 0,
    landed: false,
    hand: (state.punches % 2) as 0 | 1,
  };
  return state.current;
}

export function tryKick(state: ArsenalState): boolean {
  if (state.kickCooldown > 0) return false;
  state.kickCooldown = STRIKES.kick.cooldown;
  state.kick = { strike: "kick", age: 0, landed: false, hand: 0 };
  return true;
}

function closeWeapon(state: Readonly<ArsenalState>): WeaponId {
  return DRY_GUN_ORDER.find((id) => state.owned.includes(id)) ?? "fists";
}

/** Called after a ranged weapon fires its last round and its swing finished. */
export function dropEmptyWeapon(state: ArsenalState): void {
  const weapon = STRIKES[state.current];
  if (weapon.ranged && state.current !== "shotgun" && (state.ammo[state.current] ?? 0) <= 0) {
    if (!state.swing) selectWeapon(state, closeWeapon(state));
  }
}

export function selectWeapon(state: ArsenalState, id: WeaponId): boolean {
  if (!state.owned.includes(id) || state.current === id) return false;
  state.current = id;
  state.swing = null;
  // A short raise delay keeps switching from cancelling into instant hits.
  state.cooldown = Math.max(state.cooldown, 0.18);
  return true;
}

export function cycleWeapon(state: ArsenalState, step: 1 | -1): boolean {
  const owned = WEAPON_ORDER.filter((id) => state.owned.includes(id));
  if (owned.length < 2) return false;
  const index = owned.indexOf(state.current);
  const next = owned[(index + step + owned.length) % owned.length]!;
  return selectWeapon(state, next);
}

/** Select by 1-based slot in WEAPON_ORDER. */
export function selectWeaponSlot(state: ArsenalState, slot: number): boolean {
  const id = WEAPON_ORDER[slot - 1];
  return id ? selectWeapon(state, id) : false;
}

/** Give a weapon (or refill its ammo) and equip it. */
export function grantWeapon(state: ArsenalState, id: WeaponId): void {
  if (!state.owned.includes(id)) state.owned.push(id);
  const ammo = STRIKES[id].ammo;
  if (ammo > 0) state.ammo[id] = ammo;
  state.current = id;
  state.swing = null;
  state.cooldown = Math.max(state.cooldown, 0.18);
}

/** Drop a slot whose rules live elsewhere (the shotgun when its tube empties). */
export function revokeWeapon(state: ArsenalState, id: WeaponId): void {
  if (id === "fists") return;
  state.owned = state.owned.filter((owned) => owned !== id);
  if (state.current === id) {
    state.current = closeWeapon(state);
    state.swing = null;
  }
}

/**
 * The next chest weapon the player lacks, or the owned ranged weapon with the
 * fewest rounds to refill once the set is complete.
 */
export function nextChestWeapon(state: ArsenalState): WeaponId {
  const missing = CHEST_WEAPON_ORDER.find((id) => !state.owned.includes(id));
  if (missing) return missing;
  let best: WeaponId = "hand-cannon";
  let fewest = Number.POSITIVE_INFINITY;
  for (const id of CHEST_WEAPON_ORDER) {
    if (!STRIKES[id].ranged) continue;
    const rounds = state.ammo[id] ?? 0;
    if (rounds < fewest) {
      fewest = rounds;
      best = id;
    }
  }
  return best;
}
