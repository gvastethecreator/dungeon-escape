import { CRITICAL_HEALTH_THRESHOLD } from "../systems/CriticalHealthFeel";
import type { Contact } from "../systems/HurtState";
import type { DungeonWorld } from "../world/DungeonWorld";
import { HeartMount } from "./HeartMount";

const failing = [0.46, 1.36, 0.71, 1.64, 0.55, 1.19];
const mark: Record<Contact | "ice", number> = {
  claw: 0,
  fire: 1,
  toxin: 2,
  spikes: 3,
  frost: 4,
  ice: 4,
  bite: 5,
  bruise: 6,
  ghost: 7,
  slime: 8,
};

function injury(hp: number) {
  if (hp < CRITICAL_HEALTH_THRESHOLD) return 3;
  if (hp <= 45) return 2;
  return hp < 100 ? 1 : 0;
}

// The first tear, deep split and failing beat start on distinct atlas frames.
function drainage(hp: number) {
  if (!hp) return 13;
  if (hp < CRITICAL_HEALTH_THRESHOLD) return 12;
  if (hp <= 45) return 8 + Math.floor((45 - hp) / 11);
  return Math.ceil((100 - hp) / 8);
}

function spike(t: number, at: number, width: number) {
  return Math.max(0, 1 - Math.abs(t - at) / width);
}

const CURSE = 1,
  RELIC = 2,
  PHOENIX = 4;
function bindings(world: DungeonWorld) {
  const cursed =
    world.slowCurseRemaining ||
    world.frenzyCurseRemaining ||
    world.gloomCurseRemaining ||
    world.spinCurseRemaining ||
    world.mirrorCurseRemaining ||
    world.isSwarmCurseActive;
  const relic =
    world.timeFreezeRemaining ||
    world.luminousWardRemaining ||
    world.annihilationPulseRemaining ||
    world.cullBrandRemaining ||
    world.mobilityBoostRemaining ||
    world.fogClearRemaining;
  return (cursed ? CURSE : 0) | (relic ? RELIC : 0) | (world.phoenixChargeCount ? PHOENIX : 0);
}

export class Heart {
  readonly mount: HeartMount;
  private age = 0;
  private next = 0;
  private stress = 0;
  private hitAge = 10;
  private wound = 0;
  private healing = 0;
  private healFrom = 0;
  private cycle = 0;
  private health = 100;
  private strength = 0;
  private painted = -1;
  private readonly sheet = new Image();
  private readonly ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.mount = new HeartMount(canvas);
    this.ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    this.ctx.imageSmoothingEnabled = false;
    this.sheet.onload = () => this.draw(true, 0);
    this.sheet.src = "/assets/ui/relicario/heart.webp";
  }

  setHealth(value: number, initial: boolean) {
    if (initial) {
      this.age = this.next = this.strength = this.cycle = 0;
      this.healing = this.stress = 0;
      this.hitAge = 10;
    } else if (value > this.health) {
      this.healFrom = drainage(this.health);
      this.healing = 1;
      this.hitAge = 10;
      this.next = 0.76;
    } else if (value < this.health && this.hitAge !== 0) this.hit("claw");
    this.health = value;
    this.painted = -1;
    if (initial) this.draw(true, 0);
  }

  hit(kind: Contact | "ice") {
    this.wound = mark[kind];
    this.next = this.hitAge = this.healing = 0;
    this.painted = -1;
  }

  step(
    dt: number,
    distance: number | null,
    reduce: boolean,
    beat: (strength: number) => void,
    sprinting: boolean,
    world: DungeonWorld,
  ) {
    const fear = distance === null ? 0 : Math.max(0, Math.min(1, 1 - distance / 14));
    const target = Math.max(fear, sprinting ? 0.65 : 0);
    this.stress += (target - this.stress) * (1 - Math.exp(-dt * (target > this.stress ? 4 : 0.65)));
    this.age += dt;
    this.hitAge += dt;
    this.next -= dt;
    this.healing = Math.max(0, this.healing - dt);
    const stage = injury(this.health);
    if (stage < 3 && target > 0.5 && !this.healing)
      this.next = Math.min(this.next, 0.65 - this.age);
    if (this.next <= 0) {
      this.age = 0;
      const alarm = Math.max(this.stress, 1 - this.hitAge / 2);
      this.strength = this.hitAge <= 0.1 ? 1 : 0.22 + 0.07 * stage + 0.46 * alarm;
      if (!this.health) this.next = Infinity;
      else if (stage === 3) this.next = failing[this.cycle++ % failing.length]! * (1 - 0.2 * alarm);
      else {
        const rest = 1.08 - 0.19 * stage;
        this.next = rest - (rest - 0.42) * alarm;
      }
      beat(this.strength);
    }
    this.draw(reduce, this.health ? bindings(world) : 0);
  }

  // Each pair of fill levels shares a row, with four hand-drawn beat poses.
  // The last two columns hold armour, thorns, stitches and contact wounds.
  private draw(reduce: boolean, effects: number) {
    if (!this.sheet.naturalWidth) return;
    const t = this.age;
    const heal = this.healing;
    const dead = !this.health;
    const kick = spike(t, 0.078, 0.094) + 0.72 * spike(t, 0.254, 0.096);
    const squeeze = (1 + this.strength * 1.45) * kick;
    const pose =
      reduce || dead || heal
        ? 0
        : squeeze > 1.45
          ? 2
          : squeeze > 0.51
            ? 1
            : t > 0.34 && t < 0.46 && this.strength > 0.55
              ? 3
              : 0;
    const target = drainage(this.health);
    const frame = reduce ? target : target + Math.round((this.healFrom - target) * heal);
    const wound = this.hitAge < 1.05 && !dead ? this.wound + 1 : 0;
    const stitch = heal ? (reduce ? 40 : Math.min(40, Math.round(10 + (1 - heal) * 48))) : 0;
    const blood =
      this.wound === mark.claw || this.wound === mark.bite || this.wound === mark.spikes;
    const spray =
      wound && blood && !reduce && this.hitAge < 0.45 ? 1 + Math.floor(this.hitAge * 20) : 0;
    const id = pose | (frame << 2) | (effects << 6) | (wound << 9) | (stitch << 13) | (spray << 19);
    if (id === this.painted) return;
    this.painted = id;
    this.mount.texture.needsUpdate = true;
    const c = this.ctx;
    c.clearRect(0, 0, 40, 76);
    c.drawImage(this.sheet, pose * 40, 308, 40, 76, 0, 0, 40, 76);
    c.drawImage(this.sheet, ((frame % 2) * 4 + pose) * 40, (frame >> 1) * 44, 40, 44, 0, 0, 40, 44);
    if (effects & RELIC) this.layer(0);
    if (effects & PHOENIX) this.layer(1);
    if (effects & CURSE) this.layer(3);
    if (wound) this.layer(wound + 3);
    if (stitch) this.layer(2, stitch);
    if (spray) {
      c.fillStyle = "#c4453c";
      c.fillRect(12 - spray, 24 + Math.round((spray * (spray - 4)) / 3), 2, 3);
      c.fillRect(19 - spray * 2, 21 + Math.round((spray * (spray - 7)) / 3), 1, 2);
      c.fillRect(26 + spray, 23 + Math.round((spray * (spray - 3)) / 2), 2, 2);
    }
  }

  private layer(index: number, width = 40) {
    this.ctx.drawImage(
      this.sheet,
      (8 + (index % 2)) * 40,
      (index >> 1) * 44,
      width,
      44,
      0,
      0,
      width,
      44,
    );
  }
}
