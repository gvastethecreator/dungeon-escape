import * as T from "three";
import type { KeyId } from "../ui/copy";
import { Forge } from "./KeyForge";
import { iris } from "./KeyRelics";

const ease = T.MathUtils.smoothstep;

export interface KeyTarget {
  position: T.Vector3Like;
  defeated: boolean;
}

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
          f.rod("wire", [s * 3, y, -14], [s * 3, y + 8, -14], 2.5, 1.8);
        }
        break;
      case "iron":
        for (let j = 0; j < 8; j++) {
          const a = (((j + 0.5) * Math.PI) / 8) * s;
          f.bar("iron", Math.sin(a) * 16, Math.cos(a) * 16, 7, 6, 5, 0, -a);
          f.bar("fire", Math.sin(a) * 16, Math.cos(a) * 16, 2, 1, 1, 3, -a);
        }
        f.bar("iron", s * 5, 0, 9, 26, 4);
        f.bar("black", s * 1.5, -3, 2.6, 11, 1, 2);
        f.rod("bronze", [s * 6, 0, 2], [s * 6, 0, 5], 2, 1);
        break;
      case "eye":
        if (s < 0) iris(f);
        else {
          f.oval("black", 0, 0, -4, 28, 11, 4, 16);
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
          const x = s * (12 + j * 6),
            h = 25 + j * 7,
            z = -27 + j * 7;
          if (j > 0) {
            f.rod("gold", [x - 6 * s, h - 16, z - 7], [x, h - 9, z], 1.13);
            f.rod("bronze", [x - 6 * s, h - 21, z - 7], [x, h - 14, z], 1.48);
          }
          f.rod("bronze", [x, -18, z], [x, h, z], 3.3, 1.45, 6);
          f.rod("fire", [x, 0, z + 2], [x, h, z + 2], 1, 0.51, 4);
          f.rod("gold", [x, h - 6, z], [x, h + 7, z], 4.5, 0, 4);
          f.add(new T.OctahedronGeometry(3).translate(x, h - 7, z + 3), "fire");
        }
    }
    const part = f.mesh(m);
    root.add(part);
    return part;
  });
  function play(
    t: number,
    yaw: number,
    reduce: boolean,
    targets: readonly KeyTarget[],
    origin: T.Vector3Like,
  ) {
    const rise = ease(t, 0.04, 0.24),
      fall = ease(t, 0.67, 1.52);
    const force = reduce ? 0.44 : 1;
    root.visible = t > 0.04 && t < 1.52;

    root.rotation.y = yaw;
    root.position.y = 0.53;
    const size = id === "bone" ? 0.019 : id === "eye" ? 0.021 : 0.024;
    root.scale.setScalar(size * (1 - fall) * force * rise);
    if (id === "iron") {
      root.rotation.z = -Math.PI * 0.5 * ease(t, 0.46, 0.67) * force;
      root.position.y += (29 - 27 * fall) * root.scale.x;
    } else if (id === "eye") {
      root.position.y += 0.63 * rise * (1 - fall);
      root.scale.y *= Math.max(0.01, ease(t, 0.4, 0.58) * (1 - ease(t, 0.82, 1.25)));
      root.visible = t > 0.4 && t < 1.25;
      const first = Math.floor(ease(t, 0.39, 1.12) * targets.length);
      let gaze = 0;
      if (!reduce)
        for (let j = 0; j < targets.length; j++) {
          const a = targets[(first + j) % targets.length];
          if (a.defeated) continue;
          gaze = Math.sin(Math.atan2(a.position.x - origin.x, a.position.z - origin.z) - yaw);
          break;
        }
      parts[0].position.x = 9 * gaze;
      return;
    }
    for (let i = 0; i < 2; i++) {
      const part = parts[i],
        s = i ? 1 : -1;
      switch (id) {
        case "bone":
          part.position.set(s, 6 + 11 * rise - 17 * fall, -9);
          part.rotation.y = s * (1 - ease(t, 0.17, 0.37)) * 0.91 * force;
          part.rotation.z = -s * (1 - ease(t, 0.16, 0.36)) * 0.32;
          break;
        case "iron":
          part.position.set(s * 17 * (1 - ease(t, 0.3, 0.454)), 0, -14);
          break;
        case "crown":
          part.position.y = -42 * (1 - rise) - 50 * fall;
          part.rotation.z = -s * (0.13 * rise + 0.17 * fall);
      }
    }
  }
  return { root, play };
}
