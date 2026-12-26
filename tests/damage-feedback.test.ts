import { describe, expect, test } from "bun:test";

import { HurtFilm } from "../src/systems/HurtFilm";
import { HurtState } from "../src/systems/HurtState";
import { knockbackAwayFrom } from "../src/world/DungeonWorld";

describe("damage feedback — knockback direction", () => {
  test("pushes target away from attacker on +X", () => {
    const dir = knockbackAwayFrom(5, 0, 0, 0);
    expect(dir.x).toBeCloseTo(1, 5);
    expect(dir.z).toBeCloseTo(0, 5);
  });

  test("pushes target away from attacker on -Z", () => {
    const dir = knockbackAwayFrom(0, -3, 0, 0);
    expect(dir.x).toBeCloseTo(0, 5);
    expect(dir.z).toBeCloseTo(-1, 5);
  });

  test("returns unit length for diagonal push", () => {
    const dir = knockbackAwayFrom(3, 4, 0, 0);
    expect(Math.hypot(dir.x, dir.z)).toBeCloseTo(1, 5);
    expect(dir.x).toBeCloseTo(0.6, 5);
    expect(dir.z).toBeCloseTo(0.8, 5);
  });

  test("fallback unit vector when source and target coincide", () => {
    const dir = knockbackAwayFrom(2, 2, 2, 2);
    expect(Math.hypot(dir.x, dir.z)).toBeCloseTo(1, 5);
  });
});

describe("damage feedback — HUD markup and styles", () => {
  test("health orb hosts splatter layer for blood particles", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('class="health-orb__splatter"');
    expect(host).not.toContain('id="damage-vignette"');
  });

  test("styles retain only the orb splash particles", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(css).not.toContain("damage-red-wash");
    expect(css).toContain('.health-orb[data-damage-kind="toxin"]');
    expect(css).toContain('.health-orb[data-damage-kind="fire"]');
    expect(css).toContain(".health-orb__splatter");
    expect(css).toContain(".health-orb__drop");
    expect(css).toContain("orb-splatter");
    expect(css).toContain(".health-orb.is-hurt");
  });

  test("controller exposes applyKnockback", async () => {
    const src = await Bun.file(
      new URL("../src/player/FirstPersonController.ts", import.meta.url),
    ).text();
    expect(src).toContain("applyKnockback");
    expect(src).toContain("knockVel");
  });

  test("main wires knockback + orb splash on damage", async () => {
    const src = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const presentation = await Bun.file(
      new URL("../src/game/PlayStepPresentation.ts", import.meta.url),
    ).text();
    expect(src).toContain("triggerDamageFeedback");
    expect(src).toContain("spawnOrbBloodSplash");
    expect(src).toContain("elements.healthOrb.dataset.damageKind");
    expect(presentation).toContain("worldUpdate.knockback");
    expect(presentation).toContain("projectPlayStepDamage");
    expect(presentation).toContain("damageIntent.washKind");
  });

  test("a left hit uploads its marks away from the aim point, even with motion reduced", async () => {
    const film = new HurtFilm();
    const state = new HurtState();
    const version = film.texture.version;
    state.hit("enemy", 13, "goblin", -1, 0, 0);
    state.step(0.12, null, false, true, () => {});
    film.update(state, true);
    expect(state.kick).toBe(0);
    expect(film.texture.version).toBeGreaterThan(version);
    const { width, height } = film.texture.image;
    let left = 0,
      rest = 0;
    for (let i = 0; i < width * height; i++) {
      if (!film.data[i * 4 + 3]) continue;
      if (i % width < width * 0.4) left++;
      else rest++;
    }
    expect(left).toBeGreaterThan(0);
    expect(rest).toBe(0);
    film.texture.dispose();

    const src = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const view = await Bun.file(new URL("../src/player/PlayView.ts", import.meta.url)).text();
    expect(src).toContain("FEEL.trauma.hurt");
    expect(view).toContain("decayHitTrauma");
    expect(view).toContain("hitTrauma: active ? this.hitTrauma : 0");
  });
});
