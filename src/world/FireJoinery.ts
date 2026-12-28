import {
  CylinderGeometry,
  LatheGeometry,
  Matrix4,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SceneGeometry } from "./SceneGeometry";

// Pixel centres on the original 256 px flue plate. Wrap each body around
// its own bore, sampling the dark interior of that pipe inside the rolled lip.
export function ceramicFlues(size: number) {
  const scale = size / 256;
  const parts = [];
  for (const [cx, top, r] of [
    [66, 37, 22],
    [114, 57, 21],
    [154, 81, 18],
    [195, 120, 18],
  ] as const) {
    const profile = [
      [0, 226, 222],
      [r - 2, 226, 222],
      [r, 222, 220],
      [r, 213, 210],
      [r + 2, 211, 207],
      [r + 2, 195, 197],
      [r, 193, 193],
      [r, top + 9, top + 13],
      [r + 1, top + 6, top + 11],
      [r, top, top + 8],
      [r - 3, top - 2, top + 6],
      [r - 5, top, top],
      [r - 5, top + 17, top],
      [0, top + 23, top],
    ] as const;
    const g = new LatheGeometry(
      profile.map(([a, b]) => new Vector2(a * scale, (128 - b) * scale)),
      16,
    );
    const p = g.getAttribute("position"),
      uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const [, , row] = profile[i % profile.length]!;
      const width = row === top ? 0.24 : 0.78;
      uv.setXY(i, (cx + (p.getX(i) / scale) * width) / 256, 1 - row / 256);
    }
    g.translate((cx - 128) * scale, 0, (r - 5) * scale);
    parts.push(g);
  }
  const result = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return result;
}

// SceneGeometry shades each model from its foot upwards. Centre-origin
// metalwork would otherwise bake negative colours into the lower half.
// Restore the original pivot in the placement so the sockets stay put.
export function footOffset(g: BufferGeometry) {
  g.computeBoundingBox();
  const min = g.boundingBox!.min.y;
  g.translate(0, -min, 0);
  return new Matrix4().makeTranslation(0, min, 0);
}

// One culled batch of dressed oak in Ash, wrought iron in Molten.
export class FireJoinery extends SceneGeometry {
  hot?: SceneGeometry;

  // Narrow gaps between the dark iron ribs expose the orange refractory
  // lining. Build it on the same radii as the outer shell, visible from below.
  private lining(
    frame: Matrix4,
    pose: Matrix4,
    lower: number,
    upper: number,
    from: number,
    to: number,
    tint: number,
    ribs: number,
  ) {
    this.hot ??= new SceneGeometry();
    const step = (2 * Math.PI) / ribs;
    const matrix = frame.clone().multiply(pose);
    for (let i = 0; i < ribs; i++) {
      const arc = new LatheGeometry(
        [new Vector2(lower, from), new Vector2(upper, to)],
        4,
        step * i,
        step * (0.63 + 0.09 * Math.sin(i * 3.7)),
      );
      this.hot.append(arc, matrix.clone().multiply(footOffset(arc)), i % 3 === 2 ? 0xb9370c : tint);
      arc.dispose();
    }
  }

  override endCell(x: number, z: number) {
    super.endCell(x, z);
    this.hot?.endCell(x, z);
  }
  beam(
    frame: Matrix4,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    z: number,
    thickness: number,
    tint: number,
    snapped = false,
  ) {
    const length = Math.hypot(bx - ax, by - ay);
    const g = new RoundedBoxGeometry(length, thickness, thickness * 0.86, 1, thickness * 0.105);
    const p = g.getAttribute("position"),
      uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        v = p.getZ(i);
      const grain = Math.sin(y * 51 + 3 * v) * Math.cos(29 * v + ax);
      const end = snapped && x > 0 ? thickness * (0.46 * grain + (y / thickness) * 0.33) : 0;
      p.setX(i, x + end);
      // Maintain the grain density across short braces and long rafters.
      if (Math.abs(g.getAttribute("normal").getX(i)) < 0.98)
        uv.setXY(i, (v + y) * 1.7, (x + end) * 0.62);
    }
    if (snapped) g.computeVertexNormals();
    const pose = new Matrix4().makeRotationZ(Math.atan2(by - ay, bx - ax));
    pose.setPosition((ax + bx) / 2, (ay + by) / 2, z);
    this.fit(frame, g, pose, tint);
    if (!snapped || thickness < 0.18) return;
    const base = frame.clone().multiply(pose);
    const t = thickness;
    // A scorched strap still grips the long fibres behind the split.
    const x = length / 2 - t * 1.32;
    const strap = new RoundedBoxGeometry(t * 0.4, t * 1.11, t * 0.97, 1, t * 0.07);
    this.fit(base, strap, new Matrix4().makeTranslation(x, 0, 0), 0x5a514b);
    for (const side of [-1, 1]) {
      const bolt = new CylinderGeometry(t * 0.105, t * 0.13, t * 0.09, 7);
      this.fit(
        base,
        bolt,
        new Matrix4().makeRotationX((side * Math.PI) / 2).setPosition(x, 0, side * t * 0.49),
        0xdec39d,
      );
    }
    // Give the broken end a ragged silhouette on both sides of the opening.
    for (let i = 0; i < 4; i++) {
      const offset = i / 3 - 0.5;
      const splinter = new CylinderGeometry(
        0,
        t * 0.135,
        t * (1.1 + 0.43 * Math.sin(i * 2 + ax)),
        5,
      );
      const pose = new Matrix4().makeRotationZ(-Math.PI / 2 + 0.42 * offset);
      pose.setPosition(length / 2, offset * t * 0.75, 0.22 * t * Math.cos(i * 4));
      this.fit(base, splinter, pose, i % 2 ? 0xad7443 : 0xb88555);
    }
  }

  // Turn the same rolled collar at each socket. World-space length controls
  // the repeat along the pipe so narrow passages do not squash the grain.
  pipe(frame: Matrix4, half: number, y: number, z: number, radius: number) {
    const socket = half - 0.24;
    const rings = [
      [-half - 0.1, 1.08],
      [-socket - 0.09, 1.08],
      [-socket - 0.072, 1.42],
      [-socket + 0.04, 1.42],
      [-socket + 0.07, 1],
      [-0.36, 1],
      [-0.33, 1.22],
      [-0.23, 1.22],
      [-0.2, 1],
    ];
    const profile = rings.concat(
      rings
        .slice()
        .reverse()
        .map(([u, r]) => [-u!, r!]),
    );
    const g = new LatheGeometry(
      profile.map(([u, r]) => new Vector2(radius * r!, u)),
      16,
    );
    const uv = g.getAttribute("uv"),
      p = g.getAttribute("position");
    for (let i = 0; i < uv.count; i++) uv.setY(i, p.getY(i) * 0.54);
    const pose = new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, y, z);
    if (radius > 0.2)
      this.lining(frame, pose, radius + 0.006, radius + 0.006, -0.19, 0.19, 0xff6f1a, 11);
    this.fit(frame, g, pose, 0xe4b690);
  }

  hood(frame: Matrix4, y: number, back: number, height: number) {
    const h = height - y;
    const profile = [
      [0, 0],
      [0.76, 0],
      [0.83, 0.06],
      [0.83, 0.16],
      [0.76, 0.19],
      [0.34, 0.74],
      [0.29, 0.77],
      [0.29, h - 0.19],
      [0.37, h - 0.16],
      [0.37, h + 0.04],
    ];
    const g = new LatheGeometry(
      profile.map(([r, v]) => new Vector2(r, v)),
      16,
    );
    this.fit(frame, g, new Matrix4().makeTranslation(0, y, back + 0.07), 0xd4a374);
  }

  // Seen from above at arm's length. The bowl, attachment eyes and
  // chain use the same wrapped iron as the high crucibles. Only exposed
  // seams below the clinker use the existing hot lining batch.
  lowCrucible(frame: Matrix4, rim: number, ceiling: number) {
    const at = frame.clone().multiply(new Matrix4().makeTranslation(0, rim, 0));
    const profile = [
      [0, -0.68],
      [0.28, -0.68],
      [0.39, -0.59],
      [0.55, -0.31],
      [0.615, -0.11],
      [0.63, -0.09],
      [0.63, -0.04],
      [0.585, -0.012],
      [0.542, -0.046],
      [0.49, -0.26],
      [0.39, -0.47],
      [0, -0.51],
    ];
    const shell = new LatheGeometry(
      profile.map(([r, h]) => new Vector2(r, h)),
      40,
    );
    const p = shell.getAttribute("position"),
      uv = shell.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const a = uv.getX(i) * Math.PI * 2;
      p.setY(i, p.getY(i) + 0.012 * Math.sin(3 * a) + 0.008 * Math.cos(11 * a));
      uv.setXY(i, uv.getX(i) * 3, p.getY(i) * 1.5);
    }
    shell.computeVertexNormals();
    this.fit(at, shell, new Matrix4(), 0xb99180);
    const band = new TorusGeometry(0.6, 0.048, 8, 40).rotateX(Math.PI / 2);
    this.fit(at, band, new Matrix4().makeTranslation(0, -0.04, 0), 0x655049);
    const lower = new TorusGeometry(0.483, 0.035, 7, 32).rotateX(Math.PI / 2);
    this.fit(at, lower, new Matrix4().makeTranslation(0, -0.415, 0), 0x88604e);
    this.hot ??= new SceneGeometry();
    for (let i = 0; i < 13; i++) {
      const a = (i * 2 * Math.PI) / 13;
      const slag = new LatheGeometry(
        [
          new Vector2(0.49, 0),
          new Vector2(0.26, 0.01 + 0.017 * Math.sin(i * 3)),
          new Vector2(0, 0.008),
        ],
        4,
        a,
        (Math.PI * 2) / 13,
      );
      this.hot.append(
        slag,
        at
          .clone()
          .multiply(new Matrix4().makeTranslation(0, -0.248, 0))
          .multiply(footOffset(slag)),
        [0xe4450c, 0xff9b19, 0xff530e, 0xffc149, 0xb02708][i % 5]!,
      );
      slag.dispose();
    }
    const link = new TorusGeometry(0.086, 0.024, 7, 14);
    const offset = footOffset(link);
    const count = Math.ceil((ceiling - rim) / 0.193);
    // Hang the bowl from opposite eyes along the aisle. This leaves
    // the player-facing rim clear even when turning to look into it.
    for (const angle of [0, Math.PI]) {
      const mount = at.clone().multiply(new Matrix4().makeRotationY(angle));
      const eye = new TorusGeometry(0.1, 0.042, 8, 16).rotateY(Math.PI / 2);
      this.fit(mount, eye, new Matrix4().makeTranslation(0, -0.037, 0.674), 0xbd7d51);
      for (let i = 0; i < count; i++) {
        const anchor = new Matrix4()
          .makeRotationY(i % 2 ? Math.PI / 2 : 0)
          .scale(new Vector3(0.82, 1.53, 1));
        anchor.setPosition(0, 0.019 + (i * (ceiling - rim)) / count, 0.719 + (0.16 * i) / count);
        this.append(link, anchor.premultiply(mount).multiply(offset), 0xe5bc95);
      }
    }
    link.dispose();
  }

  // A rolled lip, stepped iron belly and three alternating runs of chain.
  crucible(frame: Matrix4, y: number, ceiling: number) {
    const profile = [
      [0, -0.66],
      [0.26, -0.66],
      [0.32, -0.61],
      [0.33, -0.55],
      [0.48, -0.44],
      [0.61, -0.15],
      [0.67, -0.12],
      [0.69, -0.06],
      [0.67, 0],
      [0.56, 0],
      [0.53, -0.08],
      [0, -0.1],
    ];
    const cup = new LatheGeometry(
      profile.map(([r, h]) => new Vector2(r, h)),
      24,
    );
    const base = new Matrix4().makeTranslation(0, y, 0);
    this.lining(frame, base, 0.494, 0.602, -0.425, -0.185, 0xf86112, 19);
    this.lining(frame, base, 0.28, 0.35, -0.654, -0.54, 0xffac32, 12);
    this.fit(frame, cup, base, 0xcca481);
    const link = new TorusGeometry(0.086, 0.025, 5, 10);
    const linkFoot = footOffset(link);
    const anchor = new Matrix4();
    const count = Math.ceil((ceiling - y + 0.19) / 0.195);
    for (let k = 0; k < 3; k++) {
      const rail = frame.clone().multiply(new Matrix4().makeRotationY((k * Math.PI * 2) / 3));
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        anchor.makeRotationY(i % 2 ? 0 : Math.PI / 2).scale(new Vector3(0.86, 1.54, 1));
        anchor.setPosition(0, y - 0.07 + (ceiling - y + 0.05) * u, 0.61 + 0.19 * u);
        this.append(link, anchor.premultiply(rail).multiply(linkFoot), 0xe5c39e);
      }
    }
    link.dispose();
  }

  private fit(frame: Matrix4, g: BufferGeometry, pose: Matrix4, tint: number) {
    this.append(g, new Matrix4().multiplyMatrices(frame, pose).multiply(footOffset(g)), tint);
    g.dispose();
  }
}
