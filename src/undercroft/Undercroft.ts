import {
  editMap,
  exportMap,
  generateMap,
  importMap,
  openMap,
  redo,
  undo,
  type MapDocument,
  type MapEdit,
  type MapHistory,
  type MapRoom,
} from "../dungeon/mapDocument";
import type { DungeonData, RoomBeatKind } from "../dungeon/types";
import { biomeCampaignParams } from "../systems/BiomeCampaign";
import {
  getBiomeIdentity,
  isBiomeId,
  listBiomeIdentities,
  type BiomeId,
} from "../systems/BiomeIdentity";
import { iconSvg } from "./icons";
import { InkMap, KIND_LABELS, type Box, type Marks } from "./InkMap";
import { LOOKS } from "./looks";
import { Profile } from "./Profile";
import "./undercroft.css";

const DRAFT_KEY = "dungeon-escape:undercroft";
const KINDS: readonly RoomBeatKind[] = ["safe", "skirmish", "arena", "treasure", "key", "exit"];
const FULL_DRAWING_MS = 3200;
const QUICK_DRAWING_MS = 1300;
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

export interface UndercroftHost {
  /** Start a run on exactly this map. */
  play(map: MapDocument): void;
  leave(): void;
}

/** Settings that draw a new layout. Rooms is the wish; a tight sheet may hold fewer. */
interface Brief {
  seed: string;
  biome: BiomeId;
  width: number;
  height: number;
  rooms: number;
  decor: number;
}
type Dial = "width" | "height" | "rooms" | "decor";
const DIALS: Record<Dial, { label: string; min: number; max: number; step: number }> = {
  width: { label: "Width", min: 41, max: 127, step: 2 },
  height: { label: "Height", min: 41, max: 127, step: 2 },
  rooms: { label: "Rooms", min: 8, max: 48, step: 1 },
  decor: { label: "Decoration", min: 0, max: 100, step: 10 },
};

type Tool =
  | { name: "add"; ghost: Box }
  | { name: "link"; from: number; target: number | null; x: number; y: number };

interface Grab {
  part: "move" | "resize" | "pull";
  id: number;
  /** Map before the drag. Every step edits this one, so a drag is a single undo. */
  base: MapHistory;
  dx: number;
  dy: number;
}

function newSeed(): string {
  const [a = 0] = crypto.getRandomValues(new Uint32Array(1));
  return a.toString(36).toUpperCase();
}

function dialHtml(act: string, field: string, label: string): string {
  return `<div class="uc-dial" role="group" aria-label="${label}"><span>${label}</span><button type="button" data-act="${act}:${field}:-1" aria-label="Less ${label.toLowerCase()}">-</button><input type="text" inputmode="numeric" maxlength="3" autocomplete="off" data-${act}="${field}" aria-label="${label}"><button type="button" data-act="${act}:${field}:1" aria-label="More ${label.toLowerCase()}">+</button></div>`;
}

const TEMPLATE = `
<header class="uc-bar">
  <button type="button" data-act="leave">Menu</button>
  <h2>Undercroft</h2>
  <p class="uc-say" data-say role="status" aria-live="polite"></p>
  <div class="uc-group">
    <button type="button" data-act="undo" title="Undo (Ctrl Z)" aria-keyshortcuts="Control+Z">Undo</button>
    <button type="button" data-act="redo" title="Redo (Ctrl Y)" aria-keyshortcuts="Control+Y">Redo</button>
  </div>
  <div class="uc-group">
    <button type="button" data-act="open">Open file</button>
    <button type="button" data-act="save">Save file</button>
    <input type="file" accept=".json,application/json" data-file hidden tabindex="-1">
  </div>
  <button type="button" class="uc-play" data-act="play">Play this map</button>
</header>
<div class="uc-view">
  <canvas class="uc-map" tabindex="0" role="application"></canvas>
  <div class="uc-title"><b data-title></b><small data-count></small></div>
  <div class="uc-tools" role="group" aria-label="Tools">
    <button type="button" data-act="add" title="Add a room (A)" aria-keyshortcuts="A">Add room</button>
    <button type="button" data-act="reroll" title="Reroll every unlocked room (R)" aria-keyshortcuts="R">Reroll the rest</button>
    <button type="button" data-act="keys" aria-expanded="false" aria-controls="uc-keys">Shortcuts</button>
  </div>
  <dl class="uc-slip uc-keys" aria-label="Room controls" id="uc-keys" hidden>
    <dt>N, P</dt><dd>Next or previous room</dd>
    <dt>Arrows</dt><dd>Move the room</dd>
    <dt>Shift + arrows</dt><dd>Resize it</dd>
    <dt>L</dt><dd>Lock or unlock</dd>
    <dt>C</dt><dd>Link to another room</dd>
    <dt>Delete</dt><dd>Remove the room</dd>
    <dt>A</dt><dd>Add a room</dd>
    <dt>R</dt><dd>Reroll the rest</dd>
    <dt>Ctrl Z, Ctrl Y</dt><dd>Undo, redo</dd>
    <dt>Esc</dt><dd>Drop the tool or room</dd>
  </dl>
  <section class="uc-slip uc-room" data-room aria-label="Selected room" hidden>
    <header><b data-name></b><button type="button" data-act="close" aria-label="Close room">x</button></header>
    <div class="uc-kinds" role="group" aria-label="Room type">${KINDS.map((kind) => `<button type="button" data-act="kind:${kind}">${iconSvg(kind)}<span>${KIND_LABELS[kind]}</span></button>`).join("")}</div>
    <div class="uc-sizes">${dialHtml("room", "width", "Width")}${dialHtml("room", "height", "Height")}</div>
    <div class="uc-kinds">
      <button type="button" data-act="lock" aria-keyshortcuts="L">${iconSvg("lock")}<span></span></button>
      <button type="button" data-act="link" aria-keyshortcuts="C">Link</button>
      <button type="button" data-act="reroll-room">Reroll</button>
      <button type="button" data-act="remove" aria-keyshortcuts="Delete">Remove</button>
    </div>
  </section>
</div>
<div class="uc-strip"><canvas role="img"></canvas></div>
<footer class="uc-desk">
  <div class="uc-wells" role="group" aria-label="Biome">${listBiomeIdentities()
    .map(
      ({ id, label }) =>
        `<button type="button" data-act="biome:${id}" data-biome-id="${id}"><i></i><span>${label}</span></button>`,
    )
    .join("")}</div>
  <div class="uc-settings">
    <label class="uc-seed"><span>Seed</span><input type="text" maxlength="96" autocomplete="off" spellcheck="false" data-seed></label>
    ${(Object.keys(DIALS) as Dial[]).map((dial) => dialHtml("dial", dial, DIALS[dial].label)).join("")}
    <button type="button" class="uc-new" data-act="new">Draw a new map</button>
  </div>
</footer>`;

/** The map editor. It owns the document; every change goes through the map engine. */
export class Undercroft {
  readonly #el: HTMLElement;
  readonly #host: UndercroftHost;
  readonly #map: InkMap;
  readonly #profile: Profile;
  readonly #canvas: HTMLCanvasElement;
  readonly #panel: HTMLElement;
  readonly #file: HTMLInputElement;
  readonly #watcher = new ResizeObserver(() => this.#fit());
  #history!: MapHistory;
  #brief!: Brief;
  #open = false;
  #selected: number | null = null;
  #hover: number | null = null;
  #tool: Tool | null = null;
  #grab: Grab | null = null;
  #pointer: [number, number] | null = null;
  #nudge: { id: number; base: MapHistory; at: number } | null = null;
  #frame = 0;
  #drawing: { from: number; ms: number } | null = null;
  #draftTimer = 0;

  constructor(root: HTMLElement, host: UndercroftHost) {
    this.#host = host;
    this.#el = document.createElement("div");
    this.#el.className = "uc";
    this.#el.tabIndex = -1;
    this.#el.innerHTML = TEMPLATE;
    root.append(this.#el);
    this.#canvas = this.#find("canvas.uc-map");
    this.#panel = this.#find("[data-room]");
    this.#file = this.#find("[data-file]");
    this.#map = new InkMap(this.#canvas);
    this.#profile = new Profile(this.#find(".uc-strip canvas"), {
      select: (id) => {
        this.#finishDrawing();
        this.#setTool(null);
        this.#select(id);
      },
      hover: (id) => this.#setHover(id),
      pull: (id, kind) => {
        this.#grab ??= { part: "pull", id, base: this.#history, dx: 0, dy: 0 };
        this.#dragEdit({ op: "retype", id, kind });
      },
      release: () => this.#drop(),
    });
    this.#el.addEventListener("click", (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>("[data-act]");
      if (button && !button.disabled) this.#act(button.dataset.act!);
    });
    this.#el.addEventListener("change", (e) => this.#typed(e.target as HTMLInputElement));
    this.#canvas.addEventListener("pointerdown", (e) => this.#down(e));
    this.#canvas.addEventListener("pointermove", (e) => {
      this.#pointer = this.#local(e);
      this.#request();
    });
    this.#canvas.addEventListener("pointerup", () => this.#drop());
    this.#canvas.addEventListener("pointercancel", () => this.#drop());
    this.#canvas.addEventListener("pointerleave", () => {
      this.#pointer = null;
      if (!this.#grab) this.#setHover(null);
    });
    void Promise.all([
      document.fonts.load("23px Hierro Display"),
      document.fonts.load("12px 'Hierro Text'"),
    ]).then(() => this.#request());
  }

  open(): void {
    if (this.#open) return;
    this.#open = true;
    this.#el.hidden = false;
    // Capture keeps the game's own shortcuts from acting underneath.
    window.addEventListener("keydown", this.#key, true);
    window.addEventListener("pagehide", this.#keepDraft);
    if (!this.#history) this.#restore();
    this.#watcher.observe(this.#find(".uc-view"));
    this.#watcher.observe(this.#find(".uc-strip"));
    this.#fit();
    this.#sync();
    this.#draw(FULL_DRAWING_MS);
    this.#canvas.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.#open) return;
    this.#open = false;
    this.#keepDraft();
    window.removeEventListener("keydown", this.#key, true);
    window.removeEventListener("pagehide", this.#keepDraft);
    this.#watcher.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#finishDrawing();
    this.#el.hidden = true;
  }

  /** Reports a problem from the host in the editor's own status line. */
  tell(text: string, refused = false): void {
    const say = this.#find("[data-say]");
    say.classList.toggle("is-refused", refused);
    say.textContent = text;
  }

  #find<T extends HTMLElement>(selector: string): T {
    return this.#el.querySelector<T>(selector)!;
  }

  get #document(): MapDocument {
    return this.#history.present.document;
  }

  #room(id: number | null = this.#selected): MapRoom | undefined {
    return this.#document.rooms.find((room) => room.id === id);
  }

  // Document -----------------------------------------------------------------

  #restore(): void {
    try {
      const draft = localStorage.getItem(DRAFT_KEY);
      if (draft) {
        this.#history = importMap(draft);
        this.#adopt();
        this.tell("Your last map is back.");
        return;
      }
    } catch {
      // A damaged draft must not keep the editor shut.
    }
    const { mapWidth, mapHeight, roomTarget, decorDensity } = biomeCampaignParams("ancient");
    this.#brief = {
      seed: newSeed(),
      biome: "ancient",
      width: mapWidth,
      height: mapHeight,
      rooms: roomTarget,
      decor: decorDensity,
    };
    this.#history = openMap(this.#generate(this.#brief));
    this.tell("Select a room on the map or on the ridge below.");
  }

  #keepDraft = (): void => {
    window.clearTimeout(this.#draftTimer);
    try {
      localStorage.setItem(DRAFT_KEY, exportMap(this.#document));
    } catch {
      this.tell("This browser cannot keep the draft. Save a file.", true);
    }
  };

  /** Reads the settings back from the document. */
  #adopt(): void {
    const { seed, biome, width, height, rooms, decorDensity = 1 } = this.#document;
    this.#brief = {
      seed,
      biome,
      width,
      height,
      rooms: rooms.length,
      decor: Math.round(decorDensity * 100),
    };
  }

  #generate({ seed, biome, width, height, rooms, decor }: Brief): MapDocument {
    const { minRoomSize, maxRoomSize, corridorRadius, roomPadding, loopRate } =
      biomeCampaignParams(biome);
    return generateMap(seed, {
      biome,
      width,
      height,
      roomTarget: rooms,
      decorDensity: decor / 100,
      minRoomSize,
      maxRoomSize,
      corridorRadius,
      roomPadding,
      extraConnectionRate: loopRate / 100,
    }).document;
  }

  /** A new layout. The old one stays one undo away. */
  #redraw(change: Partial<Brief>, ms: number): void {
    const brief = { ...this.#brief, ...change };
    try {
      this.#replace(openMap(this.#generate(brief)));
    } catch (error) {
      this.tell(error instanceof Error ? error.message : "Could not draw this map.", true);
      this.#sync();
      return;
    }
    this.#brief = brief;
    this.#sync();
    this.#draw(ms);
    const drawn = this.#document.rooms.length;
    this.tell(
      drawn < brief.rooms
        ? `Only ${drawn} of ${brief.rooms} rooms fit. Undo brings the last map back.`
        : "New map. Undo brings the last one back.",
    );
  }

  #replace(next: MapHistory): void {
    this.#setTool(null);
    this.#selected = null;
    this.#commit({
      past: [...this.#history.past.slice(-63), this.#document],
      present: next.present,
      future: [],
    });
  }

  #commit(history: MapHistory): void {
    this.#history = history;
    if (!this.#room()) this.#selected = null;
    this.#showMap();
    this.#sync();
    window.clearTimeout(this.#draftTimer);
    this.#draftTimer = window.setTimeout(this.#keepDraft, 500);
  }

  #showMap(): void {
    const { dungeon, document } = this.#history.present;
    this.#map.show({
      dungeon,
      biome: document.biome,
      locked: new Set(document.rooms.filter((room) => room.locked).map((room) => room.id)),
    });
    this.#profile.show(this.#map.plan!);
    this.#request();
  }

  #edit(edit: MapEdit, done: string): boolean {
    this.#nudge = null;
    const result = editMap(this.#history, edit);
    if (!result.ok) {
      this.tell(result.reason, true);
      return false;
    }
    this.#finishDrawing();
    this.#commit(result.history);
    this.tell(done);
    return true;
  }

  /** One step of a drag, always counted from the map before it. */
  #dragEdit(edit: MapEdit): boolean {
    const { base } = this.#grab!,
      result = editMap(base, edit);
    if (!result.ok) {
      this.tell(result.reason, true);
      return false;
    }
    this.#commit(result.history);
    this.tell("");
    return true;
  }

  // Commands -----------------------------------------------------------------

  #act(command: string): void {
    const [name, arg = "", sign] = command.split(":"),
      room = this.#room();
    switch (name) {
      case "leave":
        return this.#host.leave();
      case "play":
        return this.#host.play(this.#document);
      case "undo":
      case "redo": {
        this.#nudge = null;
        this.#setTool(null);
        const result = (name === "undo" ? undo : redo)(this.#history);
        if (!result.ok) return this.tell(result.reason, true);
        this.#finishDrawing();
        this.#commit(result.history);
        this.#adopt();
        this.#sync();
        return this.tell(name === "undo" ? "Undone." : "Done again.");
      }
      case "open":
        return this.#file.click();
      case "save":
        return this.#saveFile();
      case "new":
        return this.#redraw({ seed: newSeed() }, FULL_DRAWING_MS);
      case "biome":
        if (isBiomeId(arg) && arg !== this.#document.biome)
          this.#redraw({ biome: arg }, QUICK_DRAWING_MS);
        return;
      case "dial": {
        const dial = arg as Dial;
        return this.#turn(dial, this.#brief[dial] + Number(sign) * DIALS[dial].step);
      }
      case "keys": {
        const keys = this.#find("#uc-keys");
        keys.hidden = !keys.hidden;
        this.#find('[data-act="keys"]').setAttribute("aria-expanded", String(!keys.hidden));
        return;
      }
      case "add":
        return this.#startAdding();
      case "reroll": {
        const kept = this.#document.rooms.filter((r) => r.locked).length;
        if (
          this.#edit(
            { op: "reroll", seed: newSeed() },
            kept ? `Rerolled. ${kept} locked stayed as they were.` : "Every room rerolled.",
          )
        )
          this.#draw(QUICK_DRAWING_MS);
        return;
      }
    }
    if (!room) return;
    const title = `Room ${room.id + 1}`;
    switch (name) {
      case "close":
        this.#select(null);
        this.#canvas.focus({ preventScroll: true });
        break;
      case "lock":
        this.#edit(
          { op: "lock", id: room.id, locked: !room.locked },
          room.locked ? `${title} is unlocked.` : `${title} is locked. A reroll leaves it alone.`,
        );
        break;
      case "kind":
        this.#retype(room, arg as RoomBeatKind);
        break;
      case "room":
        this.#resize(room, arg as "width" | "height", room[arg as "width"] + Number(sign));
        break;
      case "reroll-room":
        this.#edit({ op: "reroll", room: room.id, seed: newSeed() }, `${title} rerolled.`);
        break;
      case "remove":
        if (this.#edit({ op: "remove", id: room.id }, `${title} is gone.`))
          this.#canvas.focus({ preventScroll: true });
        break;
      case "link":
        if (this.#tool?.name === "link") this.#setTool(null);
        else {
          this.#setTool({ name: "link", from: room.id, target: null, x: 0, y: 0 });
          this.tell("Choose the other room. A room already linked is cut loose.");
          this.#canvas.focus({ preventScroll: true });
        }
        break;
    }
  }

  /** Keys and the exit are counted, so choosing one trades places with the nearest. */
  #retype(room: MapRoom, kind: RoomBeatKind): void {
    if (kind === room.kind) return;
    const done = `Room ${room.id + 1} is now ${KIND_LABELS[kind].toLowerCase()}.`;
    if (kind !== "key" && kind !== "exit") {
      if (room.kind === "key" || room.kind === "exit")
        this.tell(`Give the ${room.kind} to another room and this one takes its type.`, true);
      else this.#edit({ op: "retype", id: room.id, kind }, done);
      return;
    }
    const distance = (r: MapRoom) => (r.x - room.x) ** 2 + (r.y - room.y) ** 2,
      holders = this.#document.rooms.filter((r) => r.kind === kind);
    const free = holders.filter((r) => !r.locked).sort((a, b) => distance(a) - distance(b));
    // The nearest trade can break the pacing of the route, so try the others too.
    for (const other of free) {
      const result = editMap(this.#history, { op: "swap", from: room.id, to: other.id });
      if (!result.ok) continue;
      this.#nudge = null;
      this.#commit(result.history);
      this.tell(`${done} Room ${other.id + 1} took its old type.`);
      return;
    }
    this.#edit({ op: "swap", from: room.id, to: (free[0] ?? holders[0]!).id }, done);
  }

  #resize(room: MapRoom, side: "width" | "height", value: number): void {
    const { id, width, height } = room;
    this.#edit(
      { op: "resize", id, width, height, [side]: value },
      `Room ${id + 1} is ${side === "width" ? value : width} by ${side === "height" ? value : height}.`,
    );
    this.#sync();
  }

  #turn(dial: Dial, wanted: number): void {
    const { min, max, step, label } = DIALS[dial];
    if (!Number.isFinite(wanted)) {
      this.tell(`${label} goes from ${min} to ${max}.`, true);
      return this.#sync();
    }
    let value = Math.min(max, Math.max(min, Math.round(wanted)));
    if (step === 2) value = min + Math.round((value - min) / 2) * 2;
    if (value === this.#brief[dial]) return this.#sync();
    if (dial !== "decor") return this.#redraw({ [dial]: value }, QUICK_DRAWING_MS);
    if (this.#edit({ op: "dress", decorDensity: value / 100 }, `Decoration ${value}%.`))
      this.#brief.decor = value;
    this.#sync();
  }

  #typed(input: HTMLInputElement): void {
    if (input === this.#file) return void this.#openFile();
    if (input.dataset.seed !== undefined) {
      const seed = input.value.trim();
      if (seed && seed !== this.#document.seed) this.#redraw({ seed }, FULL_DRAWING_MS);
      else this.#sync();
      return;
    }
    const value = Number.parseInt(input.value, 10);
    if (input.dataset.dial) return this.#turn(input.dataset.dial as Dial, value);
    const room = this.#room();
    if (input.dataset.room && room)
      this.#resize(room, input.dataset.room as "width" | "height", value);
  }

  #saveFile(): void {
    const { biome, seed } = this.#document,
      link = document.createElement("a"),
      name = `undercroft-${biome}-${seed.replace(/[^\w-]+/g, "-").slice(0, 40)}.json`;
    link.href = URL.createObjectURL(
      new Blob([exportMap(this.#document)], { type: "application/json" }),
    );
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    this.tell(`Saved as ${name}.`);
  }

  async #openFile(): Promise<void> {
    const file = this.#file.files?.[0];
    this.#file.value = "";
    if (!file) return;
    try {
      const history = importMap(await file.text());
      this.#replace(history);
      this.#adopt();
      this.#sync();
      this.#draw(FULL_DRAWING_MS);
      this.tell(`${file.name} is open.`);
    } catch (error) {
      this.tell(error instanceof Error ? error.message : "Could not open this file.", true);
    }
  }

  // Selection and tools --------------------------------------------------------

  #select(id: number | null): void {
    this.#selected = id;
    this.#nudge = null;
    this.#sync();
    this.#request();
    const room = this.#room();
    if (!room) return;
    this.tell(
      room.locked
        ? `Room ${id! + 1} is locked. Unlock it to change it.`
        : `Room ${id! + 1}, ${KIND_LABELS[this.#map.plan!.mark(id!)].toLowerCase()}. Drag it or use the arrow keys.`,
    );
  }

  #setHover(id: number | null): void {
    if (id === this.#hover) return;
    this.#hover = id;
    this.#request();
  }

  #setTool(tool: Tool | null): void {
    this.#tool = tool;
    this.#sync();
    this.#request();
  }

  #startAdding(): void {
    if (this.#tool?.name === "add") return this.#setTool(null);
    const { width, height } = this.#document,
      ghost = { x: (width >> 1) - 3, y: (height >> 1) - 3, width: 7, height: 7 };
    // Start on a free spot, so the keyboard can place it at once.
    let best = Infinity;
    for (let y = 2; y <= height - 9; y += 2)
      for (let x = 2; x <= width - 9; x += 2) {
        const d = (x - width / 2) ** 2 + (y - height / 2) ** 2;
        if (d >= best || !this.#fits({ x, y, width: 7, height: 7 })) continue;
        best = d;
        Object.assign(ghost, { x, y });
      }
    this.#finishDrawing();
    this.#selected = null;
    this.#setTool({ name: "add", ghost });
    this.tell("Place the room on empty paper. Click, or arrows and Enter.");
    this.#canvas.focus({ preventScroll: true });
  }

  #fits({ x, y, width, height }: Box): boolean {
    const map = this.#document;
    return (
      x >= 2 &&
      y >= 2 &&
      x + width <= map.width - 2 &&
      y + height <= map.height - 2 &&
      !map.rooms.some(
        (r) =>
          x < r.x + r.width + 4 &&
          r.x < x + width + 4 &&
          y < r.y + r.height + 4 &&
          r.y < y + height + 4,
      )
    );
  }

  #useTool(): void {
    const tool = this.#tool;
    if (tool?.name === "add") {
      if (!this.#edit({ op: "add", ...tool.ghost }, "")) return;
      const added = this.#document.rooms.at(-1)!;
      this.#setTool(null);
      this.#select(added.id);
      this.tell(`Room ${added.id + 1} added and linked to the nearest room.`);
    } else if (tool?.name === "link") {
      const { from, target } = tool;
      if (target === null || target === from) return this.#setTool(null);
      const linked = this.#map.plan!.neighbours(from).includes(target);
      const done = this.#edit(
        { op: linked ? "disconnect" : "connect", from, to: target },
        `Rooms ${from + 1} and ${target + 1} are ${linked ? "no longer linked" : "linked"}.`,
      );
      // After a refusal the tool stays in hand for another room.
      if (done) this.#setTool(null);
    }
  }

  // Pointer --------------------------------------------------------------------

  #local(e: PointerEvent): [number, number] {
    const box = this.#canvas.getBoundingClientRect();
    return [
      ((e.clientX - box.left) * this.#canvas.width) / box.width,
      ((e.clientY - box.top) * this.#canvas.height) / box.height,
    ];
  }

  #overHandle(px: number, py: number): boolean {
    const room = this.#room();
    if (!room || room.locked) return false;
    const [x, y] = this.#map.handle(room);
    return Math.abs(px - x) < 12 && Math.abs(py - y) < 12;
  }

  #down(e: PointerEvent): void {
    if (e.button) return;
    const [px, py] = this.#local(e),
      [x, y] = this.#map.toCell(px, py);
    this.#finishDrawing();
    this.#pointer = [px, py];
    if (this.#tool) {
      this.#aim();
      return this.#useTool();
    }
    const resize = this.#overHandle(px, py),
      hit = resize ? this.#room()! : this.#map.plan!.roomAt(x, y);
    if (!hit) return this.#select(null);
    this.#canvas.setPointerCapture(e.pointerId);
    if (hit.id !== this.#selected) this.#select(hit.id);
    this.#nudge = null;
    this.#grab = {
      part: resize ? "resize" : "move",
      id: hit.id,
      base: this.#history,
      dx: x - (resize ? hit.x + hit.width : hit.x),
      dy: y - (resize ? hit.y + hit.height : hit.y),
    };
    this.#panel.classList.add("is-away");
  }

  /** The tool or the drag follows the latest pointer position, once per frame. */
  #aim(): void {
    if (!this.#pointer) return;
    const [px, py] = this.#pointer,
      [x, y] = this.#map.toCell(px, py),
      over = this.#map.plan!.roomAt(x, y)?.id ?? null;
    if (this.#grab) return this.#drag(x, y);
    this.#hover = over;
    if (this.#tool?.name === "add") {
      const { ghost } = this.#tool;
      ghost.x = Math.round(x - ghost.width / 2);
      ghost.y = Math.round(y - ghost.height / 2);
    } else if (this.#tool?.name === "link")
      Object.assign(this.#tool, { x, y, target: over === this.#tool.from ? null : over });
    this.#canvas.style.cursor = this.#tool
      ? "crosshair"
      : this.#overHandle(px, py)
        ? "nwse-resize"
        : over === null
          ? "default"
          : this.#room(over)?.locked
            ? "pointer"
            : "grab";
  }

  #drag(px: number, py: number): void {
    const { part, id, dx, dy } = this.#grab!,
      now = this.#room(id)!;
    if (part === "pull") return;
    const x = Math.round(px - dx),
      y = Math.round(py - dy);
    if (part === "resize") {
      const side = (v: number) => Math.min(18, Math.max(3, v)),
        width = side(x - now.x),
        height = side(y - now.y);
      if (width === now.width && height === now.height) return;
      for (const [w, h] of [
        [width, height],
        [width, now.height],
        [now.width, height],
      ] as const)
        if (this.#dragEdit({ op: "resize", id, width: w, height: h })) return;
      return;
    }
    if (x === now.x && y === now.y) return;
    this.#canvas.style.cursor = "grabbing";
    // Slide along an obstacle instead of sticking to it.
    for (const [tx, ty] of [
      [x, y],
      [x, now.y],
      [now.x, y],
    ] as const) {
      if (tx === now.x && ty === now.y) continue;
      if (this.#dragEdit({ op: "move", id, x: tx, y: ty })) return;
      if (now.locked) return;
    }
  }

  #drop(): void {
    const grab = this.#grab;
    if (!grab) return;
    if (this.#pointer && grab.part !== "pull") this.#aim();
    this.#grab = null;
    this.#panel.classList.remove("is-away");
    const before = grab.base.present.document.rooms.find((r) => r.id === grab.id)!,
      now = this.#room(grab.id)!;
    const same = (["x", "y", "width", "height", "kind"] as const).every(
      (key) => before[key] === now[key],
    );
    // A room put back where it was leaves nothing to undo.
    if (same) this.#commit(grab.base);
    else
      this.tell(
        grab.part === "move"
          ? `Room ${grab.id + 1} moved. Its passages were cut again.`
          : grab.part === "resize"
            ? `Room ${grab.id + 1} is ${now.width} by ${now.height}.`
            : `Room ${grab.id + 1} is now ${KIND_LABELS[now.kind].toLowerCase()}.`,
      );
    this.#sync();
    this.#request();
  }

  back(): void {
    if (!this.#find("#uc-keys").hidden) this.#act("keys");
    else if (this.#drawing) this.#finishDrawing();
    else if (this.#tool) this.#setTool(null);
    else if (this.#selected !== null) this.#select(null);
    else this.#host.leave();
  }

  // Keyboard -------------------------------------------------------------------

  #key = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement,
      key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    // Let the shared shortcut handler decide whether mode changes are allowed.
    if ((e.code === "Digit2" || e.code === "Digit3") && !target.closest("input")) return;
    if (key === "Escape") return;
    e.stopPropagation();
    if (target.closest("input") || e.altKey) return;
    if (e.ctrlKey || e.metaKey) {
      if (key === "z" || key === "y") {
        e.preventDefault();
        this.#act(key === "y" || e.shiftKey ? "redo" : "undo");
      }
      return;
    }
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      key
    ];
    if (arrow) {
      if (this.#arrow(arrow[0]!, arrow[1]!, e.shiftKey)) e.preventDefault();
      return;
    }
    if (key === "Enter" || key === " ") {
      if (target !== this.#canvas || !this.#tool) return;
      e.preventDefault();
      this.#useTool();
      return;
    }
    if (key === "n" || key === "p") return this.#walk(key === "n" ? 1 : -1);
    if (e.repeat) return;
    const command = {
      l: "lock",
      c: "link",
      Delete: "remove",
      Backspace: "remove",
      a: "add",
      r: "reroll",
    }[key];
    if (command) this.#act(command);
  };

  #arrow(dx: number, dy: number, resize: boolean): boolean {
    if (this.#tool?.name === "add") {
      const { ghost } = this.#tool,
        map = this.#document;
      ghost.x = Math.min(map.width - ghost.width - 2, Math.max(2, ghost.x + dx));
      ghost.y = Math.min(map.height - ghost.height - 2, Math.max(2, ghost.y + dy));
      this.#pointer = null;
      this.#request();
      return true;
    }
    const room = this.#room();
    if (!room || this.#tool) return false;
    this.#finishDrawing();
    // Quick steps on one room count as a single change.
    const now = performance.now(),
      last = this.#nudge,
      base = last?.id === room.id && now - last.at < 700 ? last.base : this.#history,
      { id, x, y, width, height } = room;
    const result = editMap(
      base,
      resize
        ? { op: "resize", id, width: width + dx, height: height + dy }
        : { op: "move", id, x: x + dx, y: y + dy },
    );
    if (!result.ok) this.tell(result.reason, true);
    else {
      this.#commit(result.history);
      this.#nudge = { id, base, at: now };
      this.tell(
        resize
          ? `Room ${id + 1} is ${width + dx} by ${height + dy}.`
          : `Room ${id + 1} at ${x + dx}, ${y + dy}.`,
      );
    }
    return true;
  }

  /** Next or previous room, from the entrance outwards. */
  #walk(step: number): void {
    const { beats } = this.#history.present.dungeon,
      order = this.#document.rooms
        .map((room) => room.id)
        .sort((a, b) => beats[a]!.depth - beats[b]!.depth || a - b),
      linking = this.#tool?.name === "link" ? this.#tool : null,
      at = order.indexOf((linking ? linking.target : this.#selected) ?? -1);
    let next =
      order[at < 0 && step < 0 ? order.length - 1 : (at + step + order.length) % order.length]!;
    this.#finishDrawing();
    this.#pointer = null;
    if (!linking) return this.#select(next);
    if (next === linking.from)
      next = order[(order.indexOf(next) + step + order.length) % order.length]!;
    const [x, y] = this.#map.plan!.centre(this.#map.plan!.rooms.get(next)!),
      linked = this.#map.plan!.neighbours(linking.from).includes(next);
    this.#hover = next;
    this.#setTool({ ...linking, target: next, x, y });
    this.tell(`Enter to ${linked ? "cut the link with" : "link"} room ${next + 1}.`);
  }

  // Drawing --------------------------------------------------------------------

  #fit(): void {
    const view = this.#find(".uc-view"),
      strip = this.#find(".uc-strip"),
      W = view.clientWidth,
      H = this.#canvas.clientHeight;
    if (!W || !H) return;
    if (this.#canvas.width !== W || this.#canvas.height !== H || !this.#map.plan) {
      const wide = W > 900;
      this.#map.resize(W, H, {
        side: wide ? 186 : 14,
        head: wide ? 24 : 72,
        foot: wide ? 24 : 60,
        notes: wide,
      });
      this.#showMap();
    }
    this.#profile.resize(strip.clientWidth, strip.clientHeight);
    this.#place();
    this.#paint();
  }

  #draw(ms: number): void {
    if (calm.matches || !this.#map.plan) return;
    this.#map.begin();
    this.#drawing = { from: 0, ms };
    this.#request();
  }

  #finishDrawing(): void {
    if (!this.#drawing) return;
    this.#drawing = null;
    this.#map.finish();
    this.#request();
  }

  /** Nothing is drawn until something asks for a frame. */
  #request(): void {
    if (this.#frame || !this.#open) return;
    this.#frame = requestAnimationFrame((now) => {
      this.#frame = 0;
      if (this.#drawing) {
        this.#drawing.from ||= now;
        const share = (now - this.#drawing.from) / this.#drawing.ms;
        if (share < 1) {
          this.#map.progress = share;
          this.#request();
        } else {
          this.#drawing = null;
          this.#map.finish();
        }
      }
      this.#aim();
      this.#paint();
    });
  }

  #paint(): void {
    const tool = this.#tool,
      marks: Marks = { selected: this.#selected, hover: this.#hover };
    if (tool?.name === "add") marks.ghost = { ...tool.ghost, fits: this.#fits(tool.ghost) };
    if (tool?.name === "link") {
      marks.linked = this.#map.plan!.neighbours(tool.from);
      if (tool.x || tool.y) marks.cord = tool;
    }
    this.#map.paint(marks);
    this.#profile.paint({
      selected: this.#selected,
      hover: this.#hover,
      progress: this.#map.progress,
    });
  }

  /** Puts the room slip beside its room, inside the sheet. */
  #place(): void {
    const room = this.#room(),
      panel = this.#panel;
    if (!room || getComputedStyle(panel).position !== "absolute") {
      panel.style.transform = "";
      return;
    }
    const [x, y] = this.#map.toPixel(room.x, room.y),
      s = this.#map.scale,
      W = this.#canvas.width,
      H = this.#canvas.height,
      w = panel.offsetWidth,
      h = panel.offsetHeight,
      after = x + room.width * s + 24,
      // A wide sheet has room beside the map; a narrow one only beside the room.
      gutter = this.#map.originX - 30 - w,
      left =
        gutter < 160
          ? after + w < W - 8
            ? after
            : x - 20 - w
          : room.x + room.width / 2 < this.#document.width / 2
            ? gutter
            : W - this.#map.originX + 30,
      top = y + (room.height * s - h) / 2;
    panel.style.transform = `translate(${Math.round(Math.max(8, Math.min(W - w - 8, left)))}px,${Math.round(Math.max(8, Math.min(H - h - 8, top)))}px)`;
  }

  #sync(): void {
    const { biome, seed, rooms } = this.#document,
      room = this.#room(),
      mark = room && (room.id === this.#document.entrance ? "entrance" : room.kind),
      label = getBiomeIdentity(biome).label;
    for (const button of this.#el.querySelectorAll<HTMLButtonElement>("[data-act]")) {
      const [name, arg] = button.dataset.act!.split(":");
      const press = (on: boolean) => button.setAttribute("aria-pressed", String(on));
      if (name === "undo") button.disabled = !this.#history.past.length;
      else if (name === "redo") button.disabled = !this.#history.future.length;
      else if (name === "biome") press(arg === biome);
      else if (name === "add") press(this.#tool?.name === "add");
      else if (name === "link") {
        press(this.#tool?.name === "link");
        button.disabled = !!room?.locked;
      } else if (name === "kind") {
        press(arg === mark);
        button.disabled = mark === "entrance" || !!room?.locked;
      } else if (name === "lock") {
        press(!!room?.locked);
        button.querySelector("span")!.textContent = room?.locked ? "Unlock" : "Lock";
      } else if (name === "room" || name === "reroll-room" || name === "remove")
        button.disabled = !!room?.locked;
    }
    this.#el.style.setProperty("--paper-ink", LOOKS[biome].ink);
    this.#find("[data-title]").textContent = label;
    this.#find("[data-count]").textContent = `${rooms.length} rooms · seed ${seed}`;
    this.#find<HTMLInputElement>("[data-seed]").value = seed;
    for (const input of this.#el.querySelectorAll<HTMLInputElement>("[data-dial]"))
      input.value = String(this.#brief[input.dataset.dial as Dial]);
    for (const input of this.#panel.querySelectorAll<HTMLInputElement>("[data-room]")) {
      input.value = String(room?.[input.dataset.room as "width"] ?? "");
      input.disabled = !!room?.locked;
    }
    this.#canvas.setAttribute(
      "aria-label",
      `${label} map, ${rooms.length} rooms. N and P walk the rooms, arrows move the selected one.`,
    );
    const route = this.#map.plan?.path ?? [];
    this.#profile.canvas.setAttribute(
      "aria-label",
      `Danger along the main route: ${route.map((r) => KIND_LABELS[this.#map.plan!.mark(r.id)]).join(", ")}.`,
    );
    this.#panel.hidden = !room || this.#tool !== null;
    if (room && mark)
      this.#find("[data-name]").textContent = `Room ${room.id + 1} · ${KIND_LABELS[mark]}`;
    if (!this.#grab) this.#place();
  }
}

/** Draws a run's map once, before the player walks into it. */
export function presentMap(
  root: HTMLElement,
  dungeon: DungeonData,
  biome: BiomeId,
  animate: boolean,
  shorten: AbortSignal,
): { completion: Promise<"completed" | "cancelled">; stop(): void } {
  const el = document.createElement("div"),
    canvas = document.createElement("canvas");
  el.className = "uc-intro";
  const title = document.createElement("div"),
    name = document.createElement("b"),
    note = document.createElement("small");
  title.className = "uc-title";
  name.textContent = getBiomeIdentity(biome).label;
  if (dungeon.floor && dungeon.floor.count > 1)
    note.textContent = `Floor ${dungeon.floor.number} of ${dungeon.floor.count}`;
  const tip = document.createElement("p");
  tip.textContent = "Four keys reveal the way to the gate.";
  title.append(name, note);
  title.style.setProperty("--paper-ink", LOOKS[biome].ink);
  el.append(canvas, title, tip);
  const map = new InkMap(canvas),
    W = root.clientWidth,
    H = root.clientHeight,
    pad = W > 900 ? 40 : 16;
  map.resize(W, H, {
    side: pad,
    head: Math.min(140, H * 0.18),
    foot: Math.min(116, H * 0.16),
    notes: false,
  });
  map.show({ dungeon, biome, locked: new Set(), bare: true });
  // The first 3D submission may block JS. Keep the lamp on the compositor,
  // using only coordinates from this dungeon and the map's actual projection.
  const [x, y] = map.toPixel(dungeon.spawn.x + 0.5, dungeon.spawn.y + 0.5);
  el.style.setProperty("--entry-x", (100 * x) / W + "%");
  el.style.setProperty("--entry-y", (100 * y) / H + "%");
  const duration = 1930;
  const route = map.plan?.route ?? [];
  let travel: Animation | undefined;
  let lamp: HTMLElement | undefined;
  if (animate && route.length > 1) {
    lamp = document.createElement("i");
    lamp.className = "uc-ember";
    el.append(lamp);
    const steps = route.map(([x, y]) => {
      const [left, top] = map.toPixel(x, y);
      return { transform: `translate(${left}px,${top}px)` };
    });
    travel = lamp.animate(steps, {
      delay: duration * 0.13,
      duration: duration * 0.87,
      fill: "both",
    });
  }
  root.append(el);
  let frame = 0,
    settle: (result: "completed" | "cancelled") => void = () => {};
  const completion = new Promise<"completed" | "cancelled">((resolve) => (settle = resolve));
  let timer = 0;
  let quick = false;
  const accelerate = () => {
    if (quick) return;
    quick = true;
    travel?.updatePlaybackRate(3);
    if (timer) {
      clearTimeout(timer);
      timer = window.setTimeout(done, 160);
    }
  };
  const done = () => {
    shorten.removeEventListener("abort", accelerate);
    settle("completed");
  };
  const rest = () => {
    map.paint();
    timer = window.setTimeout(done, quick ? 160 : animate ? 450 : 1400);
  };
  if (shorten.aborted) accelerate();
  else shorten.addEventListener("abort", accelerate, { once: true });
  if (animate) {
    let last = 0;
    let elapsed = 0;
    const held = () => {
      for (const pad of navigator.getGamepads()) {
        if (pad) for (const button of pad.buttons) if (button.pressed) return true;
      }
      return false;
    };
    let pressed = held();
    map.begin();
    const step = (now: number) => {
      const pad = held();
      if (pad && !pressed) accelerate();
      pressed = pad;
      if (last) elapsed += (now - last) * (quick ? 3 : 1);
      last = now;
      // Let the ink catch up to the lamp after a stall without jumping to the end.
      map.progress = Math.min(map.progress + 0.09, elapsed / duration);
      if (map.progress >= 1) {
        travel?.finish();
        lamp?.remove(); // Leave the gate bars visible at the end of the route.
        map.finish();
        rest();
        return;
      }
      map.paint();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  } else rest();
  return {
    completion,
    stop() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      shorten.removeEventListener("abort", accelerate);
      travel?.cancel();
      settle("cancelled");
      el.remove();
    },
  };
}
