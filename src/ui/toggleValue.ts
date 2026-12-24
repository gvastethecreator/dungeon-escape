/** Writes the state of an on/off button for the eye and for a screen reader. */
export function setToggleValue(
  button: HTMLButtonElement,
  on: boolean,
  onLabel: string,
  offLabel: string,
): void {
  const value = button.querySelector<HTMLElement>("[data-toggle-value]");
  const label = on ? onLabel : offLabel;
  if (value) value.textContent = label;
  else button.textContent = label;
  button.classList.toggle("is-active", on);
  button.setAttribute("aria-pressed", String(on));
}
