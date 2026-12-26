import {
  firstConnectedGamepad,
  InputMapper,
  readInputSettings,
  writeInputSettings,
  type InputSettings,
  type MenuAction,
  type PlayerAction,
} from "../input";

// Shared across the lightweight shell and the lazy-loaded game.
export const input = new InputMapper({
  settings: readInputSettings(),
  gamepad: firstConnectedGamepad,
});

export const controls = {
  read: () => input.getSettings(),
  write(patch: Partial<InputSettings>): boolean {
    input.setSettings({ ...input.getSettings(), ...patch });
    return writeInputSettings(input.getSettings());
  },
  actionLabel: (action: PlayerAction) => input.getActionLabel(action),
  menuLabel: (action: MenuAction) => input.getMenuActionLabel(action),
};
