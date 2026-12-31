/**
 * The run HUD: clock, shotgun shells, key slots, power chips and floor hazard. Each
 * sync writes to the page only when its value changed.
 */
import type { PlayRuntimeState } from "../game/PlayRuntime";
import type { DungeonWorld, WorldUpdate } from "../world/DungeonWorld";
import type { HazardSurfaceEffect } from "../world/HazardTileSystem";
import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { keyLabel, type KeyId } from "./copy";
import { formatRunClock } from "../game/DifficultyDirector";
import { PlayStatusHud } from "./PlayStatusHud";

export interface RunHudPorts {
  world: DungeonWorld;
  runSeconds: () => number;
  onFogClearActive: (active: boolean) => void;
}

const spanishHazards = {
  fire: "Suelo en llamas",
  ice: "Hielo resbaladizo",
  toxin: "Suelo tóxico",
  spikes: "Trampa de pinchos",
};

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
  poisoned = false;
  hazardKind: HazardSurfaceEffect["kind"] = null;
  private shownHazard: HazardSurfaceEffect["kind"] | undefined;
  private hazardHold?: ReturnType<typeof setTimeout>;
  private runSecond = -1;
  private keysFound = -1;
  private keysSeated = -1;
  private kick?: Animation;
  private shells = -1;
  private spare = 0;
  private fireShells = 0;
  private fireSpare = 0;
  private danger = false;
  private gateOpen = false;
  private gateAnnounced = false;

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
      reserve: { shell: elements.shellReserve, fire: elements.fireReserve },
      fogClear: { root: elements.fogClearStatus, value: elements.fogClearValue },
      mobility: { root: elements.mobilityStatus, value: elements.mobilityValue },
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

  // Keep instruments visible while pursued. A wider release radius prevents
  // flicker as a creature crosses the edge of the warning distance.
  syncDanger(distance: number | null): void {
    const near = distance !== null && distance <= (this.danger ? 10 : 8);
    const danger = near || this.hazardKind !== null;
    if (this.danger === danger) return;
    this.danger = danger;
    elements.shell.classList.toggle("in-danger", danger);
  }

  /** The next sync writes the clock again. */
  resetTimer(): void {
    this.runSecond = -1;
  }

  syncTimer(): void {
    const { world } = this.ports;
    const seconds = Math.floor(this.ports.runSeconds());
    if (seconds === this.runSecond) return;
    this.runSecond = seconds;
    this.showClock(seconds, mapLanguage === "es" ? "Tiempo" : "Run time");
    const difficulty = world.getDifficultyState();
    elements.shell.dataset.difficulty = difficulty.label.toLowerCase();
    elements.shell.dataset.pressure = String(difficulty.pressureLevel);
  }

  /** Power chips, from the last world step or from the world itself. */
  syncStatus(update?: WorldUpdate): void {
    const { world } = this.ports;
    const from = update ?? world;
    const fireLoaded = from.shotgunFireShells ?? world.shotgunFireShells;
    const fireSpare = world.fireSpareShells;
    if (
      this.shells !== from.shotgunShells ||
      this.spare !== world.spareShells ||
      this.fireShells !== fireLoaded ||
      this.fireSpare !== fireSpare
    ) {
      if (!world.reducedMotion && this.shells >= 0) {
        if (from.shotgunShells < this.shells) this.recoil();
        else if (from.shotgunShells > this.shells) nudge(elements.shotgunValue, "::before");
        if (world.spareShells > this.spare) nudge(elements.shellReserve);
        if (fireSpare > this.fireSpare) nudge(elements.fireReserve);
      }
      this.spare = world.spareShells;
      this.shells = from.shotgunShells;
      this.fireShells = fireLoaded;
      this.fireSpare = fireSpare;
    }
    this.syncSeats();
    this.status.sync({
      timeFreeze: from.timeFreezeRemaining,
      luminousWard: from.luminousWardRemaining,
      annihilationPulse: from.annihilationPulseRemaining,
      cullBrand: from.cullBrandRemaining,
      shotgunShells: from.shotgunShells,
      spareShells: world.spareShells,
      fireShells: fireLoaded,
      fireSpareShells: fireSpare,
      unlimitedShells: world.unlimitedShells,
      shotgunEquipped: world.isShotgunEquipped,
      shotgunPumpRemaining: update?.shotgunPumpRemaining ?? this.shotgunPumpRemaining,
      fogClear: from.fogClearRemaining,
      mobility: from.mobilityBoostRemaining,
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
    this.poisoned = Boolean(effect.poison);
    if (effect.kind === this.shownHazard) return;
    this.shownHazard = effect.kind;
    const hazardKey = effect.kind ?? "none";
    // One touch lasts a few frames. Its name stays long enough to be read.
    clearTimeout(this.hazardHold);
    if (effect.kind) elements.hazardStatus.hidden = false;
    else
      this.hazardHold = setTimeout(() => {
        elements.hazardStatus.hidden = true;
      }, 1000);
    // Keep the outgoing label intact while display fades to none.
    if (effect.kind) {
      elements.hazardStatus.textContent =
        mapLanguage === "es" ? spanishHazards[effect.kind] : effect.label;
    }
    elements.hazardStatus.dataset.hazard = hazardKey;
    elements.shell.dataset.hazard = hazardKey;
  }

  clearHazard(): void {
    this.shownHazard = undefined;
    this.syncHazard(NO_HAZARD);
    clearTimeout(this.hazardHold);
    elements.hazardStatus.hidden = true;
  }

  /** The next sync repaints the slots. An open gate is not announced again. */
  resetQuest(gateOpen: boolean): void {
    this.keysFound = this.keysSeated = -1;
    this.gateOpen = false;
    this.gateAnnounced = gateOpen;
  }

  /** Returns true once, when the fourth key opens the gate. */
  syncQuest(quest: PlayRuntimeState["quest"]): boolean {
    const { keysFound, gateOpen } = quest;
    if (keysFound === this.keysFound && gateOpen === this.gateOpen) return false;
    this.keysFound = keysFound;
    this.gateOpen = gateOpen;

    const es = mapLanguage === "es";
    for (const slot of elements.keySlots) {
      const id = slot.dataset.key as KeyId;
      const held = quest.foundKeyIds.includes(id);
      slot.classList.toggle("is-held", held);
      slot.setAttribute(
        "aria-label",
        `${keyLabel(id)}, ${held ? (es ? "encontrada" : "collected") : es ? "falta" : "missing"}`,
      );
    }
    elements.shell.dataset.gateOpen = String(gateOpen);
    elements.shell.dataset.keys = String(keysFound);

    if (!gateOpen || quest.escaped || this.gateAnnounced) return false;
    this.gateAnnounced = true;
    return true;
  }

  /** A key lights its slot in the hand and its mark when it turns in the gate. */
  private syncSeats(): void {
    const { arrived } = this.ports.world.itemMotion.keys;
    if (arrived.size === this.keysSeated) return;
    this.keysSeated = arrived.size;
    for (const slot of elements.keySlots)
      slot.classList.toggle("is-seated", arrived.has(slot.dataset.key as KeyId));
  }

  /** The count and the sight kick on the frame of the shot. A new shot restarts both. */
  private recoil(): void {
    nudge(elements.shotgunValue, "::before");
    this.kick?.cancel();
    this.kick = elements.reticle.animate([{ scale: 1.7 }, { scale: 1 }], {
      duration: 230,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    });
  }

  private showClock(seconds: number, label: string): void {
    const clock = formatRunClock(seconds);
    elements.runTimer.textContent = clock;
    elements.runTimer.dateTime = `PT${seconds}S`;
    elements.runTimer.setAttribute("aria-label", `${label} ${clock}`);
  }
}

const nudges = new WeakMap<HTMLElement, Animation>();
/** The number is already correct. Only its ink flares, from the current frame. */
function nudge(target: HTMLElement, pseudoElement?: string): void {
  nudges.get(target)?.cancel();
  nudges.set(
    target,
    target.animate([{ color: "#fff6d8", translate: "0 -4px" }, {}], {
      duration: 260,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      pseudoElement: pseudoElement ?? null,
    }),
  );
}
