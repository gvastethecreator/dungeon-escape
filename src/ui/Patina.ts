import { parseBiomeId, type BiomeId } from "../systems/BiomeIdentity";

// Ramp from soot to exposed edges, then body, quiet type, accent and choice.
// Sampled from DungeonMood's ground, fog, surface, suspended dust and flame.
const palettes: Record<BiomeId, string> = {
  ancient: "0e0e10 201b19 39312c 594c3d 75624b 92795a e4d8c6 c0b19a d5ac7e 493728",
  molten: "130e0d 271c18 392825 594038 775041 a26c50 ebd3bf cba994 e6b891 563423",
  frost: "0b1119 192330 2f3c4b 43566a 617b92 72859a dbe6ee b0c4d7 becfdf 2e4151",
  grim: "0c1009 1e2418 343a29 4a533a 67734a 7a8358 dce1c6 b8be9c c7cc8e 363e24",
  verdant: "0b130e 16281c 263d2a 415b38 5b7c4d 748854 dce6cf afcca4 d0c590 2c472b",
  ash: "100e0c 25201c 37322c 595045 776b5b 907a66 e5dfcf c4b7a5 dec49c 41372f",
  iron: "101113 202226 34373a 4f5358 707479 858789 dedfdc bdc0c3 d5c6aa 393b40",
  obsidian: "110c13 291926 40263d 593651 784d6a 996483 e7d3df c5a9bf d995a9 472941",
  sunken: "091314 142426 22393b 315251 4c706a 64877f d1e4dc 9ec1b9 a9d4c4 244741",
  fungal: "130e18 261e30 3d2f48 594767 756081 88758f e3d9e7 c7b2cf 93d4bd 2a4542",
  backrooms: "17150d 2c2819 433d25 605737 80734b 8d8254 ede7cb cbc39e e4d79f 46412b",
};
const names = [
  "ground",
  "recess",
  "metal-dark",
  "metal-mid",
  "metal-light",
  "line",
  "ink",
  "quiet",
  "accent",
  "choice",
];
const key = "dungeon-escape:last-biome";
let last: BiomeId = "ancient";
// Canvas and CSS draw from the same ramp. Resolve it on a biome change, never in a frame.
const black = "#000000";
const ember = "#c45a32";
export function planColors(id: BiomeId) {
  const [ground, , dark, mid, light, line, ink, quiet, accent] = palettes[id]
    .split(" ")
    .map((hex) => "#" + hex);
  return {
    field: black,
    ink,
    faint: mid,
    liquid: ground,
    route: accent,
    door: line,
    spawn: quiet,
    exit: ink,
    key: accent,
    keyCollected: light,
    treasure: line,
    player: ember,
    playerCore: black,
    enemy: quiet,
    fire: mid,
    hazard: light,
    survey: dark,
    pickup: ink,
    luminousWard: quiet,
  };
}
// Chalk and navigation marks stay readable on black under every metal patina.
export const activePlan = {
  ...planColors("ancient"),
  ink: "#f7f6f1",
  survey: "#454442",
  player: "#eb5425",
  playerLight: "#ff9a55",
  door: "#b6aa95",
  treasure: "#c2a781",
  key: "#ffcf76",
  exit: "#ffffff",
};
export function restoreMetal() {
  try {
    last = parseBiomeId(localStorage.getItem(key)) ?? last;
  } catch {
    /* Storage may be blocked. */
  }
  showMetal(last);
}
export function runMetal(id: BiomeId) {
  showMetal(id);
  if (id === last) return;
  last = id;
  try {
    localStorage.setItem(key, id);
  } catch {
    /* Keep the session colour. */
  }
}
let blending = 0;
let current: number[][] = [];
export function showMetal(id: BiomeId = last) {
  const root = document.body;
  if (root.dataset.metal === id) return;
  root.dataset.metal = id;
  root.style.setProperty("--plan-black", black);
  root.style.setProperty("--ember", ember);
  const next = palettes[id]
    .split(" ")
    .map((color) => [0, 2, 4].map((start) => parseInt(color.slice(start, start + 2), 16)));
  const channels = document.querySelectorAll("#alloy feComponentTransfer > *");
  const previous = current;
  const start = performance.now();
  const blend = previous.length > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  cancelAnimationFrame(blending);
  function paint(now: number) {
    const amount = blend ? Math.min(1, Math.max(0, (now - start) / 190)) : 1;
    current =
      amount === 1
        ? next
        : next.map((color, i) =>
            color.map((v, j) => Math.round(previous[i]![j]! * (1 - amount) + v * amount)),
          );
    names.forEach((name, i) =>
      root.style.setProperty("--" + name, "rgb(" + current[i]!.join(" ") + ")"),
    );
    // The same indexed transfer recolours only the pixel art, never text or covers.
    channels.forEach((el, i) =>
      el.setAttribute(
        "tableValues",
        current
          .slice(0, 6)
          .map((c) => c[i]! / 255)
          .join(" "),
      ),
    );
    if (amount < 1) blending = requestAnimationFrame(paint);
  }
  paint(start);
  root.style.setProperty("--wear", String(Object.keys(palettes).indexOf(id) * 10) + "%");
  root.style.setProperty(
    "--drift",
    id === "molten" || id === "ash"
      ? "-24px"
      : id === "sunken"
        ? "9px"
        : id === "frost" || id === "iron"
          ? "33px"
          : "20px",
  );
}
export function mounting() {
  const colors = palettes[last].split(" ");
  return ["#" + colors[1], "#" + colors[4]];
}
