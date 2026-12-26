import { type PlayerAction, type MenuAction } from "./actions";
export const actionNames = {
  move: "Move",
  look: "Look",
  jump: "Jump / wall jump",
  dash: "Dash",
  run: "Run",
  slide: "Slide",
  interact: "Interact",
  fire: "Fire shotgun",
  snapTurnLeft: "Turn left 90°",
  snapTurnRight: "Turn right 90°",
  map: "Map",
  pause: "Pause",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  accept: "Select",
  back: "Back",
} satisfies Record<PlayerAction | MenuAction, string>;

export const movementAction = "slide";
export function bindingName(action: PlayerAction | MenuAction) {
  const name = actionNames[action];
  if (action === "dash") return name + " (shares slide charge)";
  if (action === "run") return name + " (hold)";
  if (action === "slide") return name + " while running";
  return name;
}
export function movementHint(label: (action: PlayerAction) => string | null) {
  return `${label("run")} run · ${label("slide")} slide while running · ${label("dash")} · Shared charge`;
}
