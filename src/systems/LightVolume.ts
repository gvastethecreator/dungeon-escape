import * as THREE from "three";
import type { DungeonMoodId } from "./DungeonMood";

export interface Emitter {
  x: number;
  y: number;
  z: number;
  opening: number;
  cast: number;
  radius: number;
  height: number;
  red: number;
  green: number;
  blue: number;
}

// Frustum cells, front to back. Store the accumulated in-scattering at
// each slice boundary, so the composite can stop at the actual pixel depth.
const width = 64,
  height = 36,
  layers = 24,
  plane = width * height * 4;
export class LightVolume {
  readonly data = new Uint8Array(plane * layers);
  readonly texture = new THREE.DataTexture(this.data, width, height * layers);
  readonly source = new THREE.Vector4();
  readonly lights: Emitter[] = [];
  private readonly pool: Emitter[] = [];
  private readonly field = new Float32Array(plane * layers);
  private readonly running = new Float32Array(plane);
  private readonly touched = new Uint16Array((plane / 4) * layers);
  private readonly ends = new Uint32Array(layers);
  private readonly point = new THREE.Vector3();
  private density = 1;
  fine = true;
  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.name = "Integrated room light";
    this.texture.needsUpdate = true;
  }
  begin(mood: DungeonMoodId) {
    this.lights.length = 0;
    this.density =
      mood === "sunken" || mood === "fungal"
        ? 1.28
        : mood === "molten" || mood === "ash"
          ? 0.84
          : 1;
  }
  add(
    p: THREE.Vector3Like,
    c: THREE.Color,
    gain: number,
    radius: number,
    cast: number,
    vertical = radius,
    y = p.y,
    opening = 0,
  ) {
    const light = (this.pool[this.lights.length] ??= {
      x: 0,
      y: 0,
      z: 0,
      red: 0,
      green: 0,
      blue: 0,
      radius: 0,
      height: 0,
      cast: 0,
      opening: 0,
    });
    light.x = p.x;
    light.y = y;
    light.z = p.z;
    light.opening = opening;
    light.cast = cast;
    light.radius = radius;
    light.height = vertical;
    const scale = (gain * this.density) / Math.max(0.25, c.r, c.g, c.b);
    light.red = c.r * scale;
    light.green = c.g * scale;
    light.blue = c.b * scale;
    this.lights.push(light);
  }
  integrate(camera: THREE.Camera) {
    const field = this.field,
      data = this.data;
    const fx = camera.projectionMatrix.elements[0]!,
      fy = camera.projectionMatrix.elements[5]!;
    const matrix = camera.matrixWorld.elements;
    const step = this.fine ? 1 : 2;
    const { touched, ends, running } = this;
    running.fill(0);
    for (let k = 1; k < layers; k++) ends[k] = (k * plane) / 4;
    let strongest = 0;
    this.source.set(0, 0, 0, 0);
    for (const l of this.lights) {
      const p = this.point.copy(l).applyMatrix4(camera.matrixWorldInverse);
      const distance = -p.z,
        r = l.radius,
        h = l.height;
      const bound = Math.max(r, h);
      if (
        distance + bound < 0.12 ||
        distance - bound > 16 ||
        Math.abs(p.x) * fx > distance + bound * 2
      )
        continue;
      // The strongest visible source supplies screen-space occlusion samples.
      const score =
        (l.cast / (1 + 0.04 * distance * distance)) *
        THREE.MathUtils.smoothstep(distance, 1, 1.9) *
        (1 -
          THREE.MathUtils.smoothstep(
            Math.max(Math.abs(p.x * fx), Math.abs(p.y * fy)) / Math.max(1, distance),
            0.76,
            1,
          ));
      if (
        distance > 1 &&
        score > strongest &&
        Math.abs(p.x * fx) < distance &&
        Math.abs(p.y * fy) < distance
      ) {
        strongest = score;
        this.source.set(
          0.5 + (0.5 * p.x * fx) / distance,
          0.5 + (0.5 * p.y * fy) / distance,
          distance,
          Math.min(1, score * 3.8),
        );
      }
      const inv = 1 / (r * r),
        anisotropy = 1 / (h * h) - inv;
      for (let k = 1; k < layers; k++) {
        const z = (k - 0.5) * 0.7;
        const dz = distance - z;
        if (Math.abs(dz) >= bound) continue;
        const sx = (2 * z) / (width * fx),
          sy = (2 * z) / (height * fy);
        const cx = width * 0.5 + p.x / sx,
          cy = height * 0.5 + p.y / sy;
        const x0 = Math.max(0, Math.floor((cx - r / sx) / step) * step),
          x1 = Math.min(width, Math.ceil(cx + r / sx));
        const y0 = Math.max(0, Math.floor((cy - bound / sy) / step) * step),
          y1 = Math.min(height, Math.ceil(cy + bound / sy));
        for (let j = y0; j < y1; j += step) {
          const dy = (j + step * 0.5 - cy) * sy;
          const altitude = dy * matrix[5]! + dz * matrix[9]!;
          for (let i = x0; i < x1; i += step) {
            const dx = (i + step * 0.5 - cx) * sx;
            const up = altitude + dx * matrix[1]!;
            let q = (dx * dx + dy * dy + dz * dz) * inv + up * up * anisotropy;
            if (l.opening) {
              // Diffuse sky through a finite aperture. Its footprint spreads
              // towards the floor, with a soft shoulder at the outer edge.
              const drop = Math.max(0, 4.4 - l.y - up);
              const radius = l.opening + 0.18 * drop;
              const axis = Math.max(0, dx * dx + dy * dy + dz * dz - up * up);
              q = axis / (radius * radius) + 0.065 * drop;
            }
            if (q >= 1) continue;
            const floor = Math.max(0, 1 - (l.y + up) * 0.72);
            const density =
              ((((1 - q) * (1 - q)) / (1 + q * (l.opening ? 1 : 5))) * (0.72 + 0.64 * floor)) /
              (1 + 0.006 * z * z);
            const off = k * plane + 4 * (j * width + i);
            // Alpha is unused in the staging field. Mark each cell once
            // even where the influence of multiple lamps overlaps.
            if (!field[off + 3]) {
              touched[ends[k]!++] = off - k * plane;
              field[off + 3] = 1;
            }
            field[off]! += density * l.red;
            field[off + 1]! += density * l.green;
            field[off + 2]! += density * l.blue;
          }
        }
      }
    }
    // Unlit cells inherit the previous slice exactly. Keep full precision
    // across empty space, but visit only the cells that received light.
    for (let k = 1; k < layers; k++) {
      const start = k * plane;
      data.copyWithin(start, start - plane, start);
      for (let j = start / 4; j < ends[k]!; j++) {
        const cell = touched[j]!;
        for (let c = cell; c < cell + 3; c++) {
          const index = start + c;
          const total = running[c]! + field[index]!;
          running[c] = total;
          field[index] = 0;
          data[index] = Math.min(255, total * 255 + 0.5);
          if (step === 2)
            data[index + 4] = data[index + width * 4] = data[index + width * 4 + 4] = data[index]!;
        }
        field[start + cell + 3] = 0;
      }
    }
    this.texture.needsUpdate = true;
  }
}
