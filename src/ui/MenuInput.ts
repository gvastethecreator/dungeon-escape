import type { InputFrame } from "../input";
import { input } from "./Controls";

export function navigateMenu(root: HTMLElement, menu: InputFrame["menu"]): void {
  const horizontal = Number(menu.right.pressed) - Number(menu.left.pressed);
  const vertical = Number(menu.down.pressed) - Number(menu.up.pressed);
  if (!horizontal && !vertical && !menu.accept.pressed) return;
  const targets = Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:enabled, [role="button"][tabindex], input:enabled, select:enabled, summary, a[href]',
    ),
  ).filter(
    (node) =>
      !node.closest('[inert], [hidden], [aria-disabled="true"]') &&
      node.checkVisibility({ checkVisibilityCSS: true }),
  );
  const active = document.activeElement;
  const index = targets.findIndex((node) => node === active);
  const current = targets[index];
  if (menu.accept.pressed) {
    const target = current ?? targets[0];
    if (target instanceof HTMLInputElement && target.type === "text") target.form?.requestSubmit();
    else target?.click();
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
  if (horizontal && current?.id === "welcome-profile-avatar") {
    current.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: horizontal < 0 }));
    return;
  }
  const direction = vertical || horizontal;
  const next = index < 0 ? 0 : (index + direction + targets.length) % targets.length;
  targets[next]?.focus();
}

// Welcome is interactive while the Three render loop is stopped.
export function startWelcomeInput(welcome: HTMLElement): () => void {
  input.setContext({ menuOpen: true, interactionInReach: false });
  let request = requestAnimationFrame(poll);
  function poll(): void {
    request = requestAnimationFrame(poll);
    const { menu } = input.update(0);
    if (menu.back.pressed) {
      const back = Array.from(
        welcome.querySelectorAll<HTMLElement>("#welcome-profile-back, #biome-picker-back"),
      ).find((node) => node.checkVisibility());
      if (back?.checkVisibility()) back.click();
      else
        welcome.querySelector<HTMLElement>('#welcome-hall-toggle[aria-expanded="true"]')?.click();
    } else navigateMenu(welcome, menu);
  }
  return () => {
    cancelAnimationFrame(request);
    input.releaseAll();
  };
}
