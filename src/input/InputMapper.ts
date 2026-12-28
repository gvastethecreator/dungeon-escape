import {
  DISCRETE_ACTIONS,
  MENU_ACTIONS,
  type ActionState,
  type DiscreteAction,
  type InputDevice,
  type InputFrame,
  type MenuAction,
  type PlayerAction,
} from "./actions";
import {
  GAMEPAD_BUTTON_COUNT,
  GAMEPAD_MENU_AXIS_THRESHOLD,
  applyRadialDeadZone,
  gamepadLookResponseScale,
  standardButtonPressed,
  type InputGamepad,
  type StickVector,
} from "./gamepad";
import { defaultCode, keyboardSlots, mappedLabel, padSlots } from "./Remap";
import { menuActionLabel, playerActionLabel } from "./labels";
import { DEFAULT_INPUT_SETTINGS, sanitizeInputSettings, type InputSettings } from "./settings";

const MOUSE_LOOK_PER_PIXEL = 0.0018;
const TRACKPAD_LOOK_PER_PIXEL = 0.0027;
const TRACKPAD_SMOOTHING_RESPONSE = 42;
const KEYBOARD_LOOK_RATE = 1.9;
const GAMEPAD_LOOK_RATE = 2.35;
const POINTER_EVENT_LIMIT = 72;
const POINTER_FRAME_LIMIT = 118;

export type TouchAction =
  | "forward"
  | "backward"
  | "left"
  | "right"
  | "turnLeft"
  | "turnRight"
  | "jump"
  | "run"
  | "slide"
  | "dash"
  | "interact"
  | "fire";

const MOVE_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD"];
const DASH_TAP_SECONDS = 0.18;

const SHORTCUTS = {
  KeyL: "lab",
  KeyR: "restart",
  Digit1: "editor",
  Digit2: "debug",
  Digit3: "play",
} as const;
export type Shortcut = "escape" | (typeof SHORTCUTS)[keyof typeof SHORTCUTS];

const MENU_KEY_ACTIONS: Readonly<Record<string, MenuAction>> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Enter: "accept",
  NumpadEnter: "accept",
  Space: "accept",
  Escape: "back",
};

const MENU_KEY_HOLDERS: Record<MenuAction, readonly string[]> = {
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  accept: ["Enter", "NumpadEnter", "Space"],
  back: ["Escape"],
};

const PAD_GAME_ACTIONS: Readonly<Record<number, readonly DiscreteAction[]>> = {
  0: ["jump"],
  1: ["slide"],
  2: ["interact"],
  3: ["reload"],
  4: ["run"],
  10: ["run"],
  7: ["fire"],
  8: ["map"],
  9: ["pause"],
};

const PAD_MENU_ACTIONS: Readonly<Record<number, MenuAction>> = {
  0: "accept",
  1: "back",
  9: "back",
  12: "up",
  13: "down",
  14: "left",
  15: "right",
};

export interface InputContext {
  menuOpen: boolean;
  interactionInReach: boolean;
  mapExpanded: boolean;
}

export interface InputMapperOptions {
  settings?: InputSettings;
  gamepad?: () => InputGamepad | null;
}

function createActionRecord<T extends string>(actions: readonly T[]): Record<T, ActionState> {
  const record = {} as Record<T, ActionState>;
  for (const action of actions) record[action] = { pressed: false, held: false };
  return record;
}

function clampPointerDelta(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-POINTER_EVENT_LIMIT, Math.min(POINTER_EVENT_LIMIT, value));
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export class InputMapper {
  private settings: InputSettings;
  private readonly gamepadProvider: (() => InputGamepad | null) | null;
  private context: InputContext = {
    menuOpen: false,
    interactionInReach: false,
    mapExpanded: false,
  };
  private suspended = false;
  private readonly touches = new Set<TouchAction>();
  private readonly taps = new Set<TouchAction>();
  private readonly physicalKeys = new Map<string, string>();
  private readonly padSlots = new Map<number, number>();
  private running = false;
  private crouching = false;

  private rebind() {
    const { bindings, profile } = this.settings;
    this.physicalKeys.clear();
    this.padSlots.clear();
    const keys = Object.values(keyboardSlots(profile));
    for (const slot of keys) if (bindings[slot]) this.physicalKeys.set(defaultCode(slot), "");
    for (const slot of keys)
      if (bindings[slot]) this.physicalKeys.set(bindings[slot], defaultCode(slot));
    for (const slot of Object.values(padSlots))
      if (bindings["Pad" + slot]) this.padSlots.set(slot, -1);
    for (const slot of Object.values(padSlots)) {
      const code = bindings["Pad" + slot];
      if (code) this.padSlots.set(Number(code.slice(3)), slot);
    }
  }
  private crouchTime = Infinity;

  private readonly heldKeys = new Set<string>();
  private readonly pressedActions = new Set<DiscreteAction>();
  private readonly pressedMenuActions = new Set<MenuAction>();
  private pointerFireHeld = false;
  private pointerJumpHeld = false;
  private pointerPrimaryAction: "fire" | "interact" | null = null;
  private pendingPointerX = 0;
  private pendingPointerY = 0;
  private trackpadRemainderX = 0;
  private trackpadRemainderY = 0;
  private readonly padMove: StickVector = { x: 0, y: 0 };
  private readonly padLook: StickVector = { x: 0, y: 0 };
  private readonly padActionsHeld: Record<DiscreteAction, boolean> = {
    jump: false,
    run: false,
    slide: false,
    dash: false,
    interact: false,
    fire: false,
    reload: false,
    snapTurnLeft: false,
    snapTurnRight: false,
    map: false,
    pause: false,
  };
  private readonly padButtons = Array.from({ length: GAMEPAD_BUTTON_COUNT }, () => false);
  private readonly padButtonsSuppressed = Array.from({ length: GAMEPAD_BUTTON_COUNT }, () => false);
  private padAxesSuppressed = false;
  private suppressPadHeldInputs = false;
  private readonly padMenuHeld: Record<MenuAction, boolean> = {
    up: false,
    down: false,
    left: false,
    right: false,
    accept: false,
    back: false,
  };
  private readonly padMenuAxisHeld: Record<MenuAction, boolean> = {
    up: false,
    down: false,
    left: false,
    right: false,
    accept: false,
    back: false,
  };
  padButtonPressed = false;
  private padConnected = false;
  private padIndex = -1;
  private padId = "";
  private pad: InputGamepad | null = null;
  private padAxesInUse = false;
  private lastInputDevice: InputDevice | null = null;
  private readonly frame: InputFrame = {
    moveX: 0,
    moveY: 0,
    lookYaw: 0,
    lookPitch: 0,
    activeDevice: "keyboard",
    gamepadConnected: false,
    gamepadId: "",
    actions: createActionRecord(DISCRETE_ACTIONS),
    menu: createActionRecord(MENU_ACTIONS),
  };

  constructor(options: InputMapperOptions = {}) {
    this.settings = sanitizeInputSettings(options.settings ?? DEFAULT_INPUT_SETTINGS);
    this.rebind();
    this.gamepadProvider = options.gamepad ?? null;
  }

  get usingPad(): boolean {
    return (
      this.padConnected &&
      (this.lastInputDevice === "gamepad" ||
        (this.lastInputDevice === null && this.settings.profile === "gamepad"))
    );
  }

  getSettings(): InputSettings {
    return this.settings;
  }

  setSettings(settings: InputSettings): void {
    const next = sanitizeInputSettings(settings);
    const profileChanged = next.profile !== this.settings.profile;
    this.settings = next;
    this.rebind();
    if (profileChanged) {
      this.lastInputDevice = null;
      this.releaseAll();
    }
  }

  get menuOpen(): boolean {
    return this.context.menuOpen;
  }

  setContext(context: Partial<InputContext>): void {
    const menuOpen = context.menuOpen ?? this.context.menuOpen;
    const menuChanged = menuOpen !== this.context.menuOpen;
    this.context.menuOpen = menuOpen;
    this.context.mapExpanded = context.mapExpanded ?? this.context.mapExpanded;
    this.context.interactionInReach = context.interactionInReach ?? this.context.interactionInReach;
    if (menuChanged) this.releaseAll();
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    this.releaseAll();
  }

  keyDown(code: string, onShortcut?: (shortcut: Shortcut) => boolean): boolean {
    if (this.suspended) return false;
    this.lastInputDevice = "keyboard";
    if (!this.context.menuOpen) code = this.physicalKeys.get(code) ?? code;
    if (code === "Escape" && onShortcut?.("escape")) return true;
    const shortcut = SHORTCUTS[code as keyof typeof SHORTCUTS];
    if (shortcut && onShortcut?.(shortcut)) return true;
    if (this.context.menuOpen) {
      const menuAction = MENU_KEY_ACTIONS[code];
      if (!menuAction) return false;
      const alreadyHeld = this.heldKeys.has(code);
      this.heldKeys.add(code);
      if (!alreadyHeld) this.pressedMenuActions.add(menuAction);
      return true;
    }

    const alreadyHeld = this.heldKeys.has(code);
    let consumed = true;
    if (code === "Space") {
      if (!alreadyHeld) this.pressedActions.add("jump");
    } else if (code === "ShiftLeft" || code === "ShiftRight") {
      if (!alreadyHeld) this.pressedActions.add("run");
    } else if (code === "KeyC" || code === "ControlLeft" || code === "ControlRight") {
      if (!alreadyHeld && !this.keyboardActionHeld("slide")) {
        this.pressedActions.add("slide");
      }
    } else if (code === "KeyR") {
      if (!alreadyHeld) this.pressedActions.add("reload");
    } else if (code === "KeyM") {
      if (!alreadyHeld) this.pressedActions.add("map");
    } else if (code === "Escape") {
      if (!alreadyHeld) this.pressedActions.add("pause");
    } else if (this.settings.profile === "keyboard-only" && code === "KeyQ") {
      if (!alreadyHeld) this.pressedActions.add("snapTurnLeft");
    } else if (this.settings.profile === "keyboard-only" && code === "KeyE") {
      if (!alreadyHeld) this.pressedActions.add("snapTurnRight");
    } else if (
      (this.settings.profile !== "keyboard-only" && code === "KeyE") ||
      (this.settings.profile === "keyboard-only" &&
        (code === "KeyF" || code === "Enter" || code === "NumpadEnter"))
    ) {
      if (!alreadyHeld) this.pressedActions.add("interact");
    } else if (
      code === "KeyG" &&
      (this.settings.profile === "trackpad" || this.settings.profile === "keyboard-only")
    ) {
      if (!alreadyHeld) this.pressedActions.add("fire");
    } else if (this.settings.profile === "keyboard-only" && code.startsWith("Arrow")) {
      consumed = true;
    } else if (
      this.settings.profile === "trackpad" &&
      (code === "ArrowLeft" || code === "ArrowRight")
    ) {
      consumed = true;
    } else {
      consumed = false;
    }
    if (!consumed && !MOVE_KEYS.includes(code)) return false;
    this.heldKeys.add(code);
    return true;
  }

  keyUp(code: string): boolean {
    return this.heldKeys.delete(
      this.context.menuOpen ? code : (this.physicalKeys.get(code) ?? code),
    );
  }

  notePointerInput(): void {
    if (!this.suspended) this.lastInputDevice = "pointer";
  }

  pointerDelta(deltaX: number, deltaY: number): void {
    if (this.suspended) return;
    if (deltaX !== 0 || deltaY !== 0) this.lastInputDevice = "pointer";
    if (this.context.menuOpen || this.settings.profile === "keyboard-only") return;
    this.pendingPointerX += clampPointerDelta(deltaX);
    this.pendingPointerY += clampPointerDelta(deltaY);
  }

  setTouch(action: TouchAction, active: boolean): void {
    if (!active) {
      this.touches.delete(action);
      return;
    }
    if (this.suspended || this.context.menuOpen || this.touches.has(action)) return;
    this.touches.add(action);
    this.taps.add(action);
    if (
      action === "jump" ||
      action === "run" ||
      action === "slide" ||
      action === "dash" ||
      action === "interact" ||
      action === "fire"
    ) {
      this.pressedActions.add(action);
    }
  }

  private touched(action: TouchAction): boolean {
    return this.touches.has(action) || this.taps.has(action);
  }

  pointerDown(button: number, buttons = 0): boolean {
    if (this.suspended) return false;
    this.lastInputDevice = "pointer";
    if (this.context.menuOpen || this.settings.profile === "keyboard-only") return false;
    if (button === 0 || (button < 0 && (buttons & 1) !== 0)) {
      if (this.context.interactionInReach) {
        this.pointerPrimaryAction = "interact";
        this.pressedActions.add("interact");
      } else {
        this.pointerPrimaryAction = "fire";
        this.pointerFireHeld = true;
        this.pressedActions.add("fire");
      }
      return true;
    }
    if (button === 2 && this.usesMouseBindings()) {
      this.pointerJumpHeld = true;
      this.pressedActions.add("jump");
      return true;
    }
    return false;
  }

  pointerUp(button: number): boolean {
    if (button <= 0) {
      const hadPrimary = this.pointerPrimaryAction !== null || this.pointerFireHeld;
      this.pointerPrimaryAction = null;
      this.pointerFireHeld = false;
      return hadPrimary;
    }
    if (button === 2) {
      const hadJump = this.pointerJumpHeld;
      this.pointerJumpHeld = false;
      return hadJump;
    }
    return false;
  }

  releaseAll(): void {
    this.running = this.crouching = false;
    this.heldKeys.clear();
    this.crouchTime = Infinity;
    this.touches.clear();
    this.taps.clear();
    this.pressedActions.clear();
    this.pressedMenuActions.clear();
    this.pointerFireHeld = false;
    this.pointerJumpHeld = false;
    this.pointerPrimaryAction = null;
    this.pendingPointerX = 0;
    this.pendingPointerY = 0;
    this.trackpadRemainderX = 0;
    this.trackpadRemainderY = 0;
    this.suppressPadHeldInputs = true;
    this.clearPadActionState();
  }

  update(deltaSeconds: number): InputFrame {
    const pad = this.gamepadProvider?.() ?? null;
    this.padButtonPressed = false;
    this.pollGamepad(pad, !this.suspended);
    this.resetFrame();

    const frame = this.frame;
    frame.activeDevice =
      this.lastInputDevice ?? (this.settings.profile === "gamepad" ? "gamepad" : "keyboard");
    frame.gamepadConnected = this.padConnected;
    frame.gamepadId = this.padConnected ? this.padId : "";
    if (this.suspended) {
      this.pressedActions.clear();
      this.pressedMenuActions.clear();
      return frame;
    }

    const delta = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
    if (!this.context.menuOpen) {
      this.writeMovement(frame);
      this.writeLook(frame, delta);
      this.writeActions(frame);
      const { run, slide: crouch } = frame.actions;
      if (this.settings.toggleRun) {
        if (run.pressed) this.running = !this.running;
        run.held = this.running;
      }
      if (this.settings.toggleCrouch) {
        if (crouch.pressed) this.crouching = !this.crouching;
        crouch.held = this.crouching;
      }
      if (crouch.pressed && (!this.settings.toggleCrouch || crouch.held)) this.crouchTime = 0;
      if (crouch.held) this.crouchTime += delta;
      else {
        if (this.crouchTime <= DASH_TAP_SECONDS && (frame.moveX || frame.moveY))
          frame.actions.dash.pressed = true;
        this.crouchTime = Infinity;
      }
    } else {
      this.discardPointerLook();
      this.writeMenu(frame);
    }
    this.pressedActions.clear();
    this.pressedMenuActions.clear();
    this.taps.clear();
    return frame;
  }

  rumble(strongMagnitude = 1, weakMagnitude = strongMagnitude, duration = 120): boolean {
    if (!this.settings.rumble || !this.padConnected || !this.pad?.vibrationActuator) return false;
    try {
      const result = this.pad.vibrationActuator.playEffect("dual-rumble", {
        duration: Math.max(1, Math.min(1000, Math.round(duration))),
        strongMagnitude: clamp01(strongMagnitude),
        weakMagnitude: clamp01(weakMagnitude),
      });
      void result.catch(() => undefined);
      return true;
    } catch {
      return false;
    }
  }

  getActionLabel(action: PlayerAction): string | null {
    const label = playerActionLabel(
      action,
      this.settings.profile,
      this.lastInputDevice,
      this.padConnected ? this.padId : "",
    );
    return mappedLabel(
      action,
      label,
      this.settings.profile,
      this.settings.bindings,
      this.usingPad,
      this.padId,
    );
  }

  getMenuActionLabel(action: MenuAction): string {
    return menuActionLabel(
      action,
      this.settings.profile,
      this.lastInputDevice,
      this.padConnected ? this.padId : "",
    );
  }

  private usesMouseBindings(): boolean {
    return this.settings.profile === "keyboard-mouse" || this.settings.profile === "gamepad";
  }

  private resetFrame(): void {
    this.frame.moveX = 0;
    this.frame.moveY = 0;
    this.frame.lookYaw = 0;
    this.frame.lookPitch = 0;
    for (let index = 0; index < DISCRETE_ACTIONS.length; index += 1) {
      const action = DISCRETE_ACTIONS[index];
      this.frame.actions[action].pressed = false;
      this.frame.actions[action].held = false;
    }
    for (let index = 0; index < MENU_ACTIONS.length; index += 1) {
      const action = MENU_ACTIONS[index];
      this.frame.menu[action].pressed = false;
      this.frame.menu[action].held = false;
    }
  }

  private writeMovement(frame: InputFrame): void {
    const keyboardX =
      Number(this.heldKeys.has("KeyD") || this.touched("right")) -
      Number(this.heldKeys.has("KeyA") || this.touched("left"));
    const keyboardY =
      Number(this.heldKeys.has("KeyW") || this.touched("forward")) -
      Number(this.heldKeys.has("KeyS") || this.touched("backward"));
    let x = keyboardX + this.padMove.x;
    let y = keyboardY + this.padMove.y;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    frame.moveX = x;
    frame.moveY = y;
  }

  private writeLook(frame: InputFrame, delta: number): void {
    let yaw = 0;
    let pitch = 0;
    if (this.settings.profile !== "keyboard-only") {
      const mouseGain =
        this.settings.profile === "trackpad"
          ? TRACKPAD_LOOK_PER_PIXEL * this.settings.trackpadSensitivity
          : MOUSE_LOOK_PER_PIXEL * this.settings.mouseSensitivity;
      let pointerX =
        Math.max(-POINTER_FRAME_LIMIT, Math.min(POINTER_FRAME_LIMIT, this.pendingPointerX)) *
        mouseGain;
      let pointerY =
        Math.max(-POINTER_FRAME_LIMIT, Math.min(POINTER_FRAME_LIMIT, this.pendingPointerY)) *
        mouseGain;
      this.pendingPointerX = 0;
      this.pendingPointerY = 0;
      if (this.settings.profile === "trackpad") {
        this.trackpadRemainderX += pointerX;
        this.trackpadRemainderY += pointerY;
        const response = delta > 0 ? 1 - Math.exp(-TRACKPAD_SMOOTHING_RESPONSE * delta) : 1;
        pointerX = this.trackpadRemainderX * response;
        pointerY = this.trackpadRemainderY * response;
        this.trackpadRemainderX -= pointerX;
        this.trackpadRemainderY -= pointerY;
      }
      yaw += pointerX;
      pitch -= pointerY;
    } else {
      this.discardPointerLook();
    }

    let keyboardYaw = 0;
    let keyboardPitch = 0;
    if (this.settings.profile === "keyboard-only") {
      keyboardYaw =
        Number(this.heldKeys.has("ArrowRight")) - Number(this.heldKeys.has("ArrowLeft"));
      keyboardPitch = Number(this.heldKeys.has("ArrowUp")) - Number(this.heldKeys.has("ArrowDown"));
    } else if (this.settings.profile === "trackpad") {
      keyboardYaw =
        Number(this.heldKeys.has("ArrowRight")) - Number(this.heldKeys.has("ArrowLeft"));
    }
    keyboardYaw += Number(this.touched("turnRight")) - Number(this.touched("turnLeft"));
    yaw += keyboardYaw * KEYBOARD_LOOK_RATE * this.settings.keyboardSensitivity * delta;
    pitch += keyboardPitch * KEYBOARD_LOOK_RATE * this.settings.keyboardSensitivity * delta;

    yaw += this.padLook.x * GAMEPAD_LOOK_RATE * this.settings.gamepadSensitivity * delta;
    pitch += this.padLook.y * GAMEPAD_LOOK_RATE * this.settings.gamepadSensitivity * delta;
    frame.lookYaw = yaw;
    frame.lookPitch = this.settings.invertY ? -pitch : pitch;
  }

  private discardPointerLook(): void {
    this.pendingPointerX = 0;
    this.pendingPointerY = 0;
    this.trackpadRemainderX = 0;
    this.trackpadRemainderY = 0;
  }

  private writeActions(frame: InputFrame): void {
    for (let index = 0; index < DISCRETE_ACTIONS.length; index += 1) {
      const action = DISCRETE_ACTIONS[index];
      frame.actions[action].pressed = this.pressedActions.has(action);
      frame.actions[action].held =
        ((action === "jump" ||
          action === "run" ||
          action === "slide" ||
          action === "dash" ||
          action === "interact" ||
          action === "fire") &&
          this.touches.has(action)) ||
        this.keyboardActionHeld(action) ||
        this.padActionsHeld[action] ||
        this.pointerActionHeld(action);
    }
  }

  private writeMenu(frame: InputFrame): void {
    for (let index = 0; index < MENU_ACTIONS.length; index += 1) {
      const action = MENU_ACTIONS[index];
      frame.menu[action].pressed = this.pressedMenuActions.has(action);
      frame.menu[action].held = this.keyboardMenuHeld(action) || this.padMenuHeld[action];
    }
  }

  private keyboardActionHeld(action: DiscreteAction): boolean {
    switch (action) {
      case "jump":
        return this.heldKeys.has("Space");
      case "dash":
        return false;
      case "slide":
        return (
          this.heldKeys.has("ControlLeft") ||
          this.heldKeys.has("ControlRight") ||
          this.heldKeys.has("KeyC")
        );
      case "run":
        return this.heldKeys.has("ShiftLeft") || this.heldKeys.has("ShiftRight");
      case "interact":
        return this.settings.profile === "keyboard-only"
          ? this.heldKeys.has("KeyF") ||
              this.heldKeys.has("Enter") ||
              this.heldKeys.has("NumpadEnter")
          : this.heldKeys.has("KeyE");
      case "reload":
        return this.heldKeys.has("KeyR");
      case "fire":
        return (
          (this.settings.profile === "trackpad" || this.settings.profile === "keyboard-only") &&
          this.heldKeys.has("KeyG")
        );
      case "snapTurnLeft":
        return this.settings.profile === "keyboard-only" && this.heldKeys.has("KeyQ");
      case "snapTurnRight":
        return this.settings.profile === "keyboard-only" && this.heldKeys.has("KeyE");
      case "map":
        return this.heldKeys.has("KeyM");
      case "pause":
        return this.heldKeys.has("Escape");
    }
  }

  private pointerActionHeld(action: DiscreteAction): boolean {
    if (action === "fire") return this.pointerFireHeld;
    if (action === "jump") return this.pointerJumpHeld;
    if (action === "interact") return this.pointerPrimaryAction === "interact";
    return false;
  }

  private keyboardMenuHeld(action: MenuAction): boolean {
    const keys = MENU_KEY_HOLDERS[action];
    for (let index = 0; index < keys.length; index += 1) {
      if (this.heldKeys.has(keys[index])) return true;
    }
    return false;
  }

  private pollGamepad(pad: InputGamepad | null, acceptInput: boolean): void {
    if (!pad || !pad.connected) {
      if (this.padConnected) this.disconnectGamepad();
      return;
    }
    if (this.padConnected && (this.padIndex !== pad.index || this.padId !== pad.id)) {
      this.disconnectGamepad();
      return;
    }
    if (!this.padConnected) {
      this.connectGamepad(pad);
    }
    this.pad = pad;

    const moveMagnitude = applyRadialDeadZone(
      pad.axes[0] ?? 0,
      pad.axes[1] ?? 0,
      this.settings.stickDeadZone,
      this.padMove,
    );
    this.padMove.y = -this.padMove.y;
    const lookMagnitude = applyRadialDeadZone(
      pad.axes[2] ?? 0,
      pad.axes[3] ?? 0,
      this.settings.stickDeadZone,
      this.padLook,
    );
    const lookScale = gamepadLookResponseScale(lookMagnitude);
    this.padLook.x *= lookScale;
    this.padLook.y = -this.padLook.y * lookScale;

    const axesInUse = moveMagnitude > 0 || lookMagnitude > 0;
    const captureSuppressedInput = this.suppressPadHeldInputs;
    this.suppressPadHeldInputs = false;
    if (captureSuppressedInput && axesInUse && this.padAxesInUse) {
      this.padAxesSuppressed = true;
    }
    if (!axesInUse) this.padAxesSuppressed = false;
    const axesUsable = !this.padAxesSuppressed;
    if (!axesUsable) {
      this.padMove.x = 0;
      this.padMove.y = 0;
      this.padLook.x = 0;
      this.padLook.y = 0;
    }
    let newUse = axesInUse && axesUsable && !this.padAxesInUse;
    this.padAxesInUse = axesInUse;
    for (let index = 0; index < MENU_ACTIONS.length; index += 1) {
      this.padMenuHeld[MENU_ACTIONS[index]] = false;
    }
    this.updatePadMenuAxis(
      "up",
      axesUsable && this.padMove.y >= GAMEPAD_MENU_AXIS_THRESHOLD,
      acceptInput,
    );
    this.updatePadMenuAxis(
      "down",
      axesUsable && this.padMove.y <= -GAMEPAD_MENU_AXIS_THRESHOLD,
      acceptInput,
    );
    this.updatePadMenuAxis(
      "left",
      axesUsable && this.padMove.x <= -GAMEPAD_MENU_AXIS_THRESHOLD,
      acceptInput,
    );
    this.updatePadMenuAxis(
      "right",
      axesUsable && this.padMove.x >= GAMEPAD_MENU_AXIS_THRESHOLD,
      acceptInput,
    );

    for (let index = 0; index < DISCRETE_ACTIONS.length; index += 1) {
      this.padActionsHeld[DISCRETE_ACTIONS[index]] = false;
    }

    const count = Math.min(pad.buttons.length, this.padButtons.length);
    for (let index = 0; index < count; index += 1) {
      const pressed = standardButtonPressed(pad.buttons[index], index === 7);
      const wasPressed = this.padButtons[index];
      if (!pressed) {
        this.padButtonsSuppressed[index] = false;
      } else {
        if (captureSuppressedInput && wasPressed) this.padButtonsSuppressed[index] = true;
        if (!this.padButtonsSuppressed[index]) {
          if (!wasPressed) {
            newUse = true;
            this.padButtonPressed = acceptInput;
          }
          const menuAction = PAD_MENU_ACTIONS[index];
          if (menuAction) this.padMenuHeld[menuAction] = true;
          const gameActions =
            PAD_GAME_ACTIONS[
              this.context.mapExpanded && index === 1 ? 8 : (this.padSlots.get(index) ?? index)
            ];
          if (acceptInput && !this.context.menuOpen && gameActions) {
            for (let actionIndex = 0; actionIndex < gameActions.length; actionIndex += 1) {
              const action = gameActions[actionIndex];
              this.padActionsHeld[action] = true;
              if (!wasPressed) this.pressedActions.add(action);
            }
          }
          if (acceptInput && this.context.menuOpen && menuAction && !wasPressed) {
            this.pressedMenuActions.add(menuAction);
          }
        }
      }
      this.padButtons[index] = pressed;
    }
    for (let index = count; index < this.padButtons.length; index += 1) {
      this.padButtons[index] = false;
      this.padButtonsSuppressed[index] = false;
    }
    if (acceptInput && newUse) this.lastInputDevice = "gamepad";
  }

  private updatePadMenuAxis(action: MenuAction, active: boolean, acceptInput: boolean): void {
    if (active) this.padMenuHeld[action] = true;
    if (acceptInput && this.context.menuOpen && active && !this.padMenuAxisHeld[action]) {
      this.pressedMenuActions.add(action);
    }
    this.padMenuAxisHeld[action] = active;
  }

  private connectGamepad(pad: InputGamepad): void {
    this.padConnected = true;
    this.padIndex = pad.index;
    this.padId = pad.id;
    this.pad = pad;
    this.padButtons.fill(false);
    this.padButtonsSuppressed.fill(false);
    this.padAxesInUse = false;
    this.padAxesSuppressed = false;
    this.clearPadActionState();
    for (let index = 0; index < MENU_ACTIONS.length; index += 1) {
      this.padMenuAxisHeld[MENU_ACTIONS[index]] = false;
    }
  }

  private disconnectGamepad(): void {
    this.releaseAll();
    this.padConnected = false;
    this.padIndex = -1;
    this.padId = "";
    this.pad = null;
    this.padButtons.fill(false);
    this.padButtonsSuppressed.fill(false);
    this.padAxesInUse = false;
    this.padAxesSuppressed = false;
    this.clearPadActionState();
    for (let index = 0; index < MENU_ACTIONS.length; index += 1) {
      this.padMenuAxisHeld[MENU_ACTIONS[index]] = false;
    }
    if (!this.context.menuOpen) this.pressedActions.add("pause");
    if (this.lastInputDevice === "gamepad") this.lastInputDevice = "keyboard";
  }

  private clearPadActionState(): void {
    this.padMove.x = 0;
    this.padMove.y = 0;
    this.padLook.x = 0;
    this.padLook.y = 0;
    for (let index = 0; index < DISCRETE_ACTIONS.length; index += 1) {
      this.padActionsHeld[DISCRETE_ACTIONS[index]] = false;
    }
    for (let index = 0; index < MENU_ACTIONS.length; index += 1) {
      this.padMenuHeld[MENU_ACTIONS[index]] = false;
    }
  }
}
