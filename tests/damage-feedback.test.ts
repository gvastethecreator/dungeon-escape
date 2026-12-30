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
  test("heart exposes health as a meter", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('id="heart"');
    expect(host).toMatch(/id="heart"[^>]+role="meter"/);
    expect(host).not.toContain('id="damage-vignette"');
  });

  test("fire and toxin keep distinct damage cues", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(css).not.toContain("damage-red-wash");
    expect(css).toContain('.play-vitals[data-damage-kind="toxin"]');
    expect(css).toContain('.play-vitals[data-damage-kind="fire"]');
  });

  test("controller exposes applyKnockback", async () => {
    const src = await Bun.file(
      new URL("../src/player/FirstPersonController.ts", import.meta.url),
    ).text();
    expect(src).toContain("applyKnockback");
    expect(src).toContain("knockVel");
  });

  test("main wires knockback and pulse on damage", async () => {
    const src = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const presentation = await Bun.file(
      new URL("../src/game/PlayStepPresentation.ts", import.meta.url),
    ).text();
    expect(src).toContain("triggerDamageFeedback");
    expect(src).toContain('heart.hit(washKind === "enemy" ? hurt.contact : washKind)');
    expect(src).toContain("elements.playVitals.dataset.damageKind");
    expect(presentation).toContain("worldUpdate.knockback");
    expect(presentation).toContain("projectPlayStepDamage");
    expect(presentation).toContain("damageIntent.washKind");
  });

  test("blood follows the damage, stays bounded in a flurry and leaves the glass clean", () => {
    const film = new HurtFilm();
    const moving: (t: number) => boolean = () => false;
    const blow = (amounts: number[], rest: number, reduced = moving, front = false) => {
      const state = new HurtState();
      let most = 0;
      let aim = 0;
      const { width, height } = film.texture.image;
      const run = (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 60) {
          state.step(1 / 60, null, false, reduced(state.clock), () => {});
          film.update(state, true);
          let wet = 0;
          for (let i = 0; i < width * height; i++) {
            if (film.data[i * 4 + 3]! < 120) continue;
            wet++;
            const u = Math.abs((i % width) - width / 2) / width;
            const v = Math.abs(Math.floor(i / width) - height / 2) / height;
            if (u < 0.1 && v < 0.12) aim++;
          }
          most = Math.max(most, wet / (width * height));
        }
      };
      for (const [i, amount] of amounts.entries()) {
        const turn = front ? 0 : i % 3;
        state.hit("enemy", amount, "goblin", [0, 1, -1][turn]!, turn ? 0 : -1, 0);
        run(front ? 0.7 : 0.3);
      }
      run(rest);
      return { most, aim, clean: film.params.x === 0 };
    };
    const graze = blow([5], 0.5);
    const heavy = blow([20], 0.5);
    const flurry = blow(
      Array.from({ length: 12 }, () => 16),
      5,
    );
    // Frontal blows pile up on one edge. That blood must still run out.
    const eight = Array.from({ length: 8 }, () => 20);
    const calm = blow(eight, 4, () => true, true);
    const pile = blow(eight, 8, moving, true);
    // Motion is reduced in the middle of a splash, then allowed again, or flips all the time.
    const back = blow([20], 5, (t) => t > 0.13 && t < 0.93, true);
    const flips = blow(eight, 8, (t) => Math.floor(t * 8) % 2 === 1, true);
    for (const run of [calm, pile, back, flips]) {
      expect(run.most).toBeGreaterThan(0);
      expect(run.most).toBeLessThan(0.1);
      expect(run.aim).toBe(0);
      expect(run.clean).toBe(true);
    }
    expect(graze.most).toBeGreaterThan(0);
    expect(heavy.most).toBeGreaterThan(graze.most * 2);
    expect(flurry.most).toBeLessThan(0.2);
    expect(graze.aim + heavy.aim + flurry.aim).toBe(0);
    expect(flurry.clean).toBe(true);
    film.texture.dispose();
  });

  test("gas and frost keep the aim clear, go away and hold still with motion reduced", () => {
    const film = new HurtFilm();
    const { width, height } = film.texture.image;
    const hazards = { fire: "fire", ice: "ice" } as const;
    for (const cause of ["fire", "ice", "imp", "ghost", "white-eyed-shadow"] as const)
      for (const reduced of [false, true]) {
        const state = new HurtState();
        const kind = cause === "fire" || cause === "ice" ? hazards[cause] : null;
        if (!kind) state.hit("enemy", 16, cause, 1, 0, 0);
        const run = (frames: number, on: boolean) => {
          for (let i = 0; i < frames; i++) {
            state.step(1 / 60, on ? kind : null, false, reduced, () => {});
            film.update(state, true);
          }
        };
        const shape = () => {
          const cells: number[] = [];
          for (let i = 0; i < width * height; i++) if (film.data[i * 4 + 3]! > 90) cells.push(i);
          return cells;
        };
        run(kind ? 50 : 12, true);
        const first = shape();
        run(8, true);
        const second = shape();
        expect(first.length).toBeGreaterThan(400);
        const inAim = (i: number) =>
          Math.abs((i % width) - width / 2) < width * 0.1 &&
          Math.abs(Math.floor(i / width) - height / 2) < height * 0.12;
        expect([...first, ...second].some(inAim)).toBe(false);
        if (reduced) expect(second).toEqual(first);
        run(150, false);
        expect(film.params.x).toBe(0);
      }
    film.texture.dispose();
  });

  test("spikes rise from below and stop short of the aim, whatever their shape", () => {
    const film = new HurtFilm();
    const { width } = film.texture.image;
    for (let seed = 0; seed < 12; seed++) {
      const state = new HurtState();
      state.seed = seed * 7;
      state.hit("spikes", 20, null, 0, 0, 0);
      for (let i = 0; i < 8; i++) {
        state.step(1 / 60, null, false, false, () => {});
        film.update(state, true);
      }
      let aim = 0;
      for (let y = 66; y < 158; y++)
        for (let x = 164; x < 220; x++) aim += +(film.data[(y * width + x) * 4 + 3]! > 90);
      expect(aim).toBe(0);
    }
    film.texture.dispose();
  });

  test("a still flame or mist that fades never lights up again when motion returns", () => {
    const film = new HurtFilm();
    for (const cause of ["fire", "imp", "ghost"] as const) {
      const state = new HurtState();
      if (cause !== "fire") state.hit("enemy", 16, cause, 1, 0, 0);
      // A burn lasts longer than a gust, so it starts to fade later.
      const back = cause === "fire" ? 66 : 44;
      let last = Infinity;
      for (let i = 0; i < 200; i++) {
        state.step(1 / 60, cause === "fire" && i < 16 ? "fire" : null, false, i < back, () => {});
        film.update(state, true);
        if (i < back - 8) continue;
        let glow = 0;
        if (film.params.x) for (let k = 3; k < film.data.length; k += 4) glow += film.data[k]!;
        expect(glow).toBeLessThanOrEqual(last * 1.05);
        last = glow;
      }
      expect(last).toBe(0);
    }
    film.texture.dispose();
  });

  const causes = ["fire", "ice", "toxin", "goblin", "imp", "ghost", "white-eyed-shadow", "spikes"];
  test.each([...causes, "spider"].flatMap((cause) => [0, 1].map((half) => [cause, half] as const)))(
    "%s and any other effect outlive a change of motion without a trace (%i)",
    (first, half) => {
      const film = new HurtFilm();
      const { width, height } = film.texture.image;
      const floor = (cause: string) => ["fire", "ice", "toxin"].includes(cause);
      for (const [n, second] of [...causes, "spider"].entries()) {
        if (n % 2 !== half) continue;
        const state = new HurtState();
        const hz = 144;
        // Seconds: the mode turns, the other effect starts, the mode turns back.
        const turn = [0.28, 0.35, 0.45][n % 3]!;
        const start = turn + [0, 0.05, 0.12][Math.floor(n / 3)]!;
        const back = start + [0.2, 0.1][n % 2]!;
        const at = (seconds: number) => Math.round(seconds * hz);
        const hit = (cause: string, side: number) =>
          state.hit(
            cause === "spikes" ? cause : "enemy",
            10,
            cause === "spikes" ? null : cause,
            side,
            0,
            0,
          );
        let before = new Uint8Array(width * height);
        let sum = 0;
        // Steps are measured against at least one percent of the glass.
        let peak = 0.01 * 255 * width * height;
        let paints = 0;
        const end = at(back) + 12;
        for (let i = 0; i < end; i++) {
          if (i === 0 && !floor(first)) hit(first, -1);
          if (i === at(start) && !floor(second)) hit(second, 1);
          // Over a floor that burns or freezes the blow comes later.
          if (i === at(start + 0.05) && floor(second) && !floor(first)) hit(first, 1);
          const cause = i < at(0.25) ? first : i >= at(start) ? second : "";
          const reduced = (i >= at(turn) && i < at(back)) !== (n % 2 === 0);
          const kind = floor(cause) ? (cause as "fire" | "ice" | "toxin") : null;
          state.step(1 / hz, kind, false, reduced, () => {});
          const version = film.texture.version;
          film.update(state, true);
          if (film.texture.version === version) continue;
          paints++;
          const now = new Uint8Array(width * height);
          let total = 0;
          let lit = 0;
          for (let k = 0; k < now.length; k++) {
            total += now[k] = film.data[4 * k + 3]!;
            if (k % width < width * 0.4 && now[k]! > before[k]! + 3) lit++;
          }
          peak = Math.max(peak, total);
          // What left a side stays away unless struck again. Floors and spikes reach both.
          if (i >= at(turn) && !floor(second) && second !== "spikes")
            expect([second, i, lit]).toEqual([second, i, 0]);
          if (i === at(turn) || i === at(back))
            expect(Math.abs(total - sum) / peak).toBeLessThan(0.12);
          // A cause that lasts never dims while the glass passes from one mode to the other.
          if (kind && i > at(turn)) expect((sum - total) / peak).toBeLessThan(0.12);
          before = now;
          sum = total;
        }
        // Once per sixtieth, plus the blows and the changes of motion.
        expect(paints).toBeLessThanOrEqual((end / hz) * 60 + 5);
      }
      film.texture.dispose();
    },
  );

  test.each(causes.map((cause, n) => [cause, n] as const))(
    "%s parts around the hearts and the notices and keeps the rest of its paint",
    (cause, n) => {
      const hearts = [0.05, 0.88, 0.22, 0.94] as const;
      const notice = [0.8, 0.8, 0.96, 0.93] as const;
      const aspect = [16 / 9, 21 / 9, 390 / 844][n % 3]!;
      const film = new HurtFilm();
      const bare = new HurtFilm();
      const state = new HurtState();
      const floor = n < 3 ? (cause as "fire" | "ice" | "toxin") : null;
      film.seatLife(hearts);
      let hidden = 0;
      for (let i = 0; i < 28; i++) {
        if (!floor && i % 5 === 0 && i < 20) {
          const [x, z] = [
            [-0.7, 1],
            [0, -1],
            [-1, -0.7],
            [0.8, 1],
          ][i / 5]!;
          state.hit(
            cause === "spikes" ? cause : "enemy",
            20,
            cause === "spikes" ? null : cause,
            x!,
            z!,
            0,
          );
        }
        // The notice arrives in the middle of the effect.
        if (i === 8) film.seats = [notice];
        state.step(1 / 60, floor, true, false, () => {});
        film.update(state, true, aspect);
        bare.update(state, true, aspect);
        const { width, height } = film.texture.image;
        for (const [seat, from] of [
          [hearts, 0],
          [notice, 8],
        ] as const) {
          if (i < from) continue;
          for (let y = Math.floor(seat[1] * height); y < seat[3] * height; y++)
            for (let x = Math.floor(seat[0] * width); x < seat[2] * width; x++) {
              const k = 4 * (y * width + x) + 3;
              if (film.data[k]!) throw new Error(`${cause} covers ${x},${y} at ${i}`);
              if (bare.data[k]! > 60) hidden++;
            }
        }
        // Away from the instruments nothing changes. The upper half holds none.
        const half = 4 * width * (height / 2);
        expect(Buffer.compare(film.data.subarray(0, half), bare.data.subarray(0, half))).toBe(0);
      }
      if (cause !== "toxin") expect(hidden).toBeGreaterThan(0);
      film.seatLife(null);
      expect(film.life.z).toBeLessThan(0);
      film.texture.dispose();
      bare.texture.dispose();
    },
  );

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
    // A second attacker across the corridor must not erase the first bearing.
    state.hit("enemy", 9, "imp", 1, 0, 0);
    state.step(0.08, null, false, false, () => {});
    film.update(state, true, 21 / 9);
    let oldSide = 0,
      newSide = 0,
      center = 0;
    for (let i = 0; i < width * height; i++) {
      if (!film.data[i * 4 + 3]) continue;
      if (i % width < width * 0.4) oldSide++;
      else if (i % width > width * 0.6) newSide++;
      else center++;
    }
    expect(oldSide).toBeGreaterThan(0);
    expect(newSide).toBeGreaterThan(0);
    expect(center).toBe(0);
    expect(state.kick).toBeGreaterThan(0);
    state.step(1.5, null, false, false, () => {});
    film.update(state, true);
    expect(state.kick).toBe(0);
    expect(state.visible).toBe(false);
    film.texture.dispose();

    const src = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const view = await Bun.file(new URL("../src/player/PlayView.ts", import.meta.url)).text();
    expect(src).toContain("FEEL.trauma.hurt");
    expect(view).toContain("decayHitTrauma");
    expect(view).toContain("hitTrauma: active ? this.hitTrauma : 0");
  });
});
