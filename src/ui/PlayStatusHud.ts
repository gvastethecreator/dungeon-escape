/**
 * Play HUD owner for timed power chips, curses, phoenix, and swarm flags.
 * Shell keeps DOM element refs; this module owns chip latch and dataset writes.
 */

import { mapLanguage } from "../systems/BiomeIdentity";
import { TimedStatusChip } from "./TimedStatusChip";

export interface PlayStatusChipElements {
  root: HTMLElement;
  value: HTMLElement & { dateTime?: string };
}

export interface PlayStatusHudPorts {
  shell: HTMLElement;
  timeFreeze: PlayStatusChipElements;
  luminousWard: PlayStatusChipElements;
  annihilationPulse: PlayStatusChipElements;
  cullBrand: PlayStatusChipElements;
  shotgun: PlayStatusChipElements;
  fogClear: PlayStatusChipElements;
  mobility: PlayStatusChipElements;
  slowCurse: PlayStatusChipElements;
  frenzyCurse: PlayStatusChipElements;
  gloomCurse: PlayStatusChipElements;
  mirrorCurse: PlayStatusChipElements;
  spinCurse: PlayStatusChipElements;
  swarmRoot: HTMLElement;
  phoenixRoot: HTMLElement;
  /** Optional side effect when fog-clear active state changes (atmosphere pulse). */
  onFogClearActive?: (active: boolean) => void;
}

export interface PlayStatusSnapshot {
  timeFreeze?: number;
  luminousWard?: number;
  annihilationPulse?: number;
  cullBrand?: number;
  shotgunShells?: number;
  spareShells?: number;
  unlimitedShells?: boolean;
  shotgunEquipped?: boolean;
  shotgunPumpRemaining?: number;
  fogClear?: number;
  mobility?: number;
  phoenixCharges?: number;
  slow?: number;
  frenzy?: number;
  gloom?: number;
  mirror?: number;
  spin?: number;
  swarm?: boolean;
}

export class PlayStatusHud {
  private shotHitRemaining = 0;
  private readonly timeFreeze: TimedStatusChip;
  private readonly luminousWard: TimedStatusChip;
  private readonly annihilationPulse: TimedStatusChip;
  private readonly cullBrand: TimedStatusChip;
  private readonly fogClear: TimedStatusChip;
  private readonly mobility: TimedStatusChip;
  private readonly slowCurse: TimedStatusChip;
  private readonly frenzyCurse: TimedStatusChip;
  private readonly gloomCurse: TimedStatusChip;
  private readonly mirrorCurse: TimedStatusChip;
  private readonly spinCurse: TimedStatusChip;
  private lastFogClearActive: boolean | null = null;
  private lastSpare = -1;
  private lastSwarm: boolean | null = null;
  private lastPhoenix: boolean | null = null;
  private lastAmmoLanguage = mapLanguage;
  private lastShotgunShells: number | null = null;
  private lastUnlimited = false;
  private lastShotgunEquipped: boolean | null = null;

  constructor(private readonly ports: PlayStatusHudPorts) {
    const shell = ports.shell;
    this.timeFreeze = new TimedStatusChip({
      elements: ports.timeFreeze,
      shell,
      shellDatasetKey: "timeFreeze",
      ariaRemaining: "time freeze remaining",
    });
    this.luminousWard = new TimedStatusChip({
      elements: ports.luminousWard,
      shell,
      shellDatasetKey: "luminousWard",
      ariaRemaining: "sun blessing remaining",
    });
    this.annihilationPulse = new TimedStatusChip({
      elements: ports.annihilationPulse,
      shell,
      shellDatasetKey: "annihilationPulse",
      ariaRemaining: "pulse remaining",
    });
    this.cullBrand = new TimedStatusChip({
      elements: ports.cullBrand,
      shell,
      shellDatasetKey: "cullBrand",
      ariaRemaining: "cull brand remaining",
    });
    this.fogClear = new TimedStatusChip({
      elements: ports.fogClear,
      shell,
      shellDatasetKey: "fogClear",
      ariaRemaining: "clear air remaining",
    });
    this.mobility = new TimedStatusChip({
      elements: ports.mobility,
      shell,
      shellDatasetKey: "mobilityBoost",
      ariaRemaining: "wayfinder remaining",
    });
    this.slowCurse = new TimedStatusChip({
      elements: ports.slowCurse,
      shell,
      shellDatasetKey: "slowCurse",
      ariaRemaining: "heavy limbs remaining",
    });
    this.frenzyCurse = new TimedStatusChip({
      elements: ports.frenzyCurse,
      shell,
      shellDatasetKey: "frenzyCurse",
      ariaRemaining: "blood frenzy remaining",
    });
    this.gloomCurse = new TimedStatusChip({
      elements: ports.gloomCurse,
      shell,
      shellDatasetKey: "gloomCurse",
      ariaRemaining: "gloom remaining",
    });
    this.mirrorCurse = new TimedStatusChip({
      elements: ports.mirrorCurse,
      shell,
      shellDatasetKey: "mirrorCurse",
      ariaRemaining: "mirror curse remaining",
    });
    this.spinCurse = new TimedStatusChip({
      elements: ports.spinCurse,
      shell,
      shellDatasetKey: "spinCurse",
      ariaRemaining: "spin curse remaining",
    });
  }

  reset(): void {
    this.updateShotFeedback(0, false);
    this.timeFreeze.reset();
    this.luminousWard.reset();
    this.annihilationPulse.reset();
    this.cullBrand.reset();
    this.lastSpare = -1;
    this.lastShotgunShells = null;
    this.lastShotgunEquipped = null;
    this.lastSwarm = null;
    this.lastPhoenix = null;
    this.syncShotgun(0, 0);
    this.fogClear.reset();
    this.mobility.reset();
    this.slowCurse.reset();
    this.frenzyCurse.reset();
    this.gloomCurse.reset();
    this.mirrorCurse.reset();
    this.spinCurse.reset();
    this.syncSwarm(false);
    this.syncPhoenix(0);
    this.applyFogClearSideEffect(false);
  }

  /** Sync timed chips, curses, phoenix, and swarm from one snapshot. */
  sync(snapshot: PlayStatusSnapshot): void {
    if (snapshot.timeFreeze !== undefined) this.timeFreeze.sync(snapshot.timeFreeze);
    if (snapshot.luminousWard !== undefined) this.luminousWard.sync(snapshot.luminousWard);
    if (snapshot.annihilationPulse !== undefined)
      this.annihilationPulse.sync(snapshot.annihilationPulse);
    if (snapshot.cullBrand !== undefined) this.cullBrand.sync(snapshot.cullBrand);
    if (snapshot.shotgunShells !== undefined || snapshot.shotgunPumpRemaining !== undefined) {
      this.syncShotgun(
        snapshot.shotgunShells ?? 0,
        snapshot.shotgunPumpRemaining ?? 0,
        snapshot.spareShells,
        snapshot.shotgunEquipped,
        snapshot.unlimitedShells,
      );
    }
    if (snapshot.fogClear !== undefined) {
      this.fogClear.sync(snapshot.fogClear);
      this.applyFogClearSideEffect(snapshot.fogClear > 0);
    }
    if (snapshot.mobility !== undefined) this.mobility.sync(snapshot.mobility);
    if (snapshot.phoenixCharges !== undefined) this.syncPhoenix(snapshot.phoenixCharges);
    if (snapshot.slow !== undefined) this.slowCurse.sync(snapshot.slow);
    if (snapshot.frenzy !== undefined) this.frenzyCurse.sync(snapshot.frenzy);
    if (snapshot.gloom !== undefined) this.gloomCurse.sync(snapshot.gloom);
    if (snapshot.mirror !== undefined) this.mirrorCurse.sync(snapshot.mirror);
    if (snapshot.spin !== undefined) this.spinCurse.sync(snapshot.spin);
    if (snapshot.swarm !== undefined) this.syncSwarm(snapshot.swarm);
  }

  confirmShotHit(hits = 1): void {
    this.ports.shell.dataset.shotCount = String(hits);
    this.shotHitRemaining = 0.18;
    this.ports.shell.dataset.shotHit = "true";
  }

  updateShotFeedback(delta: number, active: boolean): void {
    if (this.shotHitRemaining === 0) return;
    this.shotHitRemaining = active ? Math.max(0, this.shotHitRemaining - delta) : 0;
    if (this.shotHitRemaining === 0) delete this.ports.shell.dataset.shotHit;
  }

  private syncSwarm(active: boolean): void {
    if (this.lastSwarm === active) return;
    this.lastSwarm = active;
    this.ports.swarmRoot.hidden = !active;
    this.ports.shell.dataset.swarmCurse = active ? "true" : "false";
  }

  private syncPhoenix(charges: number): void {
    const armed = charges > 0;
    if (this.lastPhoenix === armed) return;
    this.lastPhoenix = armed;
    this.ports.phoenixRoot.hidden = !armed;
    this.ports.shell.dataset.phoenix = armed ? "true" : "false";
  }

  private syncShotgun(
    shells: number,
    pumpSeconds = 0,
    spare = 0,
    held?: boolean,
    unlimited = false,
  ): void {
    const remaining = Math.max(0, Math.floor(shells));
    const equipped = held ?? (remaining > 0 || pumpSeconds > 0.0001);
    if (
      this.lastAmmoLanguage === mapLanguage &&
      this.lastSpare === spare &&
      this.lastUnlimited === unlimited &&
      this.lastShotgunShells === remaining &&
      this.lastShotgunEquipped === equipped
    )
      return;
    this.lastAmmoLanguage = mapLanguage;
    this.lastShotgunShells = remaining;
    this.lastShotgunEquipped = equipped;
    this.lastSpare = spare;
    this.lastUnlimited = unlimited;
    this.ports.shotgun.root.hidden = !equipped && !spare;
    this.ports.shotgun.value.setAttribute("data-spare", unlimited ? "∞" : String(spare));
    this.ports.shell.dataset.shotgun = equipped ? "true" : "false";
    this.ports.shotgun.value.setAttribute("data-rounds", String(remaining));
    this.ports.shotgun.value.setAttribute(
      "aria-label",
      mapLanguage === "es"
        ? (equipped
            ? remaining === 1
              ? "1 cartucho cargado"
              : remaining + " cartuchos cargados"
            : "Sin escopeta") + (unlimited ? ", reserva ilimitada" : ", " + spare + " de reserva")
        : (equipped
            ? remaining === 1
              ? "1 shotgun shell remaining"
              : remaining + " shotgun shells remaining"
            : "shotgun unequipped") +
            (unlimited ? ", unlimited reserve" : spare ? ", " + spare + " spare" : ""),
    );
  }

  private applyFogClearSideEffect(active: boolean): void {
    if (this.lastFogClearActive === active) return;
    this.lastFogClearActive = active;
    this.ports.onFogClearActive?.(active);
  }
}
