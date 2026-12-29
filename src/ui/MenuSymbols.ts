import type { BiomeId } from "../systems/BiomeIdentity";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Single-ink 64x64 silhouettes for every campaign environment.
 * Each path uses fill-rule="evenodd" with pure currentColor ink and no gradients or frames.
 */
export const BIOME_SYMBOL_PATHS: Readonly<Record<BiomeId, string>> = Object.freeze({
  // King's Basement: 3-spire iron crown with carved central keyhole and base bar.
  ancient:
    "M13 42L8 19L21 28L32 11L43 28L56 19L51 42ZM32 25.5a4.2 4.2 0 0 1 2.2 7.8L35.8 39.5h-7.6l1.6-6.2A4.2 4.2 0 0 1 32 25.5ZM13 46H51V51H13Z",

  // Abandoned Ruins: fractured fluted column split diagonally with drifting ash motes.
  ash: "M19 10H45V15H41V22L34 19L28 24L22 21V15H19ZM22 29L28 33L34 27L42 31V46H22ZM26 35H29V43H26ZM35 34H38V43H35ZM17 47H47V50H17ZM13 52H51V56H13ZM11 23L14 26L11 29L8 26ZM53 33L56 36L53 39L50 36Z",

  // Below Zero: bold 6-point ice crystal star with hollow hexagonal core.
  frost:
    "M27.1 23.5L29.2 21.5L29.2 18.2L24.2 15.3L25.7 12.7L29.2 14.7L29.2 11.2L32 5.6L34.8 11.2L34.8 14.7L38.3 12.7L39.8 15.3L34.8 18.2L34.8 21.5L36.9 23.5L39.7 24.3L42.6 22.7L42.6 16.9L45.6 16.9L45.6 20.9L48.6 19.2L54.9 18.8L51.4 24L48.4 25.8L51.9 27.8L50.4 30.4L45.4 27.5L42.5 29.2L41.8 32L42.5 34.8L45.4 36.5L50.4 33.6L51.9 36.2L48.4 38.2L51.4 40L54.9 45.2L48.6 44.8L45.6 43.1L45.6 47.1L42.6 47.1L42.6 41.3L39.7 39.7L36.9 40.5L34.8 42.5L34.8 45.8L39.8 48.7L38.3 51.3L34.8 49.3L34.8 52.8L32 58.4L29.2 52.8L29.2 49.3L25.7 51.3L24.2 48.7L29.2 45.8L29.2 42.5L27.1 40.5L24.3 39.7L21.4 41.3L21.4 47.1L18.4 47.1L18.4 43.1L15.4 44.8L9.1 45.2L12.6 40L15.6 38.2L12.1 36.2L13.6 33.6L18.6 36.5L21.5 34.8L22.2 32L21.5 29.2L18.6 27.5L13.6 30.4L12.1 27.8L15.6 25.8L12.6 24L9.1 18.8L15.4 19.2L18.4 20.9L18.4 16.9L21.4 16.9L21.4 22.7L24.3 24.3ZM32 26.8L36.5 29.4L36.5 34.6L32 37.2L27.5 34.6L27.5 29.4Z",

  // The Cauldron: heavy iron cauldron basin with a rising twin-lick flame above its rim.
  molten:
    "M32 7C36.8 13.6 39.2 17.4 39.2 21.8C41.2 19.8 42.8 17.6 43.6 14.8C46.5 18.6 47.2 22.5 46.2 26.4C45.3 29.5 42.4 31 32 31C21.6 31 18.7 29.5 17.8 26.4C16.8 22.5 17.5 18.6 20.4 14.8C21.2 17.6 22.8 19.8 24.8 21.8C24.8 17.4 27.2 13.6 32 7ZM32 18.6C29.4 21.8 28.8 24.6 29.8 26.4C30.4 27.3 31.2 27.7 32 27.7C32.8 27.7 33.6 27.3 34.2 26.4C35.2 24.6 34.6 21.8 32 18.6ZM10 34H54V39H50.2C49.1 48.2 42.2 53.2 32 53.2C21.8 53.2 14.9 48.2 13.8 39H10ZM19.5 52L16.5 57.5H22.2L24.2 53.6ZM44.5 52L47.5 57.5H41.8L39.8 53.6Z",

  // Midnight Mass: liturgical vigil candle flame beside a sharp midnight crescent.
  grim: "M24.5 7.5C29.5 13.5 30.8 17.6 29.2 21C28.2 22.8 26.5 23.6 24.5 23.6C22.5 23.6 20.8 22.8 19.8 21C18.2 17.6 19.5 13.5 24.5 7.5ZM24.5 15.2C23.1 17.3 22.9 19 23.5 20C23.8 20.5 24.1 20.7 24.5 20.7C24.9 20.7 25.2 20.5 25.5 20C26.1 19 25.9 17.3 24.5 15.2ZM18.5 26.5L22 28.5L26 25.5L30.5 27.5V48.5H18.5ZM11.5 51.5H37.5V56H11.5ZM46.5 11.5C39.8 12.2 35.5 18.4 36.8 25.3C38 31.5 43.9 35.6 50.2 34.7C52.6 34.3 54.7 33.2 56.2 31.6C51.4 32.1 46.8 28.9 45.8 24C44.8 19.2 47.4 14.4 51.8 12.6C50.1 11.7 48.3 11.3 46.5 11.5Z",

  // No Man's Garden: jagged gothic spear-leaf with carved midrib veins and twin barbed stem thorns.
  verdant:
    "M32 6C42.2 14.4 47.4 22.8 46.6 31.2C46 37.2 41.2 41.8 34.2 43.2V57.5H29.8V43.2C22.8 41.8 18 37.2 17.4 31.2C16.6 22.8 21.8 14.4 32 6ZM30.2 16.2V23.8L23.4 20.6L22.2 23.2L30.2 27.1V31.8L23 28.7L21.9 31.3L30.2 35V39.8H33.8V35L42.1 31.3L41 28.7L33.8 31.8V27.1L41.8 23.2L40.6 20.6L33.8 23.8V16.2ZM29.8 47.6L16.5 43.2L22.2 51.8L29.8 52.4ZM34.2 47.6L47.5 43.2L41.8 51.8L34.2 52.4Z",

  // The Slaughterhouse: single forged iron meat hook with top suspension ring and barbed J-curve.
  iron: "M24.5 6.5A6.8 6.8 0 1 1 24.5 20.1A6.8 6.8 0 1 1 24.5 6.5ZM24.5 10.1A3.2 3.2 0 1 0 24.5 16.5A3.2 3.2 0 1 0 24.5 10.1ZM21.5 19.2H27.5V39.2C27.5 45.2 31.4 48.6 36.2 48.6C41.2 48.6 44.5 45 44.5 39.2V34.6L40.4 36.2L46.4 25.2L52.6 36.8L49.2 35.4V39.8C49.2 49.4 43.2 55.8 34.8 55.8C25.8 55.8 21.5 49.4 21.5 40.4Z",

  // Ghostlight Prison: pointed barred obsidian lantern enclosing a floating 4-point wisp.
  obsidian:
    "M32 6.5A4.4 4.4 0 1 1 32 15.3A4.4 4.4 0 1 1 32 6.5ZM32 8.9A2 2 0 1 0 32 12.9A2 2 0 1 0 32 8.9ZM32 15.5L50.5 24.5V50.5H13.5V24.5ZM18.2 27.4V45.8H21.2V25.8ZM23.8 24.4V45.8H40.2V24.4L32 20.4ZM42.8 25.8V45.8H45.8V27.4ZM32 26.8L34.9 33L39.2 35.8L34.9 38.6L32 44.6L29.1 38.6L24.8 35.8L29.1 33ZM15.5 53H48.5V57H15.5Z",

  // The Drowned Passage: heavy forged anchor half-submerged behind a cresting dark wave.
  sunken:
    "M32 6.5A5.5 5.5 0 1 1 32 17.5A5.5 5.5 0 1 1 32 6.5ZM32 9.4A2.6 2.6 0 1 0 32 14.6A2.6 2.6 0 1 0 32 9.4ZM29 17H35V42.5C39.8 41.7 44 38.6 46.2 34.2L43.2 33.1L51.4 28.4L52.8 37.8L49.8 36.4C47 42.6 40.4 46.8 32 46.8C23.6 46.8 17 42.6 14.2 36.4L11.2 37.8L12.6 28.4L20.8 33.1L17.8 34.2C20 38.6 24.2 41.7 29 42.5ZM20.5 20.5H43.5V25H20.5ZM7.5 50.8C12.2 47.4 17 47.4 21.8 50.6C26.5 53.8 31.3 53.8 36 50.6C40.7 47.4 45.5 47.4 50.2 50.6C52.4 52.1 54.4 52.8 56.5 52.6V57.2C53.6 57.6 50.8 56.8 48 54.9C44.1 52.3 40.5 52.3 36.6 54.9C31.7 58.2 26.1 58.2 21.2 54.9C17.3 52.3 13.7 52.3 9.8 54.9L7.5 56.4Z",

  // Caves of the Rotten: wide spotted toadstool cap over a curved tapering stalk.
  fungal:
    "M8.5 35.5C8.5 18.8 19.2 9.5 32 9.5C44.8 9.5 55.5 18.8 55.5 35.5C47.5 32.2 40 31 32 31C24 31 16.5 32.2 8.5 35.5ZM22.8 17.5A4.1 3.5 0 1 0 22.8 24.5A4.1 3.5 0 1 0 22.8 17.5ZM41.5 16.2A3.3 2.9 0 1 0 41.5 22A3.3 2.9 0 1 0 41.5 16.2ZM33.2 23.2A2.6 2.3 0 1 0 33.2 27.8A2.6 2.3 0 1 0 33.2 23.2ZM26.5 34.4C29.8 33.8 34.2 33.8 37.5 34.4C36.6 41.6 38.2 48.2 41.2 55.5H23.6C26 48.8 27.2 41.8 26.5 34.4Z",

  // ? ? ? ? ?: stark receding empty corridor portal with overhead light bar and open doorway void.
  backrooms:
    "M10 9H54V55H10ZM14.8 13.8V50.2H49.2V13.8ZM23.5 16.4H40.5V19.6H23.5ZM14.8 15.2L23 23.4V44.4H26.8V27.2H37.2V44.4H41V23.4L49.2 15.2V18.4L43.2 24.4V43.4L49.2 47.4V50.2L41 44.8V48H37.2V44.4H26.8V48H23V44.8L14.8 50.2V47.4L20.8 43.4V24.4L14.8 18.4Z",

  // The Flesh: watching almond eye with vertical slit pupil and flanking orbital fold arcs.
  inferno:
    "M15.5 14.5C22.5 8 41.5 8 48.5 14.5C41.5 11.4 22.5 11.4 15.5 14.5ZM15.5 49.5C22.5 52.6 41.5 52.6 48.5 49.5C41.5 56 22.5 56 15.5 49.5ZM6.5 32C14.8 18.8 23.8 15.8 32 15.8C40.2 15.8 49.2 18.8 57.5 32C49.2 45.2 40.2 48.2 32 48.2C23.8 48.2 14.8 45.2 6.5 32ZM13.6 32C19.6 23.2 26 21 32 21C38 21 44.4 23.2 50.4 32C44.4 40.8 38 43 32 43C26 43 19.6 40.8 13.6 32ZM32 23.5A8.5 8.5 0 1 1 32 40.5A8.5 8.5 0 1 1 32 23.5ZM32 25.4C34.3 29.2 34.3 34.8 32 38.6C29.7 34.8 29.7 29.2 32 25.4Z",
});

export type MenuActionSymbol =
  | "continue"
  | "start"
  | "settings"
  | "leaderboard"
  | "musicOn"
  | "musicOff"
  | "language"
  | "back"
  | "retry";

/** Single-ink 24x24 glyphs mirrored by the CSS masks in src/styles/menu.css. */
export const MENU_ACTION_PATHS: Readonly<Record<MenuActionSymbol, string>> = Object.freeze({
  continue: "M4 5H7.6V19H4ZM10.4 4.8L20.5 12L10.4 19.2Z",
  start:
    "M4.5 21V11.4C4.5 7.2 8 4 12 2C16 4 19.5 7.2 19.5 11.4V21H15.2V12.6C15.2 10.2 13.8 8.6 12 7.4C10.2 8.6 8.8 10.2 8.8 12.6V21ZM3 19H8.8V21H3ZM15.2 19H21V21H15.2Z",
  settings:
    "M9.2 5.6L10 2.1L14 2.1L14.8 5.6L16.1 6.4L19.6 5.3L21.6 8.8L18.9 11.2L18.9 12.8L21.6 15.2L19.6 18.7L16.1 17.6L14.8 18.4L14 21.9L10 21.9L9.2 18.4L7.9 17.6L4.4 18.7L2.4 15.2L5.1 12.8L5.1 11.2L2.4 8.8L4.4 5.3L7.9 6.4ZM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z",
  leaderboard:
    "M6 3.5H18V10C18 13.4 15.8 15.7 13.6 16.3V18.4H16.8V21H7.2V18.4H10.4V16.3C8.2 15.7 6 13.4 6 10ZM6 5.8H2.8V9.4C2.8 12 4.3 13.4 6.4 13.6V11.2C5.4 11 4.9 10.4 4.9 9.3V7.9H6ZM18 5.8H21.2V9.4C21.2 12 19.7 13.4 17.6 13.6V11.2C18.6 11 19.1 10.4 19.1 9.3V7.9H18Z",
  musicOn:
    "M9.2 17.2a3.2 2.6 0 1 1-1.6-2.25V5.6L20 3.4V14.6a3.2 2.6 0 1 1-1.6-2.25V7.3L9.8 8.9v8.3Z",
  musicOff:
    "M4.2 5.4L5.9 3.7L20.3 18.1L18.6 19.8ZM10.4 6.2L19.8 4.4V13.8L17.4 11.4V8.1L12.8 9ZM9.4 17.4a3.1 2.5 0 1 1-1.6-2.16V10.6L10.2 13v4.4Z",
  language:
    "M12 2.5A9.5 9.5 0 1 0 12 21.5A9.5 9.5 0 1 0 12 2.5ZM12 4.9A7.1 7.1 0 0 1 18.9 10.8H15.8C15.4 8.2 14.3 6.1 12.9 5ZM11.1 5C9.7 6.1 8.6 8.2 8.2 10.8H5.1A7.1 7.1 0 0 1 11.1 5ZM12 5.4C13 6.5 13.7 8.4 14 10.8H10C10.3 8.4 11 6.5 12 5.4ZM5.1 13.2H8.2C8.6 15.8 9.7 17.9 11.1 19A7.1 7.1 0 0 1 5.1 13.2ZM10 13.2H14C13.7 15.6 13 17.5 12 18.6C11 17.5 10.3 15.6 10 13.2ZM15.8 13.2H18.9A7.1 7.1 0 0 1 12.9 19C14.3 17.9 15.4 15.8 15.8 13.2Z",
  back: "M11.6 4.8L3.8 12L11.6 19.2V14.3H20.2V9.7H11.6Z",
  retry:
    "M12 4A8 8 0 1 0 19.6 14.4H16.8A5.4 5.4 0 1 1 12 6.6C13.7 6.6 15.2 7.4 16.2 8.6L13.6 11H20.5V4.2L18 6.6C16.5 5 14.4 4 12 4Z",
});

export function createBiomeSymbol(doc: Document, id: BiomeId): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", "map-crest__glyph");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("d", BIOME_SYMBOL_PATHS[id]);
  svg.append(path);
  return svg;
}

export function biomeSymbolMarkup(id: BiomeId): string {
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d="${BIOME_SYMBOL_PATHS[id]}"/></svg>`;
}

export function menuActionSvg(id: MenuActionSymbol): string {
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d="${MENU_ACTION_PATHS[id]}"/></svg>`;
}
