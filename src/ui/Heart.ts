import { CRITICAL_HEALTH_THRESHOLD } from "../systems/CriticalHealthFeel";
import type { Contact } from "../systems/HurtState";
import type { DungeonWorld } from "../world/DungeonWorld";

const failing = [0.46, 1.36, 0.71, 1.64, 0.55, 1.19];
const mark: Record<Contact | "ice", number> = {
  claw: 0,
  fire: 1,
  toxin: 2,
  spikes: 3,
  frost: 4,
  ice: 4,
  bite: 10,
  bruise: 11,
  ghost: 12,
  slime: 13,
};

function injury(hp: number) {
  if (hp < CRITICAL_HEALTH_THRESHOLD) return 3;
  if (hp <= 45) return 2;
  return hp < 100 ? 1 : 0;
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
    this.ctx = canvas.getContext("2d")!;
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
      this.healFrom = injury(this.health);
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

  // Four injury rows, each with rest, seven contractions and two recoil poses.
  // Row 4 holds three in-betweens per wound and the still, bloodless heart.
  private draw(reduce: boolean, effects: number) {
    if (!this.sheet.naturalWidth) return;
    const stage = injury(this.health);
    const dead = this.health === 0;
    const t = this.age;
    const heal = this.healing;
    const closing = reduce ? 0 : Math.round((this.healFrom - stage) * 4 * heal);
    const collapse = dead ? (reduce ? 1 : Math.min(1, Math.max(0, (t - 0.22) / 0.48))) : 0;
    const kick = spike(t, 0.078, 0.085) + (dead ? 0 : 0.61 * spike(t, 0.254, 0.096));
    let pose = Math.round(7 * this.strength * kick);
    if (!pose && !dead && t > 0.34) pose = t < 0.46 && this.strength > 0.55 ? 9 : t < 0.72 ? 8 : 0;
    if (reduce || closing || collapse) pose = 0;
    const markAge = this.hitAge;
    const marked = markAge < (dead ? 0.54 : 1.25);
    const moving = heal > 0 || (marked && !reduce) || (collapse > 0 && collapse < 1);
    const id = pose + effects * 10 + (marked ? 80 : 0) + (collapse === 1 ? 160 : 0);
    if (!moving && id === this.painted) return;
    this.painted = moving ? -1 : id;

    const c = this.ctx;
    c.clearRect(0, 0, 88, 124);
    if (effects & RELIC) this.layer(pose > 1 && pose < 8 ? 7 : 6);
    const frame = stage * 4 + closing;
    if (collapse < 1) {
      c.globalAlpha = 1 - collapse;
      const row = Math.floor(frame / 4);
      if (frame % 4) this.tile(frame - row - 1, 4);
      else this.tile(pose, row);
    }
    if (collapse) {
      c.globalAlpha = collapse;
      this.tile(9, 4);
      c.globalAlpha = 1;
    }
    if (effects & PHOENIX) this.layer(9);
    if (effects & CURSE) this.layer(5);
    if (marked && collapse < 1) {
      c.globalAlpha = reduce ? 1 : Math.min(1, (1.25 - markAge) * 1.8, 1 - collapse);
      this.layer(this.wound);
      if (
        !reduce &&
        (this.wound === mark.claw || this.wound === mark.bite || this.wound === mark.spikes)
      )
        this.spatter(markAge);
      c.globalAlpha = 1;
    }
    if (heal) {
      // The seams close one stitch at a time, starting at the torn edge.
      const width = reduce ? 88 : Math.min(88, Math.round(19 + (1 - heal) * 104));
      const top = this.healFrom === 3 ? 30 : 41;
      const bottom = this.healFrom >= 2 ? 88 : 72;
      c.globalAlpha = Math.min(1, heal * 3);
      c.drawImage(this.sheet, 8 * 88, 500 + top, width, bottom - top, 0, top, width, bottom - top);
      c.globalAlpha = 1;
    }
    this.digits();
  }

  private spatter(age: number) {
    for (let i = 0; i < 4; i++) {
      const t = (age - 0.035 * i) * 2;
      if (t < 0 || t >= 1) continue;
      const x = i % 2 ? 50 + t * (28 + i) : 27 - t * (25 - i);
      const y = 55 + 51 * t * t - (i * 7 + 7) * t;
      this.ctx.drawImage(this.sheet, 188, 700, 7, 10, Math.round(x), Math.round(y), 7 - i, 10 - i);
    }
  }

  private tile(column: number, row: number) {
    this.ctx.drawImage(this.sheet, column * 88, row * 100, 88, 100, 0, 0, 88, 100);
  }

  private layer(index: number) {
    this.tile(index % 10, index < 10 ? 5 : 6);
  }

  private digits() {
    const c = this.ctx;
    c.drawImage(this.sheet, 0, 700, 88, 24, 0, 100, 88, 24);
    let n = Math.ceil(this.health);
    let x = n === 100 ? 51 : n >= 10 ? 45 : 39;
    do {
      c.drawImage(this.sheet, 88 + (n % 10) * 10, 700, 10, 14, x, 104, 10, 14);
      x -= 12;
      n = Math.floor(n / 10);
    } while (n);
  }
}
