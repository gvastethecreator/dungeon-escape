export const GAMEPAD_TRIGGER_THRESHOLD = 0.35;
export const GAMEPAD_MENU_AXIS_THRESHOLD = 0.65;
export const GAMEPAD_BUTTON_COUNT = 32;

export interface GamepadButtonLike {
  readonly pressed: boolean;
  readonly value: number;
}

export interface GamepadActuatorLike {
  playEffect(
    type: string,
    params: {
      duration: number;
      strongMagnitude: number;
      weakMagnitude: number;
    },
  ): Promise<unknown>;
}

export interface InputGamepad {
  readonly index: number;
  readonly id: string;
  readonly connected: boolean;
  readonly axes: ArrayLike<number>;
  readonly buttons: ArrayLike<GamepadButtonLike | undefined>;
  readonly vibrationActuator?: GamepadActuatorLike;
}

export interface StickVector {
  x: number;
  y: number;
}

export function applyRadialDeadZone(
  x: number,
  y: number,
  deadZone: number,
  out: StickVector,
): number {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    out.x = 0;
    out.y = 0;
    return 0;
  }
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadZone || magnitude <= 0 || deadZone >= 1) {
    out.x = 0;
    out.y = 0;
    return 0;
  }
  const scaledMagnitude = Math.min(1, (magnitude - deadZone) / (1 - deadZone));
  const scale = scaledMagnitude / magnitude;
  out.x = x * scale;
  out.y = y * scale;
  return scaledMagnitude;
}

export function gamepadLookResponseScale(magnitude: number): number {
  const clamped = Math.max(0, Math.min(1, magnitude));
  return 0.35 + 0.65 * clamped;
}

export function standardButtonPressed(
  button: GamepadButtonLike | undefined,
  trigger: boolean,
): boolean {
  if (!button) return false;
  if (trigger) return button.value >= GAMEPAD_TRIGGER_THRESHOLD;
  return button.pressed || button.value >= 0.5;
}

export function gamepadIsPlayStation(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes("playstation") ||
    lower.includes("dualshock") ||
    lower.includes("dualsense") ||
    lower.includes("sony") ||
    lower.includes("054c")
  );
}
