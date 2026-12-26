import * as T from "three";
import type { KeyId } from "../ui/copy";
import { Forge } from "./KeyForge";
import { response } from "./PowerReactions";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import { iris } from "./KeyRelics";

const ease = T.MathUtils.smoothstep;

// Only the two moving halves need separate draws. All pieces share the
// already visible key's material so the hit needs no new shader program.
export function keyBurst(id: KeyId, m: T.MeshStandardMaterial) {
  const root = new T.Group();
  root.visible = false;
  root.rotation.order = "YXZ";
  const parts = [-1, 1].map((s) => {
    const f = new Forge();
    switch (id) {
      case "bone":
        for (let i = 0; i < 5; i++) {
          const y = i * 8,
            r = 25 + 7 * Math.sin(0.8 * i);
          f.curve(
            "bone",
            [
              [s * 2, y, -14],
              [s * r * 0.76, y + 2, -10],
              [s * r, y, 1],
              [s * r * 0.79, y - 2, 11],
              [s * r * 0.48, y - 6, 16],
            ],
            1.75,
            12,
          );
          f.rod("edge", [s * r * 0.48, y - 6, 16], [s * r * 0.052, y - 4, 18], 1.8, 0);
          f.rod("bone", [s * 2, y, -14], [s * 2, y + 2, -14], 2.5, 1.8);
        }
        break;
      case "iron":
        for (let j = 0; j < 8; j++) {
          const a = (((j + 0.5) * Math.PI) / 8) * s;
          f.bar("iron", Math.sin(a) * 16, Math.cos(a) * 16, 7, 6, 5, 0, -a);
          f.bar("fire", Math.sin(a) * 16, Math.cos(a) * 16, 2, 1, 1, 3, -a);
        }
        f.bar("iron", s * 5, 0, 9, 26, 4);
        if (s > 0) {
          f.bar("wire", 0, 6, 17, 4, 2, 4);
          f.bar("iron", 0, 6, 15, 2.5, 2, 5);
        }
        f.bar("black", s * 1.5, -3, 2.6, 11, 1, 2);
        f.rod("bronze", [s * 6, 0, 2], [s * 6, 0, 5], 2, 1);
        break;
      case "eye":
        if (s < 0) iris(f);
        else {
          f.oval("black", 0, 0, -4, 28, 11, 4, 16);
          f.rod("black", [-27, 0, 1], [27, 0, 1], 1.18);
          for (const sign of [-1, 1]) {
            f.curve(
              "bronze",
              [
                [-32, 0, 0],
                [-14, sign * 10, 0],
                [0, sign * 12, 0],
                [14, sign * 10, 0],
                [32, 0, 0],
              ],
              2.6,
              16,
            );
            for (let j = -4; j <= 4; j++) {
              const h = sign * (13 - j * j * 0.55);
              f.rod("gold", [j * 6, h, 0], [j * 7.5, h * 1.65, 0], 2, 0, 4);
            }
          }
        }
        break;
      case "crown":
        for (let j = 0; j < 5; j++) {
          const x = s * (7 + j * 5),
            h = 41 + j * 2,
            z = -24 + j * 6;
          if (j > 0) {
            f.rod("gold", [x - 5 * s, h - 11, z - 6], [x, h - 9, z], 1.13);
            f.rod("leaf", [x - 5 * s, h - 16, z - 6], [x, h - 14, z], 1.48);
          }
          f.rod("leaf", [x, -18, z], [x, h, z], 3.3, 1.45, 6);
          f.rod("fire", [x, 0, z + 2], [x, h, z + 2], 1, 0.51, 4);
          f.rod("gold", [x, h - 6, z], [x, h + 7, z], 4.5, 0, 4);
          f.add(new T.OctahedronGeometry(3).translate(x, h - 7, z + 3), "fire");
        }
    }
    const part = f.mesh(m);
    root.add(part);
    return part;
  });
  // Resting poses are also used to reconstruct a collected key on resume.
  const size = id === "bone" ? 0.015 : id === "iron" ? 0.022 : id === "eye" ? 0.0165 : 0.019;
  root.scale.setScalar(size);
  const watchers: EnemyPresentationActor[] = [];
  let seen = 0;
  let armed = false,
    blink = -1;
  function eyelid(open: number) {
    parts[0].visible = open > 0.02;
    parts[0].scale.y = Math.max(0.01, open);
    parts[1].scale.y = 0.19 + 0.81 * open;
  }
  function pass(dx: number, dz: number, height: number, delta: number, reduced: boolean) {
    const distance = Math.hypot(dx, dz);
    if (reduced || distance > 3.6) {
      armed = !reduced;
      if (blink >= 0) {
        eyelid(0);
        root.rotation.x = -Math.PI * 0.5;
      }
      blink = -1;
    } else if (armed && distance < 2.45) {
      blink = 0;
      armed = false;
    }
    if (blink >= 0) {
      blink += delta;
      const open = ease(blink, 0, 0.12) * (1 - ease(blink, 0.24, 0.49));
      root.rotation.y = Math.atan2(dx, dz);
      root.rotation.x = T.MathUtils.lerp(
        -Math.PI * 0.5,
        -Math.atan2(height - root.position.y, distance),
        open,
      );
      eyelid(0.72 * open);
      if (blink >= 0.49) blink = -1;
    }
  }
  function play(
    t: number,
    yaw: number,
    reduce: boolean,
    targets: readonly EnemyPresentationActor[],
    origin: T.Vector3Like,
    distance = 0,
    height = 1.54,
  ) {
    const rise = ease(t, 0.04, 0.24),
      fall = ease(t, 0.67, 1.52);
    const motion = reduce ? 0 : 1;
    const lift = rise * (1 - fall) * motion;
    root.visible = t > 0.04;
    root.rotation.set(0, yaw, 0);
    root.position.set(0, 0.532, 0);
    switch (id) {
      case "bone":
        for (const [i, part] of parts.entries()) {
          const s = i ? 1 : -1;
          const drop = ease(t, 0.63 + 0.09 * i, 1.19 + 0.1 * i);
          const rebound = Math.sin(Math.PI * ease(t, 1.19 + 0.1 * i, 1.4 + 0.1 * i));
          const flat = reduce ? 1 : drop;
          part.position.set(
            s * (1 + flat * 2),
            10 + lift * 12 + motion * (rebound * 4 - 14 * (1 - rise)),
            -12,
          );
          part.scale.z = 1 - 0.53 * flat;
          part.rotation.set(
            (1.49 + 0.1 * i) * flat,
            s * (1 - ease(t, 0.17, 0.37)) * 0.91 * motion,
            -s * (1 - ease(t, 0.16, 0.36)) * 0.32 * motion,
            "YXZ",
          );
        }
        break;
      case "iron": {
        const catchBolt = ease(t, 0.69, 0.79);
        root.rotation.z = -Math.PI * 0.5 * (reduce ? 1 : ease(t, 0.46, 0.67));
        root.rotation.x = -Math.PI * 0.5 * (reduce ? 1 : ease(t, 0.79, 1.27));
        root.position.y += size * (3 + lift * 26);
        for (const [i, part] of parts.entries()) {
          const gap = 17 * (1 - ease(t, 0.3, 0.454)) + (1 - catchBolt) * 1.8;
          part.position.set((i ? 1 : -1) * gap * motion, 0, -10 * lift);
        }
        break;
      }
      case "eye": {
        const open = ease(t, 0.18, 0.25) * (1 - ease(t, 0.92, 1.31));
        root.visible = t > 0.15;
        root.position.y += 0.054 + 0.56 * lift;
        const facing = -Math.atan2(height - root.position.y, distance);
        root.rotation.x = T.MathUtils.lerp(facing, -Math.PI * 0.5, ease(t, 1.1, 1.53));
        parts[0].position.x = 0;
        eyelid(open);
        armed = false;
        blink = -1;

        if (t < 0.26 || t >= 1.1) {
          watchers.length = seen = 0;
        } else if (!reduce) {
          if (!watchers.length) {
            for (const actor of targets) if (!actor.defeated) watchers.push(actor);
            const range = (a: EnemyPresentationActor) =>
              (a.position.x - origin.x) ** 2 + (a.position.z - origin.z) ** 2;
            watchers.sort((a, b) => range(a) - range(b));
          }
          // Give the nearest four a readable pause. Sweep any remaining
          // seats in order, including those passed between rendered frames.
          const close = Math.min(4, watchers.length);
          const index =
            t < 0.88
              ? Math.floor(((t - 0.26) / 0.62) * close)
              : close + Math.floor(((t - 0.88) / 0.22) * (watchers.length - close));
          while (seen <= index && seen < watchers.length) response(watchers[seen++]).glint = 0.145;
        }
        break;
      }
      case "crown":
        for (const [i, part] of parts.entries()) {
          part.position.y =
            -44 + (reduce ? 0 : rise * 57 * (1 - ease(t, 0.67 + i * 0.08, 1.41 + i * 0.08)));
          part.rotation.z = (i ? -1 : 1) * 0.14 * lift;
        }
    }
  }
  return { root, play, pass };
}
