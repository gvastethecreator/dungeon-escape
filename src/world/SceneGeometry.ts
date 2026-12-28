import { floorDrift } from "./FloorWear";
import type { DungeonMoodId } from "../systems/DungeonMood";
import * as THREE from "three";

// Keep the static vertex buffers in place. Only the compact index list changes
// when the viewer enters a different cluster of cells.
export class SceneGeometry {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];
  private readonly surfaceUVs: number[] = [];
  private readonly indices: number[] = [];
  private readonly ranges: { x: number; z: number; start: number; end: number }[] = [];
  private readonly point = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  endCell(x: number, z: number) {
    const start = this.ranges.at(-1)?.end ?? 0;
    if (start < this.indices.length) this.ranges.push({ x, z, start, end: this.indices.length });
  }

  append(
    g: THREE.BufferGeometry,
    matrix: THREE.Matrix4,
    color: number,
    slot?: number,
    crop?: THREE.Vector2,
  ) {
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      uv = g.getAttribute("uv");
    const offset = this.positions.length / 3,
      tint = this.tint.setHex(color);
    const normal = new THREE.Matrix3().getNormalMatrix(matrix);
    const box = g.boundingBox!;
    for (let i = 0; i < p.count; i++) {
      const v = this.point.fromBufferAttribute(p, i).applyMatrix4(matrix);
      if (slot !== undefined) {
        this.surfaceUVs.push(v.x, v.z);
        if (slot < 54) {
          // Feather the edge into the floor, lifting only the denser centre.
          const u = uv.getX(i),
            t = uv.getY(i);
          const grain = Math.sin(v.x * 31 + v.z * 43);
          v.y +=
            0.004 * grain - 0.016 * Math.pow(Math.max(Math.abs(2 * u - 1), Math.abs(2 * t - 1)), 4);
        }
      }
      this.positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      this.normals.push(v.x, v.y, v.z);
      if (slot === undefined) this.uvs.push(uv.getX(i), uv.getY(i));
      else
        this.uvs.push(
          ((slot % 8) + 0.01 + 0.98 * (crop ? crop.x + uv.getX(i) * 0.43 : uv.getX(i))) / 8,
          1 -
            (Math.floor(slot / 8) +
              0.99 -
              0.98 * (crop ? crop.y + uv.getY(i) * 0.43 : uv.getY(i))) /
              7,
        );
      const gain =
        slot === undefined
          ? 0.59 + 0.41 * Math.min(1, (p.getY(i) / Math.max(0.01, box.max.y)) * 2)
          : slot < 54
            ? 0.74 + 0.24 * Math.sin(matrix.elements[12]! + i * 4.3)
            : 1;
      this.colors.push(tint.r * gain, tint.g * gain, tint.b * gain);
      if (slot !== undefined) {
        const u = uv.getX(i),
          t = uv.getY(i);
        const edge = Math.min(u, t, 1 - u, 1 - t);
        this.colors.push(
          slot >= 54
            ? 1
            : THREE.MathUtils.smoothstep(
                edge,
                0,
                0.22 + 0.09 * Math.sin(i * 7 + matrix.elements[14]!),
              ),
        );
      }
    }
    const index = g.index;
    for (let i = 0; i < (index?.count ?? p.count); i++)
      this.indices.push(offset + (index ? index.getX(i) : i));
  }

  protected floorUVs(
    width: number,
    height: number,
    tile: number,
    scale: number,
    mood: DungeonMoodId,
  ) {
    // Adjacent stamps share course endpoints. Evaluate the two sine waves
    // once per row instead of four times per vertex during scene commit.
    const courses: number[] = [];
    const sample = (row: number) => (courses[row + height] ??= floorDrift(mood, row));
    const drift = (value: number) => {
      const start = Math.floor(value);
      return THREE.MathUtils.lerp(sample(start), sample(start + 1), value - start);
    };
    for (let i = 0; i < this.surfaceUVs.length; i += 2) {
      const u = this.surfaceUVs[i]! / tile + width / 2;
      const v = 1 - this.surfaceUVs[i + 1]! / tile - height / 2;
      this.surfaceUVs[i] = (u + drift(v)) * scale;
      this.surfaceUVs[i + 1] = (v + drift(u)) * scale;
    }
  }

  build(material: THREE.Material, name: string) {
    if (!this.indices.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(this.colors, this.surfaceUVs.length ? 4 : 3),
    );
    if (this.surfaceUVs.length)
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.surfaceUVs, 2));
    g.setAttribute(
      this.surfaceUVs.length ? "uv1" : "uv",
      new THREE.Float32BufferAttribute(this.uvs, 2),
    );
    g.setIndex(this.indices);
    const index = g.index!;
    index.setUsage(THREE.DynamicDrawUsage);
    const all = index.array.slice(),
      ranges = this.ranges;
    const mesh = new THREE.Mesh(g, material);
    const active: THREE.Box3[] = [];
    const bounds = ranges.map(({ start, end }) => {
      const box = new THREE.Box3();
      const positions = g.getAttribute("position");
      const point = new THREE.Vector3();
      for (let i = start; i < end; i++)
        box.expandByPoint(point.fromBufferAttribute(positions, all[i]!));
      return box;
    });
    mesh.userData.roomBounds = active;
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.userData.warmupVariant = name;
    return {
      mesh,
      around(x: number, z: number) {
        let count = 0;
        active.length = 0;
        for (let i = 0; i < ranges.length; i++) {
          const r = ranges[i]!;
          if ((r.x - x) ** 2 + (r.z - z) ** 2 > 17 ** 2) continue;
          active.push(bounds[i]!);
          index.array.set(all.subarray(r.start, r.end), count);
          count += r.end - r.start;
        }
        g.setDrawRange(0, count);
        if (count) {
          index.clearUpdateRanges();
          index.addUpdateRange(0, count);
          index.needsUpdate = true;
        }
      },
    };
  }
}
