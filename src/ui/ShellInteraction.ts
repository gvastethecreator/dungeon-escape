/** Only the visible shell surface owns keyboard and pointer input. */
export function setShellInteraction(
  shell: HTMLElement,
  surface: "boot" | "welcome" | "runtime",
): void {
  for (const child of shell.children) {
    if (!(child instanceof HTMLElement)) continue;
    child.inert = surface === "boot" || (surface === "welcome" && child.id !== "welcome-screen");
  }
}
