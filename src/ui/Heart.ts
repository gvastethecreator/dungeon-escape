import { HALF_HEART, MAX_SAVED_HEARTS, START_HEARTS } from "../game/Hearts";
import type { Contact } from "../systems/HurtState";
import type { DungeonWorld } from "../world/DungeonWorld";
import { HeartMount } from "./HeartMount";
import {
  HEIGHT,
  Ink,
  makeHeartArt,
  PER_ROW,
  PITCH,
  ROW_GAP,
  ROW_HEIGHT,
  ROW_WIDTH,
  seam,
  SIZE,
  TOP,
} from "./HeartArt";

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

type Wound = Contact | "ice";
const stain: Record<Wound, Ink> = {
  fire: Ink.Cinder,
  toxin: Ink.Poison,
  slime: Ink.Poison,
  ghost: Ink.Frost,
  frost: Ink.Frost,
  ice: Ink.Frost,
  claw: Ink.Flash,
  bite: Ink.Flash,
  spikes: Ink.Flash,
  bruise: Ink.Flash,
};

function fill(halves: number, index: number) {
  return Math.max(0, Math.min(2, halves - 2 * index));
}

/** What is left in the last heart that still holds blood. */
function top(halves: number) {
  return halves && 2 - (halves % 2);
}

class Chamber {
  from = 0;
  to = 0;
  age = 2;
  growing = false;
  wound: Wound = "claw";
}

export class Heart {
  readonly mount: HeartMount;
  private ctx: CanvasRenderingContext2D;
  private readonly soloCtx: CanvasRenderingContext2D;
  /** The heart being spent, alone, for a small screen. */
  private readonly solo = new Chamber();
  private change = 0;
  private readonly sheet = makeHeartArt();
  private readonly slots = Array.from({ length: MAX_SAVED_HEARTS }, () => new Chamber());
  private halves = 0;
  private count = START_HEARTS;
  private wound: Wound = "claw";
  private next = 0;
  private age = 0;
  private stress = 0;
  private strength = 0;
  private painted = -1;
  private animating = false;

  constructor(canvas: HTMLCanvasElement, solo: HTMLCanvasElement) {
    solo.width = PITCH + 12;
    solo.height = ROW_HEIGHT - ROW_GAP;
    this.soloCtx = solo.getContext("2d")!;
    this.soloCtx.imageSmoothingEnabled = false;
    this.soloCtx.translate(0, -ROW_GAP);
    canvas.width = ROW_WIDTH;
    canvas.height = ROW_HEIGHT;
    this.mount = new HeartMount(canvas);
    this.ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    this.ctx.imageSmoothingEnabled = false;
  }

  hit(kind: Wound) {
    this.wound = kind;
  }

  setHealth(value: number, count: number, initial: boolean) {
    const halves = value / HALF_HEART;
    if (initial) {
      this.age = this.stress = this.strength = 0;
      this.animating = false;
    }
    const { solo } = this;
    solo.from = initial ? top(halves) : top(this.halves);
    solo.to = top(halves);
    solo.growing = !initial && count > this.count;
    solo.wound = this.wound;
    this.change = initial ? 0 : halves - this.halves;
    if (initial) solo.age = 2;
    else if (this.change || solo.growing) solo.age = 0;
    let delay = 0;
    for (let i = 0; i < count; i++) {
      const slot = this.slots[i]!;
      const to = fill(halves, i);
      if (!initial && i < this.count && slot.to === to) continue;
      slot.from = initial ? to : slot.to;
      slot.to = to;
      slot.growing = !initial && i >= this.count;
      slot.wound = this.wound;
      slot.age = initial ? 2 : -delay;
      if (to > slot.from) delay += 0.165;
      else if (to < slot.from)
        slot.age = -Math.min(0.16, (Math.ceil(this.halves / 2) - 1 - i) * 0.055);
    }
    this.wound = "claw";
    this.next = 0;
    this.painted = -1;
    this.count = this.mount.count = count;
    this.halves = halves;
    if (initial) this.draw(0, 0, true, 0);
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
    this.next -= dt;
    const last = this.halves <= 2;
    if (this.next <= 0 && this.halves) {
      this.age = 0;
      this.strength = last ? (this.halves === 1 ? 0.96 : 0.77) : 0.22 + 0.46 * this.stress;
      this.next = last ? (this.halves === 1 ? 0.57 : 0.74) : 1.08 - 0.59 * this.stress;
      beat(this.strength);
    }
    // GameAudio.pulse schedules two thumps, 170 ms apart.
    const t = this.age;
    const kick = Math.max(0, 1 - Math.abs(t - 0.045) / 0.105, 0.76 - Math.abs(t - 0.215) / 0.12);
    const pulse = reduce || !this.halves ? 0 : Math.round(kick * (last ? 4 : this.strength * 2));
    this.draw(dt, pulse, reduce, bindings(world));
  }

  // The world freezes on the fatal strike. Finish the tear on the same canvas.
  finishLoss(dt: number, reduce: boolean) {
    this.draw(dt, 0, reduce, 0);
  }

  private draw(dt: number, pulse: number, reduce: boolean, effects: number) {
    const id = pulse + 8 * effects;
    if (this.painted === id && !this.animating) return;
    let changed = this.painted !== id;
    this.animating = false;
    for (let i = -1; i < this.count; i++) {
      const slot = this.slots[i] ?? this.solo;
      if (slot.age >= 1) continue;
      const old = Math.floor(slot.age * 24);
      slot.age = reduce ? 1 : slot.age + dt;
      if (slot.age < 1) this.animating = true;
      if (old !== Math.floor(slot.age * 24)) changed = true;
    }
    if (!changed) return;
    this.painted = id;
    this.ctx.clearRect(0, 0, ROW_WIDTH, ROW_HEIGHT);
    for (let i = 0; i < this.count; i++) {
      const slot = this.slots[i]!;
      if (i === PER_ROW) this.ctx.translate(0, -ROW_GAP);
      const x = 8 + (i % PER_ROW) * PITCH;
      const age = slot.age;
      if (age < 0) {
        if (!slot.growing) this.sprite(slot.from, x);
      } else if (slot.growing && age < 0.92) this.grow(x, slot.to, age);
      else if (slot.to < slot.from && age < 0.8) this.break(x, slot, age);
      else if (slot.to > slot.from && age < 0.46) this.refill(x, slot, age);
      else this.sprite(slot.to, x, 0, i === Math.ceil(this.halves / 2) - 1 ? pulse : 0);
    }
    if (this.count > PER_ROW) this.ctx.resetTransform();
    if (effects && this.halves) this.charms(effects);
    this.drawSolo(pulse, effects);
    this.mount.texture.needsUpdate = true;
  }

  private drawSolo(pulse: number, effects: number) {
    const { solo, change, ctx } = this;
    this.ctx = this.soloCtx;
    this.ctx.clearRect(0, 0, ROW_WIDTH, ROW_HEIGHT);
    const x = 8;
    if (solo.growing && solo.age < 0.92) this.grow(x, solo.to, solo.age);
    else if (change < 0 && solo.age < 0.8) this.break(x, solo, solo.age, change < -1);
    else if (change > 0 && solo.age < 0.46) this.refill(x, solo, solo.age);
    else this.sprite(solo.to, x, 0, pulse);
    if (effects && this.halves) this.charms(effects);
    this.ctx = ctx;
  }

  private sprite(frame: Ink, x: number, dy = 0, scale = 0) {
    this.ctx.drawImage(
      this.sheet,
      frame * SIZE,
      0,
      SIZE,
      HEIGHT,
      x - Math.round(scale / 2),
      TOP + dy - Math.round(scale / 2),
      SIZE + scale,
      HEIGHT + scale,
    );
  }

  private pixel(x: number, y: number, color: string, w = 1, h = 1) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  private charms(effects: number) {
    // Keep the three old bindings above the first chamber.
    if (effects & RELIC) this.pixel(9, TOP - 2, "#f7d688", 15, 1);
    if (effects & PHOENIX) {
      this.pixel(15, TOP - 5, "#f46b22", 4, 4);
      this.pixel(16, TOP - 6, "#ffed99", 2, 4);
    }
    if (effects & CURSE) for (let i = 9; i <= 24; i += 5) this.pixel(i, TOP - 4, "#b064bc", 2, 3);
  }

  private break(x: number, slot: Chamber, t: number, whole = !slot.to) {
    const { from, to, wound } = slot;
    const hue = stain[wound];
    const poison = hue === Ink.Poison;
    const fire = hue === Ink.Cinder;
    const ice = hue === Ink.Frost;
    const glint = poison ? "#baca57" : fire ? "#ffab3a" : ice ? "#c9ecff" : "#ed8358";
    const fluid = poison ? "#9ab728" : fire ? "#ff6624" : ice ? "#9883c2" : "#b51e25";
    const split = poison ? 0.22 : 0.14;
    if (t < split) {
      this.sprite(t < 0.08 || hue !== Ink.Flash ? hue : from, x, -1, 2);
      for (let y = 1; y < (HEIGHT * t) / split; y++) {
        const cut = seam[y]!;
        this.pixel(x + cut - 1, TOP + y - 1, "#2a0819", 3);
        this.pixel(x + cut, TOP + y - 1, glint);
      }
      if (wound === "spikes") {
        for (let i = 0; i < 3; i++) this.pixel(x + 4 + i * 5, TOP + 8 - i, glint, 1, 14);
      }
      if (wound === "claw" || wound === "bite")
        for (let y = 0; y < 8; y++) {
          this.pixel(x + 9 - y, TOP + 6 + y, "#500c1c", 2);
          this.pixel(x + (wound === "bite" ? 9 + y : 15 - y), TOP + 6 + y, glint);
        }
      return;
    }
    this.sprite(to, x);
    const a = (t - split) * 2;
    const direction = from === 1 ? -1 : 1;
    if (a < 0.44 && !poison) {
      const offset = Math.round(1 + 11 * a);
      const fall = Math.round(60 * a * a - 19 * a);
      this.sprite(from === 1 ? Ink.Left : Ink.Right, x + direction * offset, fall);
      if (from === 2 && whole) this.sprite(Ink.Left, x - offset, fall);
    }
    // Arcing clot, rising gas bubbles, sparks or chips of ice.
    for (let j = 0; j < 8; j++) {
      const p = a * (1 + (j % 3) * 0.26);
      if (p > 1) continue;
      const dx = (j % 2 ? 1 : -1) * (3 + ((j * 7) % 13)) * p;
      const rise = poison || fire;
      const dy = rise ? -(8 + j) * p : 23 * p * p - (((j * 5) % 21) + 7) * p;
      const px = x + 9 + dx,
        py = TOP + 9 + dy;
      if (poison && j % 2 && p < 0.8) {
        this.pixel(px - 1, py, fluid, 4, 3);
        this.pixel(px, py + 1, "#39381a", 2, 1);
      }
      this.pixel(px, py, j % 3 ? fluid : glint, p < 0.65 ? 2 : 1, fire ? 3 : 2);
    }
    const drop = a * 0.91;
    if (drop < 1) {
      const px = x + 8 + direction * drop * 4,
        py = TOP + 12 + drop * drop * 26;
      this.pixel(px - 1, py - 4, "#410d1e", 4, 7);
      this.pixel(px, py - 6, fluid, 2, 8);
      this.pixel(px, py, glint);
    }
  }

  private refill(x: number, slot: Chamber, t: number) {
    const y = Math.max(0, Math.round(HEIGHT * (1 - t / 0.23)));
    this.sprite(slot.from, x);
    if (y > 0) {
      this.ctx.drawImage(
        this.sheet,
        slot.to * SIZE,
        y,
        SIZE,
        HEIGHT - y,
        x,
        TOP + y,
        SIZE,
        HEIGHT - y,
      );
      this.pixel(x + 3, TOP + y, "#ffd776", 12);
    } else this.sprite(slot.to, x, 0, Math.round(3 * (1 - (t - 0.23) / 0.23)));
    this.spark(x + 14, TOP + 10 - 26 * t, t * 2);
  }

  private spark(x: number, y: number, t: number) {
    const r = Math.round(4 * Math.sin(Math.PI * t));
    this.pixel(x - r, y, "#ffc352", 2 * r + 1);
    this.pixel(x, y - r, "#fff4be", 1, 2 * r + 1);
  }

  private grow(x: number, to: Ink, t: number) {
    const scale =
      t < 0.36
        ? Math.round(-16 + 23 * Math.sin(t * 4.36))
        : Math.max(0, Math.round(7 - 30 * (t - 0.36)));
    const lift = Math.round(-6 * Math.sin((Math.PI * t) / 0.92));
    this.sprite(t < 0.44 ? Ink.Gold : t < 0.74 ? Ink.Full : to, x, lift, scale);
    for (let i = 0; i < 5; i++) {
      const angle = i * 1.257 + t;
      this.spark(
        x + 9 + Math.cos(angle) * (9 + t * 12),
        TOP + 10 + lift + Math.sin(angle) * (9 + t * 8),
        t / 0.92,
      );
    }
  }
}
