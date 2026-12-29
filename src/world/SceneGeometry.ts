import { floorDrift } from "./FloorWear";
import type { DungeonMoodId } from "../systems/DungeonMood";
import * as THREE from "three";

// Fixed pages keep appending a piece bounded even in the largest vaults.
// A page ends between pieces. Indices are global across all pages.
class VertexPage {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colors: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly referenced: Uint8Array;
  used = 0;
  count = 0;

  constructor(
    readonly capacity: number,
    indices: number,
    channels: number,
  ) {
    this.positions = new Float32Array(capacity * 3);
    this.normals = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * channels);
    this.uvs = new Float32Array(capacity * 2);
    this.indices = new Uint32Array(indices);
    this.referenced = new Uint8Array(capacity);
  }
}

// Keep the static vertex buffers in place. Only the compact index list changes
// when the viewer enters a different cluster of cells.
export class SceneGeometry {
  private readonly pages: VertexPage[] = [];
  private vertexCount = 0;
  private indexCount = 0;
  private readonly surfaceUVs: number[] = [];
  private readonly ranges: { start: number; end: number; box: THREE.Box3 }[] = [];
  private bounds = new THREE.Box3();
  readonly extent = new THREE.Box3();
  private readonly normalMatrix = new THREE.Matrix3();
  finishSurface?: (geometry: THREE.BufferGeometry, start: number, end: number) => void;
  private readonly point = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  endCell(_x: number, _z: number) {
    const start = this.ranges.at(-1)?.end ?? 0;
    if (start === this.indexCount) return;
    this.ranges.push({ start, end: this.indexCount, box: this.bounds });
    this.bounds = new THREE.Box3();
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
    const offset = this.vertexCount;
    const index = g.index;
    const count = index?.count ?? p.count;
    const channels = slot === undefined ? 3 : 4;
    let page = this.pages.at(-1);
    if (!page || page.used + p.count > page.capacity || page.count + count > page.indices.length) {
      page = new VertexPage(Math.max(8192, p.count), Math.max(16384, count), channels);
      this.pages.push(page);
    }
    const { positions, normals, uvs, colors, referenced } = page;
    // Each vertex occupies a fresh slot in this page. Mark the ones the draw
    // uses so shared corners only expand the cell bounds once.
    if (index) {
      for (let i = 0; i < count; i++) {
        const local = index.array[i]!;
        page.indices[page.count++] = offset + local;
        referenced[page.used + local] = 1;
      }
    } else {
      for (let i = 0; i < count; i++) page.indices[page.count++] = offset + i;
    }
    let xyz = page.used * 3,
      st = page.used * 2,
      rgb = page.used * channels;
    const tint = this.tint.setHex(color).multiplyScalar(g.userData.bounce ?? 1);
    const normal = this.normalMatrix.getNormalMatrix(matrix);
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
      // Keep Three's general Vector3 array helpers out of this hot loop.
      // Culling and sorting need exactly the rounded positions sent to GL.
      v.set(Math.fround(v.x), Math.fround(v.y), Math.fround(v.z));
      positions[xyz] = v.x;
      positions[xyz + 1] = v.y;
      positions[xyz + 2] = v.z;
      if (!index || referenced[page.used + i]) this.bounds.expandByPoint(v);
      else this.extent.expandByPoint(v);
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      normals[xyz] = v.x;
      normals[xyz + 1] = v.y;
      normals[xyz + 2] = v.z;
      xyz += 3;
      const u = uv.getX(i),
        t = uv.getY(i);
      if (slot === undefined) {
        uvs[st++] = u;
        uvs[st++] = t;
      } else {
        uvs[st++] = ((slot % 8) + 0.01 + 0.98 * (crop ? crop.x + u * 0.43 : u)) / 8;
        uvs[st++] = 1 - (Math.floor(slot / 8) + 0.99 - 0.98 * (crop ? crop.y + t * 0.43 : t)) / 7;
      }
      const gain =
        slot === undefined
          ? 0.59 + 0.41 * Math.min(1, (p.getY(i) / Math.max(0.01, box.max.y)) * 2)
          : slot < 54
            ? 0.74 + 0.24 * Math.sin(matrix.elements[12]! + i * 4.3)
            : 1;
      colors[rgb++] = tint.r * gain;
      colors[rgb++] = tint.g * gain;
      colors[rgb++] = tint.b * gain;
      if (slot !== undefined) {
        const edge = Math.min(u, t, 1 - u, 1 - t);
        colors[rgb++] =
          slot >= 54
            ? 1
            : THREE.MathUtils.smoothstep(
                edge,
                0,
                0.22 + 0.09 * Math.sin(i * 7 + matrix.elements[14]!),
              );
      }
    }
    // The full extent also includes vertices omitted from the draw.
    this.extent.union(this.bounds);
    page.used += p.count;
    this.vertexCount += p.count;
    this.indexCount += count;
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

  *build(material: THREE.Material, name: string) {
    if (!this.indexCount) return;
    const g = new THREE.BufferGeometry();
    const channels = this.surfaceUVs.length ? 4 : 3;
    const positions = new Float32Array(this.vertexCount * 3);
    const normals = new Float32Array(this.vertexCount * 3);
    const colors = new Float32Array(this.vertexCount * channels);
    const uvs = new Float32Array(this.vertexCount * 2);
    const Index = this.vertexCount > 65535 ? Uint32Array : Uint16Array;
    const all = new Index(this.indexCount);
    const visible = new Index(this.indexCount);
    let vertex = 0,
      count = 0;
    for (const page of this.pages) {
      const { used } = page;
      positions.set(page.positions.subarray(0, used * 3), vertex * 3);
      normals.set(page.normals.subarray(0, used * 3), vertex * 3);
      colors.set(page.colors.subarray(0, used * channels), vertex * channels);
      uvs.set(page.uvs.subarray(0, used * 2), vertex * 2);
      const indices = page.indices.subarray(0, page.count);
      all.set(indices, count);
      visible.set(indices, count);
      count += page.count;
      vertex += used;
      yield;
    }
    this.pages.length = 0;
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colors, channels));
    if (this.surfaceUVs.length)
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.surfaceUVs, 2));
    g.setAttribute(this.surfaceUVs.length ? "uv1" : "uv", new THREE.BufferAttribute(uvs, 2));
    const index = new THREE.BufferAttribute(visible, 1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(index);
    const ranges = this.ranges;
    const mesh = new THREE.Mesh(g, material);
    const active: THREE.Box3[] = [];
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
          // A long arch can reach well past its cell. Keep the nearest edge
          // resident through the next 3 m of movement beyond the 16.5 m veil.
          const dx = Math.max(r.box.min.x - x, 0, x - r.box.max.x);
          const dz = Math.max(r.box.min.z - z, 0, z - r.box.max.z);
          if (dx * dx + dz * dz > 20 ** 2) continue;
          active.push(r.box);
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
