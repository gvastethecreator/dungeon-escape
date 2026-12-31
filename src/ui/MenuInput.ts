import type { InputFrame } from "../input";
import { input } from "./Controls";
import { leavePrompt } from "./LeaveRun";
import { cancelPlayerName, playerNameDialog } from "./PlayerName";
import { closeNamePad, navigateNamePad } from "./NamePad";

export function navigateMenu(root: HTMLElement, menu: InputFrame["menu"]): void {
  const horizontal = Number(menu.right.pressed) - Number(menu.left.pressed);
  const vertical = Number(menu.down.pressed) - Number(menu.up.pressed);
  if (!horizontal && !vertical && !menu.accept.pressed) return;
  const active = document.activeElement;
  if (
    input.usingPad &&
    active instanceof HTMLInputElement &&
    active.id === "welcome-profile-name" &&
    navigateNamePad(active, menu)
  )
    return;
  if (playerNameDialog.open) root = playerNameDialog;
  else if (leavePrompt.open) root = leavePrompt;
  document.documentElement.toggleAttribute("data-navigating", true);
  const picker = root.querySelector<HTMLElement>("#welcome-biome-picker:not([hidden])");
  if (picker && horizontal) {
    picker.querySelector<HTMLButtonElement>(`[data-step="${horizontal}"]`)?.click();
    return;
  }
  if (picker && vertical) {
    picker
      .querySelector<HTMLButtonElement>(
        active?.id === "biome-picker-back" ? ".biome-picker-option" : "#biome-picker-back",
      )
      ?.focus();
    return;
  }
  const targets = menuTargets(root);
  const index = targets.findIndex((node) => node === active);
  const current = targets[index];
  if (menu.accept.pressed) {
    if (!current) {
      targets[0]?.focus();
      return;
    }
    if (current instanceof HTMLInputElement && current.type === "text")
      current.form?.requestSubmit();
    else current.click();
    return;
  }
  if (horizontal && current instanceof HTMLInputElement && current.type === "range") {
    current.stepUp(horizontal);
    current.dispatchEvent(new Event("input", { bubbles: true }));
    current.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (horizontal && current instanceof HTMLSelectElement) {
    current.selectedIndex = Math.max(
      0,
      Math.min(current.options.length - 1, current.selectedIndex + horizontal),
    );
    current.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (horizontal && current?.hasAttribute("data-settings-page")) {
    const pages = targets.filter((node) => node.hasAttribute("data-settings-page"));
    const next = pages[(pages.indexOf(current) + horizontal + pages.length) % pages.length];
    next.focus();
    next.click();
    return;
  }
  const direction = vertical || horizontal;
  const next = index < 0 ? 0 : (index + direction + targets.length) % targets.length;
  targets[next]?.focus();
}

function menuTargets(root: HTMLElement) {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:enabled, [role="button"][tabindex], input:enabled, select:enabled, summary, a[href]',
    ),
  ).filter(
    (node) =>
      !node.closest('[inert], [hidden], [aria-disabled="true"]:not(.biome-picker-option)') &&
      node.checkVisibility({ checkVisibilityCSS: true }),
  );
}

// Keep native Tab movement inside the current modal, including range inputs.
export function wrapMenuTab(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const nodes = menuTargets(root);
  const first = nodes[0],
    last = nodes.at(-1);
  if (!first || !last) return;
  if (
    document.activeElement === (event.shiftKey ? first : last) ||
    !root.contains(document.activeElement)
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

// The welcome and editor surfaces are interactive while Three is stopped.
export function startMenuInput(root: HTMLElement, back: () => void): () => void {
  input.setContext({ menuOpen: true, interactionInReach: false });
  let request = requestAnimationFrame(poll);
  function poll() {
    request = requestAnimationFrame(poll);
    const { menu } = input.update(0);
    if (menu.back.pressed) {
      if (leavePrompt.open) leavePrompt.close();
      else if (!closeNamePad() && !cancelPlayerName()) back();
    } else navigateMenu(root, menu);
  }
  return () => {
    cancelAnimationFrame(request);
    input.releaseAll();
  };
}

export function startWelcomeInput(welcome: HTMLElement): () => void {
  document.documentElement.toggleAttribute("data-navigating", true);
  const hallToggle = welcome.querySelector<HTMLButtonElement>("#welcome-hall-toggle")!;
  welcome.querySelector<HTMLButtonElement>("#hall-back")!.onclick = () => hallToggle.click();
  return startMenuInput(welcome, () => {
    if (hallToggle.getAttribute("aria-expanded") === "true") {
      hallToggle.click();
      return;
    }
    const back = Array.from(
      welcome.querySelectorAll<HTMLElement>("#welcome-profile-back, #biome-picker-back"),
    ).find((node) => !node.closest("[hidden]") && node.checkVisibility());
    back?.click();
  });
}
