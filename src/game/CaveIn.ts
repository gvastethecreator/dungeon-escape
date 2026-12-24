/** Falling rocks during the escape. Pure rules; CaveInVfx draws them. */
import { PACE, paceMix } from "./PaceTuning";

export interface FallingRock {
  x: number;
  z: number;
  /** Seconds since the warning appeared; the rock lands at PACE.caveIn.warnSeconds. */
  age: number;
  size: number;
  /** Stable per-rock variation for the presentation. */
  seed: number;
  landed: boolean;
}

export interface CaveInFrame {
  delta: number;
  /** Null while the dungeon stands; 0..1 share of the clock already spent. */
  spent: number | null;
  player: { x: number; z: number };
  canLand: (x: number, z: number) => boolean;
}

const MAX_ROCKS = 40;
/** Rubble stays on the floor for this long. */
const RUBBLE_SECONDS = 5;
/** Rocks that fall at once when the fourth stone comes loose. */
const OPENING_ROCKS = 6;
const PLACEMENT_TRIES = 6;

export class CaveIn {
  private readonly live: FallingRock[] = [];
  private timer = 0;
  private count = 0;
  private lastX = 0;
  private lastZ = 0;

  constructor(private readonly random: () => number) {}

  get rocks(): readonly FallingRock[] {
    return this.live;
  }

  /** Advance every rock. Returns the ones that hit the floor in this tick. */
  tick(frame: CaveInFrame): FallingRock[] {
    const landed: FallingRock[] = [];
    const { delta, player } = frame;
    for (let index = this.live.length - 1; index >= 0; index -= 1) {
      const rock = this.live[index]!;
      rock.age += delta;
      if (!rock.landed && rock.age >= PACE.caveIn.warnSeconds) {
        rock.landed = true;
        landed.push(rock);
      }
      if (rock.age >= PACE.caveIn.warnSeconds + RUBBLE_SECONDS) this.live.splice(index, 1);
    }
    if (frame.spent !== null) {
      if (this.count === 0) {
        for (let index = 0; index < OPENING_ROCKS; index += 1) this.dropNear(frame);
      }
      this.timer -= delta;
      if (this.timer <= 0) {
        this.timer += paceMix(PACE.caveIn.rockSeconds, frame.spent);
        if (this.count % PACE.caveIn.aimedEvery === 0) this.dropAhead(frame);
        else this.dropNear(frame);
      }
    }
    this.lastX = player.x;
    this.lastZ = player.z;
    return landed;
  }

  clear(): void {
    this.live.length = 0;
    this.timer = 0;
    this.count = 0;
  }

  /** Land where the player will be if nothing changes: the shadow asks for a step aside. */
  private dropAhead(frame: CaveInFrame): void {
    const { player, delta } = frame;
    const lead = delta > 0 ? PACE.caveIn.warnSeconds / delta : 0;
    const x = player.x + (player.x - this.lastX) * lead;
    const z = player.z + (player.z - this.lastZ) * lead;
    if (frame.canLand(x, z)) this.drop(x, z);
    else this.dropNear(frame);
  }

  private dropNear(frame: CaveInFrame): void {
    for (let attempt = 0; attempt < PLACEMENT_TRIES; attempt += 1) {
      const angle = this.random() * Math.PI * 2;
      const radius = paceMix(PACE.caveIn.ring, this.random());
      const x = frame.player.x + Math.cos(angle) * radius;
      const z = frame.player.z + Math.sin(angle) * radius;
      if (!frame.canLand(x, z)) continue;
      this.drop(x, z);
      return;
    }
    this.count += 1;
  }

  private drop(x: number, z: number): void {
    this.count += 1;
    if (this.live.length >= MAX_ROCKS) this.live.shift();
    this.live.push({
      x,
      z,
      age: 0,
      size: 0.24 + this.random() * 0.34,
      seed: this.random(),
      landed: false,
    });
  }
}
