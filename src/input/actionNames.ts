import { PLAYER_ACTIONS, type PlayerAction, type MenuAction } from "./actions";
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
} satisfies Record<PlayerAction | MenuAction | "slide" | "run", string>;

// Use the actions exposed by this input profile's runtime, including the slide on builds with running.
function available(action: string) {
  return PLAYER_ACTIONS.find((id) => id === action);
}
export const movementAction = available("slide") ?? "dash";
export const runAction = available("run");
export function bindingName(action: PlayerAction | MenuAction) {
  const name = actionNames[action];
  if (runAction && action === "dash") return name + " (shares slide charge)";
  return (
    name +
    (action === runAction
      ? " (hold)"
      : action === movementAction && runAction
        ? " while running"
        : "")
  );
}
export function movementHint(label: (action: PlayerAction) => string | null) {
  const run = runAction ? label(runAction) + " " + actionNames.run.toLowerCase() + " · " : "";
  return (
    run +
    label(movementAction) +
    " " +
    actionNames[movementAction].toLowerCase() +
    (run ? " while running · " + label("dash") + " · Shared charge" : "")
  );
}
