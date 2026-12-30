import type { HurtFilm, Seat } from "../systems/HurtFilm";

// Life, shells and every notice. The heart row stands in the scene and brings its own place.
// On the open plan everything has its own dark sheet.
const READOUTS = [
  ".play-life",
  "#shotgun-status",
  ".reload-hint",
  ".play-progress .status-chip",
  "#play-objective",
  "#hazard-status",
  "#pickup-feedback",
  "#interaction-prompt",
  ".break-line",
].join();
const EVERY = 120;
let measured = -EVERY;

/** Tell the damage film what the player has to read. The layout is only read while it is wet. */
export function seatReadouts(film: HurtFilm, hearts: Seat | null, now: number, reflected: boolean) {
  film.seatLife(hearts);
  if (!film.params.x) measured = -EVERY;
  else if (now - measured >= EVERY) {
    measured = now;
    const seats: Seat[] = [];
    for (const item of document.querySelectorAll<HTMLElement>(READOUTS)) {
      if (!item.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = item.getBoundingClientRect();
      const left = box.left / innerWidth,
        right = box.right / innerWidth;
      // The mirror curse turns the canvas over, not the labels.
      seats.push([
        reflected ? 1 - right : left,
        box.top / innerHeight,
        reflected ? 1 - left : right,
        box.bottom / innerHeight,
      ]);
    }
    film.seats = seats;
  }
}
