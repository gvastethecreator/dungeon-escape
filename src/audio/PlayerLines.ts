function lines(first: number, count: number) {
  return Array.from(
    { length: count },
    (_, i) => "player-line-" + String(first + i).padStart(2, "0"),
  );
}

const pools = {
  single: lines(1, 10),
  multi: lines(11, 5),
  big: lines(16, 5),
  last: lines(21, 4),
  phoenix: lines(25, 8),
};
export const shotgunLines = [...pools.single, ...pools.multi, ...pools.big, ...pools.last];
export const phoenixLines = pools.phoenix;

type Occasion = keyof typeof pools;

// Only the audio clock advances the delay. Never replay a stale cue after loading or pause.
export class PlayerLines {
  private firstKill = true;
  private pending?: { kind: Occasion; at: number };
  private nextAllowed = 0;
  private readonly recent = new Map<Occasion, string[]>();

  get pendingLine() {
    return !!this.pending;
  }

  startRun() {
    this.firstKill = true;
    this.cancel();
  }

  cancel() {
    this.pending = undefined;
  }

  shotgun(now: number, hits: number, big: boolean, last: boolean) {
    if (!hits) return;
    const guaranteed = this.firstKill || hits > 1;
    this.firstKill = false;
    if (!guaranteed && Math.random() >= 0.25) return;
    const kind = hits > 1 ? "multi" : last ? "last" : big ? "big" : "single";
    this.queue(now, kind);
  }

  phoenix(now: number) {
    this.queue(now, "phoenix");
  }

  private queue(now: number, kind: Occasion) {
    const at = now + 0.54;
    if (at >= this.nextAllowed) this.pending = { kind, at };
  }

  tick(now: number, safe: boolean, play: (id: string) => boolean) {
    const cue = this.pending;
    if (!cue || now < cue.at) return;
    if (now > cue.at + 0.16) return this.cancel();
    if (!safe) return;
    const pool = pools[cue.kind];
    const recent = this.recent.get(cue.kind) ?? [];
    const choices = pool.filter((id) => !recent.includes(id));
    const id = choices[Math.floor(Math.random() * choices.length)]!;
    if (!play(id)) return;
    recent.push(id);
    if (recent.length >= pool.length) recent.shift();
    this.recent.set(cue.kind, recent);
    this.nextAllowed = now + 12;
    this.cancel();
  }
}
