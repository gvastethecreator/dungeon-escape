export const INPUT_PROFILES = ["keyboard-mouse", "trackpad", "keyboard-only", "gamepad"] as const;

export type InputProfile = (typeof INPUT_PROFILES)[number];

export type InputDevice = "keyboard" | "pointer" | "gamepad";

export const PLAYER_ACTIONS = [
  "move",
  "look",
  "jump",
  "run",
  "slide",
  "dash",
  "interact",
  "fire",
  "snapTurnLeft",
  "snapTurnRight",
  "map",
  "pause",
] as const;

export type PlayerAction = (typeof PLAYER_ACTIONS)[number];

export type DiscreteAction = Exclude<PlayerAction, "move" | "look">;

export const DISCRETE_ACTIONS = [
  "jump",
  "run",
  "slide",
  "dash",
  "interact",
  "fire",
  "snapTurnLeft",
  "snapTurnRight",
  "map",
  "pause",
] as const satisfies readonly DiscreteAction[];

export const MENU_ACTIONS = ["up", "down", "left", "right", "accept", "back"] as const;

export type MenuAction = (typeof MENU_ACTIONS)[number];

export interface ActionState {
  pressed: boolean;
  held: boolean;
}

export interface InputFrame {
  moveX: number;
  moveY: number;
  /** Direction latched on the second press, independent of movement at frame time. */
  dashX: number;
  dashY: number;
  lookYaw: number;
  lookPitch: number;
  activeDevice: InputDevice;
  gamepadConnected: boolean;
  gamepadId: string;
  actions: Record<DiscreteAction, ActionState>;
  menu: Record<MenuAction, ActionState>;
}
