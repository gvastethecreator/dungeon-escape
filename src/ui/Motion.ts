import { motionPreference } from "../game/MotionPreference";

/* Every element answers for itself. What stays never fades. What changes place travels
   from where it is. Only what is new enters and only what is over leaves. */

const GLIDE = "cubic-bezier(0.22, 0.8, 0.24, 1)";
const ID = "piece";
const JOURNEY = { id: ID, duration: 260, easing: GLIDE, fill: "backwards" } as const;
const running = new WeakMap<Element, Animation[]>();

export interface Way {
  x?: number;
  y?: number;
  zoom?: number;
}
/** Sideways between pages of one level, in depth between levels. */
export type Turn = "next" | "previous" | "deeper" | "back";
const COMES: Record<Turn, Way> = {
  next: { x: 14 },
  previous: { x: -14 },
  deeper: { zoom: 0.94 },
  back: { zoom: 1.05 },
};
const GOES: Record<Turn, Way> = {
  next: { x: -10 },
  previous: { x: 10 },
  deeper: { zoom: 1.05 },
  back: { zoom: 0.94 },
};

/** Asking for less motion ends what is moving where it was going. */
motionPreference.addEventListener("change", () => {
  if (!motionPreference.matches) return;
  for (const animation of document.getAnimations()) if (animation.id === ID) animation.finish();
});

const seen = (el: Element) => el.checkVisibility({ checkVisibilityCSS: true });

interface Slip {
  way: Animation;
  x: number;
  y: number;
}
const slips = new WeakMap<Element, Slip>();
const claspSlips = new WeakMap<Element, Slip>();

/** A new move starts where the last one is and takes over from it. While it waits, nothing
    drifts under a text that is still leaving. */
function slip(el: Element, x: number, y: number, timing: KeyframeAnimationOptions = {}): void {
  if (Math.abs(x) + Math.abs(y) < 0.5) return;
  const known = timing.pseudoElement ? claspSlips : slips;
  const last = known.get(el);
  const left = 1 - (last?.way.effect?.getComputedTiming().progress ?? 1);
  if (last) {
    x += last.x * left;
    y += last.y * left;
    last.way.cancel();
  }
  const way = el.animate([{ translate: `${x}px ${y}px` }, { translate: "0px" }], {
    ...JOURNEY,
    composite: "add",
    ...timing,
  });
  known.set(el, { way, x, y });
}

/** Still entering or leaving. */
export const turning = (el: Element): boolean => running.has(el);

function stop(el: Element) {
  const old = running.get(el);
  if (!old) return;
  const { opacity, translate, scale } = getComputedStyle(el);
  for (const animation of old) animation.cancel();
  running.delete(el);
  return { opacity, translate, scale };
}

/** Only what the way changes. A piece may be placed by a translate of its own. */
const poseOf = ({ x = 0, y = 0, zoom = 1 }: Way) => ({
  ...((x || y) && { translate: `${x}px ${y}px` }),
  scale: String(zoom),
});

/** A piece turned around midway comes back at once from the pose it had. */
export function enter(el: Element, way: Way = {}, delay = 0): void {
  const caught = stop(el);
  const { opacity, ...pose } = caught ?? { opacity: "0", ...poseOf(way) };
  if (motionPreference.matches) return;
  if (caught && Number(opacity) > 0.01) delay = 0;
  const timing = { id: ID, duration: 180, delay, easing: GLIDE, fill: "backwards" } as const;
  const parts = [
    el.animate([{ opacity }, {}], timing),
    el.animate([pose, {}], { ...timing, duration: 240 }),
  ];
  running.set(el, parts);
  void Promise.allSettled(parts.map((part) => part.finished)).then(() => {
    if (running.get(el) === parts) running.delete(el);
  });
}

const LEAVE = 80;
function leave(el: Element, way: Way = {}): void {
  const { opacity, ...pose } = stop(el) ?? { opacity: getComputedStyle(el).opacity };
  if (motionPreference.matches) return;
  const parts = [
    el.animate([{ opacity }, { opacity: 0 }], { id: ID, duration: LEAVE, fill: "forwards" }),
    el.animate([pose, poseOf(way)], {
      id: ID,
      duration: LEAVE,
      easing: "ease-in",
    }),
  ];
  running.set(el, parts);
  // Ready for the next visit, but never drawn again while its surface is still going.
  const rest = () => {
    if (running.get(el) !== parts) return;
    if (seen(el)) setTimeout(rest, LEAVE);
    else stop(el);
  };
  void parts[0].finished.then(rest, () => undefined);
}

/** The pieces a surface is made of, in reading order. A button is one piece. The row of
    maps draws a band of its own behind its buttons, so it is one more. */
const PIECES =
  "button, label, h1, h2, h3, p, strong, li, i.relic-crest, .light-reference, .map-crest, .map-rank, .map-trail, .end-treasure, dl > div, .hall-columns, #play-bindings > div, #welcome-profile-name";
function pieces(box: Element): Element[] {
  const found: Element[] = [];
  for (const el of [box, ...box.querySelectorAll(PIECES)]) {
    const last = found.at(-1);
    if (last?.contains(el) && !last.matches(".map-trail")) continue;
    if (!el.matches(PIECES) || !seen(el)) continue;
    found.push(el);
  }
  return found;
}
/** The surfaces that are leaving. Another one may be asked for before they are gone. */
const leaving = new Map<Element, Animation>();
export const leavingFor = (): number =>
  Math.max(0, ...[...leaving.values()].map((clock) => LEAVE - Number(clock.currentTime)));
function stay(box: Element): void {
  leaving.get(box)?.cancel();
  leaving.delete(box);
}
export function enterPieces(boxes: Element[], turn: Turn, wait = 0): void {
  boxes.forEach(stay);
  boxes
    .flatMap(pieces)
    .forEach((el, index) => enter(el, COMES[turn], wait + Math.min(index, 9) * 14));
}
export function leavePieces(boxes: Element[], turn: Turn): void {
  for (const box of boxes) {
    stay(box);
    if (!motionPreference.matches && inked(box)) {
      const clock = box.animate([], { id: ID, duration: LEAVE });
      clock.onfinish = () => leaving.delete(box);
      leaving.set(box, clock);
    }
    for (const el of pieces(box)) leave(el, GOES[turn]);
  }
}

/** One menu screen gives way to another. The new one works at once, but it is not drawn
    until the last one is gone. The first screen of a visit just appears, unless a pause or
    a result is still leaving. */
export function turnScreen(
  from: HTMLElement[],
  to: HTMLElement,
  turn: Turn,
  change: () => void,
): void {
  const old = from.filter((el) => el !== to && !el.hidden && seen(el));
  stay(to);
  leavePieces(old, turn);
  change();
  const wait = leavingFor();
  if (old.length || wait) enterPieces([to], turn, wait);
}

const inkOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize) * el.currentCSSZoom;

/** Runs a change of layout. Each element travels from its old place and, if its letters
    change size, grows from the old one. Answers whether anything had to travel. */
export function settle(
  els: HTMLElement[],
  change: () => void,
  wait: () => number = () => 0,
): boolean {
  const before = motionPreference.matches
    ? []
    : els.filter(seen).map((el) => [el, box(el), inkOf(el)] as const);
  change();
  const delay = wait();
  let travels = false;
  for (const [el, was, ink] of before) {
    if (!seen(el)) continue;
    const now = box(el);
    const zoom = el.currentCSSZoom;
    const size = ink / inkOf(el);
    const grows = Math.abs(size - 1) > 0.02;
    // Centred words keep the middle of their box when only its width changes. Lines are
    // still read from the top, so one that goes from below moves nothing.
    const across = grows || getComputedStyle(el).textAlign === "center" ? 0.5 : 0;
    const down = grows ? 0.5 : 0;
    const x = was.left + was.width * across - now.left - now.width * across;
    const y = was.top + was.height * down - now.top - now.height * down;
    slip(el, x / zoom, y / zoom, { delay });
    if (Math.abs(x) + Math.abs(y) > 4) travels = true;
    if (grows) el.animate([{ scale: size }, {}], { ...JOURNEY, delay });
  }
  return travels;
}
const box = (el: Element) => el.getBoundingClientRect();

interface Pin {
  clock: Animation;
  hold: (rest: number) => void;
  undo: () => void;
}
const pinned = new WeakMap<HTMLElement, Pin>();
const SIZES = ["step", "micro", "small", "body", "action", "label", "heading", "title"];

/** Keeps a part that is over where it was, out of the layout, until its pieces have left. */
function pin(el: HTMLElement, host: HTMLElement): Pin["hold"] {
  const was = box(el);
  const zoom = el.currentCSSZoom;
  const style = getComputedStyle(el);
  // Its own size, not the one it has halfway through a zoom. Its lines break the same.
  const { display, width, height } = style;
  const sizes = [...SIZES.map((name) => "--type-" + name), "--display-step"].map(
    (name) => [name, style.getPropertyValue(name)] as const,
  );
  return function hold(rest) {
    const inline = el.getAttribute("style");
    for (const [name, value] of sizes) el.style.setProperty(name, value);
    el.style.zoom = String(zoom / host.currentCSSZoom);
    // [hidden] is important in this game, so the part that leaves has to be too.
    el.style.setProperty("display", display, "important");
    Object.assign(el.style, {
      position: "absolute",
      margin: "0",
      left: "0",
      top: "0",
      width,
      height,
      maxWidth: "none",
      pointerEvents: "none",
    });
    // Shown again, it would play its own entrances over.
    for (const own of el.getAnimations({ subtree: true }))
      if (own instanceof CSSAnimation && own.effect?.getComputedTiming().endTime !== Infinity)
        own.finish();
    // Measured, because any ancestor may be the one it hangs from.
    const now = box(el);
    el.style.left = (was.left - now.left) / el.currentCSSZoom + "px";
    el.style.top = (was.top - now.top) / el.currentCSSZoom + "px";
    el.inert = true;
    // It shares the clock of the pieces, so a late first frame delays both.
    const clock = el.animate([], { id: ID, duration: rest });
    clock.onfinish = () => release(el);
    pinned.set(el, {
      clock,
      hold,
      undo() {
        clock.onfinish = null;
        clock.cancel();
        if (inline === null) el.removeAttribute("style");
        else el.setAttribute("style", inline);
        el.inert = false;
      },
    });
  };
}
function release(el: HTMLElement): void {
  pinned.get(el)?.undo();
  pinned.delete(el);
}
const inked = (el: Element) =>
  pieces(el).some((piece) => Number(getComputedStyle(piece).opacity) > 0.01);

/** One pane gives way to another in the same host. The controls of the new one work at once,
    but it is not drawn until the last one is gone, so two texts never share a frame. */
export function turnPane(
  host: HTMLElement,
  turn: Turn,
  panes: HTMLElement[],
  change: () => void,
  stay: HTMLElement[] = [],
): void {
  const leaving = panes.flatMap((el) => {
    const { clock, hold } = pinned.get(el) ?? {};
    return clock && hold
      ? [{ el, hold, rest: Number(clock.effect!.getTiming().duration) - Number(clock.currentTime) }]
      : [];
  });
  panes.forEach(release);
  if (motionPreference.matches) {
    change();
    // A piece that was on its way out rests in its place.
    return enterPieces(panes.filter(seen), turn);
  }
  const old = panes.filter(seen);
  const drawn = old.filter(inked).map((el) => ({ el, hold: pin(el, host), rest: LEAVE }));
  const blank = old.filter((el) => !inked(el)).flatMap(pieces);
  const foot = box(host).bottom;
  // First what is over leaves, then the ones that stay travel, then what is new enters.
  let over: typeof leaving = [];
  let wait = 0;
  const travels = settle(
    stay,
    () => {
      change();
      over = [...leaving, ...drawn].filter(({ el }) => !seen(el));
      wait = Math.max(0, ...over.map(({ rest }) => rest));
    },
    () => wait,
  );
  // Over before it was drawn. Its entrance must not go on out of sight.
  for (const piece of blank) if (!seen(piece)) stop(piece);
  // The clasp that closes a panel hangs from its lower edge.
  slip(host, 0, (foot - box(host).bottom) / host.currentCSSZoom, {
    delay: wait,
    pseudoElement: "::after",
  });
  const fresh = panes.filter((el) => seen(el) && !old.includes(el));
  for (const { el, hold, rest } of over) {
    hold(rest);
    if (old.includes(el)) leavePieces([el], turn);
  }
  enterPieces(fresh, turn, Math.max(wait, travels ? 60 : 0));
}

interface Word {
  text: string;
  rect: DOMRect;
}
function wordsOf(el: Element): Word[] {
  const found: Word[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walk.nextNode()) {
    for (const match of walk.currentNode.textContent!.matchAll(/\S+/g)) {
      range.setStart(walk.currentNode, match.index);
      range.setEnd(walk.currentNode, match.index + match[0].length);
      found.push({ text: match[0], rect: range.getBoundingClientRect() });
    }
  }
  return found;
}
const spoken = new WeakMap<HTMLElement, { text: string; line: Element; done: () => void }>();

/** Writes a line. Words that stay keep their place or slide to the new one. */
export function say(el: HTMLElement, text: string): void {
  let last = spoken.get(el);
  // Someone else wrote here since. That text is the one to start from.
  if (last && last.line.parentNode !== el) {
    last.done();
    last = undefined;
  }
  if ((last?.text ?? el.textContent) === text) return;
  const moving = !!el.textContent && !motionPreference.matches && !!el.checkVisibility?.();
  if (last) for (const ghost of el.querySelectorAll("[data-over]")) ghost.remove();
  const old = moving ? wordsOf(el) : [];
  last?.done();
  if (!moving) {
    el.textContent = text;
    return;
  }
  const line = document.createElement("span");
  line.style.position = "relative";
  const fresh = text.split(/(\s+)/).map((part) => {
    if (!part.trim()) return document.createTextNode(part);
    const word = document.createElement("span");
    word.style.display = "inline-block";
    word.textContent = part;
    return word;
  });
  line.append(...fresh);
  el.replaceChildren(line);
  const zoom = el.currentCSSZoom;
  const left = [...old];
  for (const word of fresh) {
    if (!(word instanceof HTMLElement)) continue;
    const index = left.findIndex((other) => other.text === word.textContent);
    if (index < 0) {
      word.animate([{ opacity: 0 }, {}], { id: ID, duration: 160, delay: 40, fill: "backwards" });
      continue;
    }
    const [{ rect }] = left.splice(index, 1);
    const now = box(word);
    slip(word, (rect.left - now.left) / zoom, (rect.top - now.top) / zoom, { duration: 200 });
  }
  const origin = box(line);
  for (const { text: gone, rect } of left) {
    const ghost = document.createElement("span");
    ghost.dataset.over = "";
    ghost.ariaHidden = "true";
    ghost.textContent = gone;
    ghost.style.cssText = `position:absolute;white-space:nowrap;left:${(rect.left - origin.left) / zoom}px;top:${(rect.top - origin.top) / zoom}px`;
    line.append(ghost);
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { id: ID, duration: 90, fill: "forwards" });
  }
  // Plain text again once it rests.
  const timer = setTimeout(() => {
    spoken.delete(el);
    if (line.parentNode === el) el.textContent = text;
  }, 260);
  spoken.set(el, {
    text,
    line,
    done: () => {
      clearTimeout(timer);
      spoken.delete(el);
    },
  });
}
