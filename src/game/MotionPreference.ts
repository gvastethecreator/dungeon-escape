// The system preference is a floor. The player can also opt in on a shared device.
class MotionPreference extends EventTarget {
  private readonly system = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  private requested = false;
  constructor() {
    super();
    this.system?.addEventListener?.("change", () => this.refresh());
  }
  get matches() {
    return this.requested || !!this.system?.matches;
  }
  set(reduced: boolean) {
    if (this.requested === reduced) return;
    this.requested = reduced;
    this.refresh();
  }
  private refresh() {
    document.documentElement.toggleAttribute("data-reduce", this.matches);
    this.dispatchEvent(new Event("change"));
  }
}
export const motionPreference = new MotionPreference();
