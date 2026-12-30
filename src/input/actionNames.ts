import { type PlayerAction, type MenuAction } from "./actions";
export const actionNames = {
  move: "Move",
  look: "Look",
  jump: "Jump / wall jump",
  dash: "Dash",
  run: "Run",
  slide: "Crouch",
  interact: "Interact",
  fire: "Fire shotgun",
  reload: "Reload shotgun",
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

export function movementHint(label: (action: PlayerAction) => string | null) {
  return `${label("run")} run · Hold ${label("slide")} to crouch · Tap while moving to dash or running to slide · Shared charge`;
}
