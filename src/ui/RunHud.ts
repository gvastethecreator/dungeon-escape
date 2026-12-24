/**
 * The run HUD: clock, weapon chip, stone sockets, power chips and floor hazard. Each
 * sync writes to the page only when its value changed.
 */
import { STRIKES, WEAPON_ORDER } from "../game/Arsenal";
import type { PlayRuntimeState } from "../game/PlayRuntime";
import type { DungeonWorld, WorldUpdate } from "../world/DungeonWorld";
import type { HazardSurfaceEffect } from "../world/HazardTileSystem";
import { elements } from "./AppElements";
import type { StoneId } from "./copy";
import { formatRunClock } from "../game/DifficultyDirector";
import { PlayStatusHud } from "./PlayStatusHud";

export interface RunHudPorts {
  world: DungeonWorld;
  runSeconds: () => number;
  onFogClearActive: (active: boolean) => void;
}

const NO_HAZARD: HazardSurfaceEffect = {
  kind: null,
  label: "",
  damage: 0,
  movementScale: 1,
  traction: 1,
};

export class RunHud {
  readonly status: PlayStatusHud;
  /** Pump delay of the last world step; the save and the hand sprite read it too. */
  shotgunPumpRemaining = 0;
  /** Active surface for the hazard lens (toxin damage over time keeps "toxin"). */
  hazardKind: HazardSurfaceEffect["kind"] = null;
  private shownHazard: HazardSurfaceEffect["kind"] | undefined;
  private weaponKey = "";
  private runSecond = -1;
  private collapseSecond = -1;
  private stonesFound = -1;
  private portalOpen = false;
  private portalAnnounced = false;

  constructor(private readonly ports: RunHudPorts) {
    this.status = new PlayStatusHud({
      shell: elements.shell,
      timeFreeze: {
        root: elements.timeFreezeStatus,
        value: elements.timeFreezeValue,
      },
      luminousWard: {
        root: elements.luminousWardStatus,
        value: elements.luminousWardValue,
      },
      annihilationPulse: {
        root: elements.annihilationPulseStatus,
        value: elements.annihilationPulseValue,
      },
      cullBrand: { root: elements.cullBrandStatus, value: elements.cullBrandValue },
      shotgun: { root: elements.shotgunStatus, value: elements.shotgunValue },
      fogClear: { root: elements.fogClearStatus, value: elements.fogClearValue },
      mobility: { root: elements.mobilityStatus, value: elements.mobilityValue },
      handTorch: { root: elements.handTorchStatus, value: elements.handTorchValue },
      slowCurse: { root: elements.slowCurseStatus, value: elements.slowCurseValue },
      frenzyCurse: {
        root: elements.frenzyCurseStatus,
        value: elements.frenzyCurseValue,
      },
      gloomCurse: {
        root: elements.gloomCurseStatus,
        value: elements.gloomCurseValue,
      },
      mirrorCurse: {
        root: elements.mirrorCurseStatus,
        value: elements.mirrorCurseValue,
      },
      spinCurse: { root: elements.spinCurseStatus, value: elements.spinCurseValue },
      swarmRoot: elements.swarmCurseStatus,
      phoenixRoot: elements.phoenixStatus,
      onFogClearActive: ports.onFogClearActive,
    });
  }

  syncWeapon(): void {
    const { arsenal } = this.ports.world;
    const spec = STRIKES[arsenal.current];
    const ammo = arsenal.ammo[arsenal.current] ?? 0;
    const key = `${arsenal.current}:${ammo}`;
    if (key === this.weaponKey) return;
    this.weaponKey = key;
    // The shotgun keeps its own chip.
    elements.weaponStatus.hidden = arsenal.current === "shotgun";
    elements.weaponLabel.textContent = spec.label.toUpperCase();
    elements.weaponValue.textContent = spec.ranged
      ? String(ammo)
      : `${WEAPON_ORDER.indexOf(arsenal.current) + 1}`;
  }

  /** The next sync writes the clock again. */
  resetTimer(): void {
    this.runSecond = -1;
  }

  syncTimer(): void {
    const { world } = this.ports;
    // After the fourth stone the clock counts the cave-in down instead.
    const collapse = world.collapseRemaining;
    if (collapse !== null) {
      const left = Math.ceil(collapse);
      if (left === this.collapseSecond) return;
      this.collapseSecond = left;
      this.runSecond = -1;
      this.showClock(left, "Collapse in");
      elements.runTimer.dataset.collapse = left > 0 ? "true" : "caved";
      return;
    }
    if (this.collapseSecond !== -1) {
      this.collapseSecond = -1;
      delete elements.runTimer.dataset.collapse;
    }
    const seconds = Math.floor(this.ports.runSeconds());
    if (seconds === this.runSecond) return;
    this.runSecond = seconds;
    this.showClock(seconds, "Run time");
    const difficulty = world.getDifficultyState();
    elements.shell.dataset.difficulty = difficulty.label.toLowerCase();
    elements.shell.dataset.pressure = String(difficulty.pressureLevel);
  }

  /** Power chips, from the last world step or from the world itself. */
  syncStatus(update?: WorldUpdate): void {
    const { world } = this.ports;
    const from = update ?? world;
    this.status.sync({
      timeFreeze: from.timeFreezeRemaining,
      luminousWard: from.luminousWardRemaining,
      annihilationPulse: from.annihilationPulseRemaining,
      cullBrand: from.cullBrandRemaining,
      shotgunShells: from.shotgunShells,
      shotgunPumpRemaining: update?.shotgunPumpRemaining ?? this.shotgunPumpRemaining,
      fogClear: from.fogClearRemaining,
      mobility: from.mobilityBoostRemaining,
      handTorch: from.handTorchRemaining,
      phoenixCharges: update?.phoenixCharges ?? world.phoenixChargeCount,
      slow: from.slowCurseRemaining,
      frenzy: from.frenzyCurseRemaining,
      gloom: from.gloomCurseRemaining,
      swarm: update?.swarmCurseActive ?? world.isSwarmCurseActive,
      mirror: from.mirrorCurseRemaining,
      spin: from.spinCurseRemaining,
    });
  }

  syncPhoenix(charges = this.ports.world.phoenixChargeCount): void {
    this.status.sync({ phoenixCharges: charges });
  }

  syncHazard(effect: HazardSurfaceEffect): void {
    this.hazardKind = effect.kind;
    if (effect.kind === this.shownHazard) return;
    this.shownHazard = effect.kind;
    const hazardKey = effect.kind ?? "none";
    elements.hazardStatus.hidden = effect.kind === null;
    elements.hazardStatus.textContent = effect.label;
    elements.hazardStatus.dataset.hazard = hazardKey;
    elements.shell.dataset.hazard = hazardKey;
    elements.hazardOverlay.dataset.hazard = hazardKey;
  }

  clearHazard(): void {
    this.shownHazard = undefined;
    this.syncHazard(NO_HAZARD);
  }

  /** The next sync repaints the sockets. An open portal is not announced again. */
  resetQuest(portalOpen: boolean): void {
    this.stonesFound = -1;
    this.portalOpen = false;
    this.portalAnnounced = portalOpen;
  }

  /** Returns true once, when the fourth stone opens the portal. */
  syncQuest(quest: PlayRuntimeState["quest"]): boolean {
    const { stonesFound, portalOpen } = quest;
    if (stonesFound === this.stonesFound && portalOpen === this.portalOpen) return false;
    this.stonesFound = stonesFound;
    this.portalOpen = portalOpen;

    elements.stoneCount.textContent = `${stonesFound}/${quest.stonesTotal}`;
    for (const socket of elements.stoneSockets) {
      const id = socket.dataset.stone as StoneId | undefined;
      const bound = id ? quest.foundStoneIds.includes(id) : false;
      socket.classList.toggle("is-bound", bound);
      socket.setAttribute("aria-pressed", String(bound));
    }
    elements.shell.classList.toggle("has-relic", portalOpen);
    elements.shell.dataset.stones = String(stonesFound);

    if (!portalOpen || quest.escaped || this.portalAnnounced) return false;
    this.portalAnnounced = true;
    return true;
  }

  private showClock(seconds: number, label: string): void {
    const clock = formatRunClock(seconds);
    elements.runTimer.textContent = clock;
    elements.runTimer.dateTime = `PT${seconds}S`;
    elements.runTimer.setAttribute("aria-label", `${label} ${clock}`);
  }
}
