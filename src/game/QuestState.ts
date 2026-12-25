import { COPY, KEY_ORDER, formatTime, type KeyId } from "../ui/copy";

export interface KeyFindRecord {
  id: KeyId;
  foundAt: number;
}

export interface QuestSnapshot {
  keysFound: number;
  keysTotal: number;
  foundIds: KeyId[];
  gateOpen: boolean;
  escaped: boolean;
  runSeconds: number;
  perKeySeconds: Partial<Record<KeyId, number>>;
  objectiveText: string;
  timerLabel: string;
  keyTimerLabel: string;
}

export interface PersistedQuestState {
  foundIds: KeyId[];
  escaped: boolean;
  running: boolean;
  /** Active gameplay time when the snapshot was taken. */
  runSeconds?: number;
  /** Per-key find times in run seconds, when known. */
  perKeySeconds?: Partial<Record<KeyId, number>>;
}

export class QuestState {
  readonly totalKeys = KEY_ORDER.length;
  private readonly found = new Set<KeyId>();
  private readonly foundAt = new Map<KeyId, number>();
  private startedAt = 0;
  private escapedAt: number | null = null;
  private running = false;

  start(nowMs = performance.now()): void {
    this.found.clear();
    this.foundAt.clear();
    this.startedAt = nowMs;
    this.escapedAt = null;
    this.running = true;
  }

  restore(state: PersistedQuestState, nowMs = performance.now()): void {
    this.found.clear();
    this.foundAt.clear();
    const runSeconds = Math.max(0, state.runSeconds ?? 0);
    // Back the start time so the supplied active clock resumes at this offset.
    this.startedAt = nowMs - runSeconds * 1000;
    for (const id of KEY_ORDER) {
      if (!state.foundIds.includes(id)) continue;
      this.found.add(id);
      const foundAt = state.perKeySeconds?.[id];
      this.foundAt.set(
        id,
        typeof foundAt === "number" && Number.isFinite(foundAt)
          ? Math.max(0, Math.min(runSeconds, foundAt))
          : 0,
      );
    }
    this.escapedAt = state.escaped ? nowMs : null;
    this.running = state.running && !state.escaped;
  }

  stop(): void {
    this.running = false;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get keysFound(): number {
    return this.found.size;
  }

  get gateOpen(): boolean {
    return this.found.size >= this.totalKeys;
  }

  get escaped(): boolean {
    return this.escapedAt !== null;
  }

  hasKey(id: KeyId): boolean {
    return this.found.has(id);
  }

  collectKey(id: KeyId, nowMs = performance.now()): boolean {
    if (!this.running || this.found.has(id)) return false;
    this.found.add(id);
    this.foundAt.set(id, Math.max(0, (nowMs - this.startedAt) / 1000));
    return true;
  }

  markEscaped(nowMs = performance.now()): void {
    if (this.escapedAt !== null) return;
    this.escapedAt = nowMs;
    this.running = false;
  }

  runSeconds(nowMs = performance.now()): number {
    const end = this.escapedAt ?? nowMs;
    return Math.max(0, (end - this.startedAt) / 1000);
  }

  perKeySeconds(): Partial<Record<KeyId, number>> {
    const out: Partial<Record<KeyId, number>> = {};
    for (const id of KEY_ORDER) {
      const t = this.foundAt.get(id);
      if (t !== undefined) out[id] = t;
    }
    return out;
  }

  objectiveText(): string {
    if (this.escaped) return COPY.objective.escape;
    if (this.gateOpen) return COPY.objective.openGate;
    return COPY.objective.findKeys(this.found.size, this.totalKeys);
  }

  snapshot(nowMs = performance.now()): QuestSnapshot {
    const per = this.perKeySeconds();
    const keyBits = KEY_ORDER.map((id) => {
      const t = per[id];
      return t === undefined
        ? `${COPY.keys[id].slice(0, 1)}—`
        : `${COPY.keys[id].slice(0, 1)}${formatTime(t)}`;
    }).join(" ");
    return {
      keysFound: this.found.size,
      keysTotal: this.totalKeys,
      foundIds: KEY_ORDER.filter((id) => this.found.has(id)),
      gateOpen: this.gateOpen,
      escaped: this.escaped,
      runSeconds: this.runSeconds(nowMs),
      perKeySeconds: per,
      objectiveText: this.objectiveText(),
      timerLabel: `${COPY.timer.run} ${formatTime(this.runSeconds(nowMs))}`,
      keyTimerLabel: `${COPY.timer.keys} ${keyBits}`,
    };
  }

  endSummary(nowMs = performance.now()): string {
    const per = this.perKeySeconds();
    const keys = KEY_ORDER.map((id) => {
      const t = per[id];
      return `${COPY.keys[id]} ${t === undefined ? "—" : formatTime(t)}`;
    }).join(" · ");
    return COPY.end.winCopy(this.runSeconds(nowMs), keys);
  }
}
