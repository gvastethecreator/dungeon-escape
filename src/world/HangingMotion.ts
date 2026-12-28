import * as T from "three";
import type { FixedSceneEffectsFrame } from "./FixedSceneEffects";

export const STANDARD_RETURN = 0.038;

interface Pendants {
  mesh: T.InstancedMesh;
  rest: Float32Array;
  angles: Float32Array;
  anchor: number;
  rate: number;
  paper: boolean;
}

// The transform is shared by every material of an assembled lantern or cage.
// In particular, the straps and the glass must never drift apart.
export class HangingMotion {
  private readonly batches: Pendants[] = [];
  private readonly turn = new T.Matrix4();
  private readonly item = new T.Matrix4();
  private lastFlash = 0;
  private moving = false;
  kick = 0;
  register(mesh: T.InstancedMesh, anchor = 0, rate = 3.5, paper = false) {
    this.batches.push({
      mesh,
      rest: new Float32Array(mesh.instanceMatrix.array),
      angles: new Float32Array(mesh.count * 2),
      anchor,
      rate,
      paper,
    });
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  // Bolt each rail to the post. The clamps share the static wall draw,
  // never the cloth's moving instance matrix.
  standardSockets() {
    const sockets: T.Matrix4[] = [];
    const clamp = new T.Matrix4().makeScale(0.32, 0.14, 1.32);
    for (const { anchor, mesh, rest } of this.batches) {
      if (!anchor) continue;
      clamp.setPosition(0, anchor, -0.44);
      for (let i = 0; i < mesh.count; i++)
        sockets.push(new T.Matrix4().fromArray(rest, i * 16).multiply(clamp));
    }
    return sockets;
  }

  update(frame: FixedSceneEffectsFrame, draft: T.Vector3) {
    const viewer = frame.viewerPosition!,
      flash = frame.shot ?? 0;
    this.kick = flash > this.lastFlash + 0.01 && !frame.reducedMotion ? 1 : 0;
    this.lastFlash = flash;
    if (frame.reducedMotion && !this.moving) return;
    this.moving = !frame.reducedMotion;
    const t = frame.elapsed,
      dt = Math.min(0.05, frame.delta),
      curse = frame.vortex ?? 0;
    const spin =
      curse > 0
        ? 0.24 * Math.sin(curse * 4.7) * Math.min(1, curse, Math.max(0, (10 - curse) * 2))
        : 0;
    for (const batch of this.batches) {
      const { mesh, rest, angles, anchor, rate, paper } = batch;
      let dirty = false;
      for (let i = 0; i < mesh.count; i++) {
        const index = i * 16,
          k = i * 2,
          x = rest[index + 12]!,
          z = rest[index + 14]!;
        const dx = x - viewer.x,
          dz = z - viewer.z,
          dist2 = dx * dx + dz * dz;
        const asleep = frame.reducedMotion || dist2 > 144;
        if (asleep && angles[k] === 0 && angles[k + 1] === 0) continue;
        let angle = 0,
          speed = 0;
        if (!asleep) {
          const phase = x * 2.53 + z * 1.85;
          const frequency = rate + 0.38 * Math.sin(phase);
          const air = (draft.x * rest[index + 8]! + draft.z * rest[index + 10]!) * 0.012;
          const passing = air * Math.max(0, 1 - dist2 / 9);
          const breeze =
            (anchor ? 0.018 : 0.009) *
            (Math.sin(t * 1.63 + phase) + 0.48 * Math.sin(t * 2.79 - phase));
          const goal =
            (paper ? -Math.abs(passing * 3 + spin) : breeze + passing + spin) *
            Math.min(1, (144 - dist2) / 63);
          angle = angles[k]!;
          speed =
            angles[k + 1]! +
            this.kick * Math.max(0, 1 - dist2 / 65) * (paper ? -5.2 : anchor ? -1.4 : 0.87);
          speed +=
            dt *
            ((goal - angle) * frequency * frequency - speed * (paper ? 6 : anchor ? 4.3 : 1.64));
          angle = T.MathUtils.clamp(
            angle + speed * dt,
            paper ? -0.68 : anchor ? -0.24 : -0.19,
            paper ? 0 : anchor ? STANDARD_RETURN : 0.19,
          );
        }
        angles[k] = angle;
        angles[k + 1] = speed;
        this.item.fromArray(rest, index);
        this.turn.makeRotationX(angle);
        if (anchor)
          this.turn.setPosition(0, anchor * (1 - Math.cos(angle)), -anchor * Math.sin(angle));
        this.item.multiply(this.turn);
        mesh.setMatrixAt(i, this.item);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
