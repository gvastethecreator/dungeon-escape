import { describe, expect, test } from "bun:test";

import { PlayStatusHud } from "../src/ui/PlayStatusHud";

function fakeElement(): HTMLElement {
  const dataset: Record<string, string> = {};
  const attrs = new Map<string, string>();
  const children: HTMLElement[] = [];
  return {
    hidden: true,
    dataset,
    children,
    textContent: "",
    dateTime: "",
    toggleAttribute(name: string, force?: boolean) {
      if (force === false) attrs.delete(name);
      else attrs.set(name, "");
    },
    removeAttribute(name: string) {
      attrs.delete(name);
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
    },
    getAttribute(name: string) {
      return attrs.get(name) ?? null;
    },
  } as unknown as HTMLElement;
}

function fakeChip(slotCount = 0) {
  const value = fakeElement() as HTMLElement & { dateTime?: string };
  for (let i = 0; i < slotCount; i++)
    (value.children as unknown as HTMLElement[]).push(fakeElement());
  return { root: fakeElement(), value };
}

describe("PlayStatusHud", () => {
  test("sync writes timed chips and phoenix/swarm datasets", () => {
    const shell = fakeElement();
    const swarmRoot = fakeElement();
    const phoenixRoot = fakeElement();
    let fogPulse = 0;
    const shotgun = fakeChip(6);
    const hud = new PlayStatusHud({
      shell,
      timeFreeze: fakeChip(),
      luminousWard: fakeChip(),
      annihilationPulse: fakeChip(),
      cullBrand: fakeChip(),
      shotgun,
      fogClear: fakeChip(),
      mobility: fakeChip(),
      slowCurse: fakeChip(),
      frenzyCurse: fakeChip(),
      gloomCurse: fakeChip(),
      mirrorCurse: fakeChip(),
      spinCurse: fakeChip(),
      swarmRoot,
      phoenixRoot,
      onFogClearActive: (active) => {
        fogPulse = active ? 1 : 0;
      },
    });

    hud.confirmShotHit();
    hud.updateShotFeedback(0.05, true);
    expect(shell.dataset.shotHit).toBe("true");
    hud.updateShotFeedback(0.14, true);
    expect(shell.dataset.shotHit).toBeUndefined();
    hud.confirmShotHit();
    hud.updateShotFeedback(0, false);
    expect(shell.dataset.shotHit).toBeUndefined();
    hud.confirmShotHit();
    hud.reset();
    expect(shell.dataset.shotHit).toBeUndefined();
    hud.sync({
      timeFreeze: 8.2,
      fogClear: 3,
      phoenixCharges: 1,
      shotgunShells: 5,
      swarm: true,
      slow: 4,
    });

    expect(shell.dataset.timeFreeze).toBe("true");
    expect(shell.dataset.phoenix).toBe("true");
    expect(shell.dataset.shotgun).toBe("true");
    expect(shell.dataset.swarmCurse).toBe("true");
    expect(phoenixRoot.hidden).toBe(false);
    expect(swarmRoot.hidden).toBe(false);
    expect(fogPulse).toBe(1);

    expect(shotgun.root.hidden).toBe(false);
    hud.sync({ shotgunShells: 0, shotgunPumpRemaining: 0.4 });
    expect(shotgun.root.hidden).toBe(false);
    expect(shell.dataset.shotgun).toBe("true");

    hud.sync({ shotgunShells: 0, shotgunPumpRemaining: 0, shotgunEquipped: true });
    expect(shell.dataset.shotgun).toBe("true");
    expect(shotgun.root.hidden).toBe(false);
    expect(shotgun.value.getAttribute("aria-label")).toBe("0 shotgun shells remaining");
    hud.sync({ shotgunShells: 0, shotgunPumpRemaining: 0, spareShells: 3 });
    expect(shell.dataset.shotgun).toBe("false");
    expect(shotgun.root.hidden).toBe(false);
    expect(shotgun.value.getAttribute("aria-label")).toBe("shotgun unequipped, 3 spare");
    hud.sync({ shotgunShells: 0, shotgunPumpRemaining: 0 });
    expect(shotgun.root.hidden).toBe(true);

    // Fire shell slots mark rightmost active <i> entries and keep HUD visible when carried unarmed.
    hud.sync({
      shotgunShells: 5,
      fireShells: 2,
      spareShells: 4,
      fireSpareShells: 0,
      shotgunEquipped: true,
    });
    expect(shell.dataset.fireShell).toBe("true");
    expect(shotgun.value.getAttribute("data-fire-rounds")).toBe("2");
    expect(shotgun.value.getAttribute("data-fire-spare")).toBe("0");
    const slotKinds = Array.from(shotgun.value.children).map(
      (el) => (el as HTMLElement).dataset.kind,
    );
    expect(slotKinds).toEqual(["shell", "shell", "shell", "fire-shell", "fire-shell", undefined]);
    expect(shotgun.value.getAttribute("aria-label")).toContain("2 fire loaded");

    hud.sync({
      shotgunShells: 0,
      fireShells: 0,
      spareShells: 0,
      fireSpareShells: 2,
      shotgunEquipped: false,
    });
    expect(shotgun.root.hidden).toBe(false);
    expect(shell.dataset.fireShell).toBe("false");
    expect(shotgun.value.getAttribute("data-fire-spare")).toBe("2");

    hud.reset();
    expect(shell.dataset.phoenix).toBe("false");
    expect(shell.dataset.swarmCurse).toBe("false");
    expect(shell.dataset.shotgun).toBe("false");
    expect(fogPulse).toBe(0);
  });
});
