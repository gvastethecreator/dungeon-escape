const alternateNumbers = new Set([1, 2, 5, 9, 10, 12, 16, 25]);
type Phrase = [string] | [string, string];

function lines(first: number, count: number): Phrase[] {
  return Array.from({ length: count }, (_, i) => {
    const n = first + i;
    const id = "player-line-" + String(n).padStart(2, "0");
    return alternateNumbers.has(n) ? [id, id + "-b"] : [id];
  });
}

const kills = {
  single: lines(1, 10),
  multi: lines(11, 5),
  big: lines(16, 5),
  last: lines(21, 4),
};
const pickups = {
  first: lines(33, 2),
  another: lines(35, 2),
  fourth: lines(37, 2),
  shotgun: lines(42, 3),
  shell: lines(45, 2),
  "shell-box": lines(47, 1),
  resolve: lines(48, 2),
  "time-freeze": lines(50, 2),
  "luminous-ward": lines(52, 2),
  "cull-brand": lines(54, 2),
  clarity: lines(56, 2),
  mobility: lines(58, 2),
  "annihilation-pulse": lines(60, 2),
  "phoenix-egg": lines(62, 2),
  "hand-torch": lines(64, 2),
  oil: lines(66, 1),
  map: lines(67, 1),
};
const moments = {
  gate: lines(39, 2),
  exit: lines(41, 1),
  break: lines(68, 1),
  jam: lines(69, 1),
  bite: lines(70, 3),
};
const pools = { ...kills, phoenix: lines(25, 8), ...pickups, ...moments };
export const shotgunLines = Object.values(kills).flat(2);
export const phoenixLines = pools.phoenix.flat();
export const mapLines = [...Object.values(pickups), ...Object.values(moments)].flat(2);
export type Moment = keyof typeof moments;
type Occasion = keyof typeof pools;
function passage(kind: Occasion) {
  return kind === "fourth" || kind === "gate" || kind === "exit" || kind === "jam";
}

export class PlayerLines {
  private firstKill = true;
  private pending?: { kind: Occasion; at: number; deadline: number; pickup?: Phrase };
  private last = -Infinity;
  private readonly played = new Map<Occasion, number>();
  // Tenths of a line. Keep a small outstanding balance through combat, never
  // a backlog of old reactions to play after the player has moved on.
  private pickupCredit = 5;
  private readonly recent = new Map<Occasion, Phrase[]>();
  private readonly alternateNext = new Set<Phrase>();
  private lastKind?: Occasion;

  get waitingForBite() {
    return this.pending?.kind === "bite";
  }
  get pendingLine() {
    return !!this.pending;
  }
  get pendingPickup() {
    return !!this.pending?.pickup;
  }
  get speakingPickup() {
    return this.lastKind !== undefined && Object.hasOwn(pickups, this.lastKind);
  }
  get atGate() {
    const kind = this.pending?.kind ?? this.lastKind;
    return kind !== undefined && passage(kind);
  }

  startRun() {
    this.firstKill = true;
    this.pickupCredit = 5;
    this.cancel();
  }

  interrupted() {
    if (this.speakingPickup) this.pickupCredit = Math.min(40, this.pickupCredit + 10);
  }

  cancel() {
    this.pending = undefined;
  }

  shotgun(now: number, hits: number, big: boolean, last: boolean) {
    if (!hits) return;
    const guaranteed = this.firstKill || hits > 1;
    this.firstKill = false;
    if (!guaranteed && Math.random() >= 0.25) return;
    this.queue(now, hits > 1 ? "multi" : last ? "last" : big ? "big" : "single");
  }

  phoenix(now: number) {
    this.queue(now, "phoenix");
  }

  pickup(now: number, item: string, keys: number, delay: number) {
    const kind = item === "key" ? (keys === 4 ? "fourth" : keys === 1 ? "first" : "another") : item;
    this.pickupCredit = Math.min(40, this.pickupCredit + 7);
    if (this.pickupCredit < 10 || !Object.hasOwn(pickups, kind) || this.pending) return;
    const occasion = kind as keyof typeof pickups;
    const pickup = this.choose(occasion);
    if (!pickup) return;
    const at = now + delay;
    this.pending = { kind: occasion, at, deadline: at + 2.8, pickup };
    return pickup[0];
  }

  moment(now: number, kind: Moment) {
    this.queue(now, kind, kind === "bite" ? 1.18 : 0.48);
  }

  private queue(now: number, kind: Occasion, delay = 0.54) {
    const urgent = kind === "bite" || kind === "phoenix" || kind in kills;
    if (now - this.last < (urgent ? 6 : 12) || now - (this.played.get(kind) ?? -Infinity) < 30)
      return;
    if (this.pending && !urgent && (this.pending.pickup || !passage(kind))) return;
    const at = now + delay;
    this.pending = { kind, at, deadline: at + 0.16 };
  }

  private choose(kind: Occasion) {
    const pool = pools[kind];
    if (pool.length === 1 && this.lastKind === kind) return;
    const recent = this.recent.get(kind);
    const choices = recent ? pool.filter((line) => !recent.includes(line)) : pool;
    return choices[Math.floor(Math.random() * choices.length)];
  }

  // A pickup can wait briefly for a safe gap or a pending decode. Expired
  // cues and failed starts consume neither credit nor a recorded take.
  tick(now: number, safe: boolean, warning: boolean, play: (id: string) => boolean | undefined) {
    const cue = this.pending;
    if (!cue || now < cue.at) return;
    if (now > cue.deadline || (!safe && !cue.pickup)) return this.cancel();
    if (warning || !safe) {
      if (!cue.pickup) cue.deadline = cue.at + 1.5;
      return;
    }
    const pool = pools[cue.kind];
    const line = cue.pickup ?? this.choose(cue.kind);
    if (!line) return this.cancel();
    const alternate = this.alternateNext.has(line);
    const started = play(alternate ? line[1]! : line[0]);
    if (started === undefined && cue.pickup) return;
    this.cancel();
    if (!started) return;
    if (alternate) this.alternateNext.delete(line);
    else if (line.length > 1) this.alternateNext.add(line);
    const recent = this.recent.get(cue.kind) ?? [];
    recent.push(line);
    if (recent.length >= pool.length) recent.shift();
    this.recent.set(cue.kind, recent);
    if (cue.pickup) this.pickupCredit -= 10;
    this.last = now;
    this.lastKind = cue.kind;
    this.played.set(cue.kind, now);
  }
}
