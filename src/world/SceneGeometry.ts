import * as THREE from "three";

// Keep the static vertex buffers in place. Only the compact index list changes
// when the viewer enters a different cluster of cells.
export class SceneGeometry {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  private readonly ranges: { x: number; z: number; start: number; end: number }[] = [];
  private readonly point = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  endCell(x: number, z: number) {
    const start = this.ranges.at(-1)?.end ?? 0;
    if (start < this.indices.length) this.ranges.push({ x, z, start, end: this.indices.length });
  }

  append(g: THREE.BufferGeometry, matrix: THREE.Matrix4, color: number, slot?: number) {
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      uv = g.getAttribute("uv");
    const offset = this.positions.length / 3,
      tint = this.tint.setHex(color);
    const normal = new THREE.Matrix3().getNormalMatrix(matrix);
    const box = g.boundingBox!;
    for (let i = 0; i < p.count; i++) {
      const v = this.point.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      this.normals.push(v.x, v.y, v.z);
      if (slot === undefined) this.uvs.push(uv.getX(i), uv.getY(i));
      else
        this.uvs.push(
          ((slot % 8) + 0.01 + 0.98 * uv.getX(i)) / 8,
          1 - (Math.floor(slot / 8) + 0.99 - 0.98 * uv.getY(i)) / 7,
        );
      const gain =
        slot === undefined
          ? 0.59 + 0.41 * Math.min(1, (p.getY(i) / Math.max(0.01, box.max.y)) * 2)
          : 1;
      this.colors.push(tint.r * gain, tint.g * gain, tint.b * gain);
    }
    const index = g.index!;
    for (let i = 0; i < index.count; i++) this.indices.push(offset + index.getX(i));
  }

  build(material: THREE.Material, name: string) {
    if (!this.indices.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    const index = g.index!;
    index.setUsage(THREE.DynamicDrawUsage);
    const all = index.array.slice(),
      ranges = this.ranges;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.userData.warmupVariant = name;
    return {
      mesh,
      around(x: number, z: number) {
        let count = 0;
        for (const r of ranges) {
          if ((r.x - x) ** 2 + (r.z - z) ** 2 > 17 ** 2) continue;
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
