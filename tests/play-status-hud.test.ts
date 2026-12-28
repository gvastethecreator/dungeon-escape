import { describe, expect, test } from "bun:test";

import { PlayStatusHud } from "../src/ui/PlayStatusHud";

function fakeElement(): HTMLElement {
  const dataset: Record<string, string> = {};
  const attrs = new Map<string, string>();
  return {
    hidden: true,
    dataset,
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

function fakeChip() {
  return { root: fakeElement(), value: fakeElement() as HTMLElement & { dateTime?: string } };
}

describe("PlayStatusHud", () => {
  test("sync writes timed chips and phoenix/swarm datasets", () => {
    const shell = fakeElement();
    const swarmRoot = fakeElement();
    const phoenixRoot = fakeElement();
    let fogPulse = 0;
    const shotgun = fakeChip();
    const torch = fakeChip();
    const hud = new PlayStatusHud({
      shell,
      timeFreeze: fakeChip(),
      luminousWard: fakeChip(),
      annihilationPulse: fakeChip(),
      cullBrand: fakeChip(),
      shotgun,
      fogClear: fakeChip(),
      mobility: fakeChip(),
      handTorch: torch,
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

    hud.sync({ handTorch: 146, handTorchDuration: 146 });
    hud.sync({ handTorch: 2, handTorchDuration: 146 });
    expect(torch.root.dataset.spent).toBe("77%");
    expect(torch.root.dataset.barSpent).toBe("98.6%");
    hud.sync({ handTorch: 49, handTorchDuration: 49 });
    expect(torch.root.dataset.spent).toBe("0%");
    expect(torch.root.dataset.barSpent).toBe("0%");
    hud.sync({ handTorch: 12.25, handTorchDuration: 49 });
    expect(torch.root.dataset.barSpent).toBe("75%");
    hud.sync({ handTorch: 0, handTorchDuration: 49 });
    expect(torch.root.dataset.barSpent).toBe("100%");
    expect(torch.root.hidden).toBe(true);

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

    hud.reset();
    expect(shell.dataset.phoenix).toBe("false");
    expect(shell.dataset.swarmCurse).toBe("false");
    expect(shell.dataset.shotgun).toBe("false");
    expect(fogPulse).toBe(0);
  });
});
