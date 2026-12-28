import { MathUtils, Vector3, type Vector3Like } from "three";
import type { ControllerState, ControllerUpdate } from "../player/FirstPersonController";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";

type Throw = (
  kind: "chip" | "debris" | "powder" | "ember" | "dust",
  point: Vector3Like,
  velocity: Vector3Like,
  size: number,
  tint: number,
  life: number,
  delay?: number,
) => void;

// Contact only. Hands own the swing, the simulation still owns all damage.
export class ContactDust {
  private age = 1;
  private dashing = false;
  private readonly origin = new Vector3();
  private readonly at = new Vector3();
  private readonly normal = new Vector3();
  private readonly ray = new Vector3();
  private readonly velocity = new Vector3();
  private readonly surface = { wood: false };
  constructor(private readonly emit: Throw) {}

  update(
    player: ControllerState,
    step: ControllerUpdate,
    dt: number,
    room: ShotgunRoom,
    armed: boolean,
    reduced: boolean,
    floor: string,
    crouch: number,
  ) {
    const last = this.age;
    this.age = armed ? 1 : last + dt;
    if (step.firePressed && !armed && this.age >= 0.32) this.age = 0;
    const punch = !armed && last < 0.14 && this.age >= 0.14;
    const land = step.landed && player.landingSpeed > 2;
    const brake = this.dashing && !player.dashing && player.grounded;
    this.dashing = player.dashing;
    if (!punch && !step.wallJumped && !step.dashStarted && !land && !brake) return false;
    const rushing =
      !punch && step.dashStarted && Math.hypot(player.velocityX, player.velocityZ) > 1;
    const yaw = rushing ? Math.atan2(-player.velocityX, -player.velocityZ) : player.lookYaw;
    const x = Math.cos(yaw),
      z = -Math.sin(yaw);
    const origin = this.origin.copy(player.position);
    origin.y -= crouch;
    if (punch || step.wallJumped) {
      const pitch = player.lookPitch;
      this.ray.set(z * Math.cos(pitch), Math.sin(pitch), -x * Math.cos(pitch));
      if (step.wallJumped) {
        this.ray.set(-player.velocityX, 0, -player.velocityZ).normalize();
        origin.y -= 0.32;
      }
      return this.strike(room, punch, reduced);
    }
    if (reduced) return false;
    // The first scuff is overtaken at dash speed. The braking foot
    // catches the loose grit a second time and kicks it up on one side.
    const push = step.dashStarted;
    const plant = Math.sin(player.stridePhase) > 0 ? 1 : -1;
    const wet = floor === "water" || floor === "ice";
    const tint = wet ? 0xb4e4fc : floor === "moss" ? 0x9aa85c : 0xd5b38b;
    const impulse = land ? MathUtils.clamp(player.landingSpeed / 5, 0.8, 1.28) : 1.18;
    const slab = room.floor ?? 0;
    this.ray.set(z, 0, -x);
    origin.y = slab + 0.12;
    const wall = shotSurface(room, origin, this.ray, 2.5, this.normal);
    const reach = shotScenery(room, origin, this.ray, Math.min(wall, 2.5), this.normal) - 0.08;
    if (reach < 0.14) return false;
    for (let i = 0; i < (land ? 20 : push ? 12 : 16); i++) {
      const side = brake && i % 3 ? plant : i % 2 ? 1 : -1;
      const d = Math.min(reach, push ? 1.15 + Math.random() * 1.25 : 0.51 + Math.random() * 0.41);
      const w = side * (0.18 + Math.random() * (push ? 0.61 : 0.24));
      this.at.set(origin.x + x * w + z * d, slab + (land ? 0.04 : 0.11), origin.z + z * w - x * d);
      const speed = (land ? 3.8 : 5.5) + Math.random() * 3;
      const out = side * (0.5 + Math.random() * 2.4);
      this.velocity.set(
        x * out + z * speed,
        (2.72 + Math.random() * 2.28) * impulse,
        z * out - x * speed,
      );
      const lag = Math.random() * 0.055;
      if (i < (land ? 6 : 4) && !wet) {
        this.velocity.y *= push ? 1.73 : 1.27;
        this.emit(
          "powder",
          this.at,
          this.velocity,
          0.77 + Math.random() * 0.41,
          tint,
          0.39 + Math.random() * 0.26,
          lag,
        );
      } else if ((floor === "metal" || (room.metal && !wet)) && i % 3)
        this.emit(
          "ember",
          this.at,
          this.velocity,
          0.007 + Math.random() * 0.008,
          0xffba72,
          0.18 + Math.random() * 0.19,
          lag,
        );
      else
        this.emit(
          "chip",
          this.at,
          this.velocity,
          0.017 + Math.random() * 0.027,
          tint,
          0.33 + Math.random() * 0.18,
          lag,
        );
    }
    return true;
  }

  private strike(room: ShotgunRoom, punch: boolean, reduced: boolean) {
    const { ray, origin, normal, at, velocity, surface } = this;
    const limit = punch ? 1.12 : 0.97;
    const border = shotSurface(room, origin, ray, punch ? 1.7 : limit, normal);
    let depth = shotScenery(room, origin, ray, border, normal, surface);
    let flesh = false;
    if (punch)
      for (const a of room.props?.enemyRuntime?.actors ?? []) {
        if (a.defeated || a.phaseVisibility < 0.2 || a.spawnReveal < 0.3) continue;
        const dx = a.position.x - origin.x,
          dz = a.position.z - origin.z;
        const forward = dx * ray.x + dz * ray.z;
        const flat = Math.hypot(ray.x, ray.z);
        if (flat < 0.1 || forward < 0.16 || Math.abs(dx * ray.z - dz * ray.x) > 0.46 * flat)
          continue;
        const d = forward / (flat * flat);
        if (d > 1.7 || d >= depth) continue;
        const h = origin.y + ray.y * d - (room.floor ?? 0);
        if (Math.abs(h - a.position.y) > a.baseScale.y * 0.52) continue;
        depth = d;
        flesh = true;
        normal.copy(ray).negate();
      }
    if (!Number.isFinite(depth) || (!flesh && depth > limit)) return false;
    at.copy(origin).addScaledVector(ray, Math.max(0.18, depth - (flesh ? 0.24 : 0.08)));
    const metal = !flesh && room.metal && !surface.wood;
    const tint = flesh ? 0xf7dab0 : surface.wood ? 0xd3975d : 0xd1c3aa;
    for (let i = 0; i < (reduced ? 3 : punch ? 13 : 18); i++) {
      const a = i * 2.4 + Math.random() * 0.84;
      velocity.set(Math.sin(a), Math.cos(a), Math.sin(a + 1.1));
      velocity
        .addScaledVector(normal, -velocity.dot(normal))
        .multiplyScalar(0.61 + Math.random() * 1.8);
      velocity.addScaledVector(normal, 0.25 + Math.random() * 0.91);
      if (metal) velocity.y += 0.5;
      if (flesh) velocity.y += 0.85;
      const wait = Math.random() * 0.047;
      if (i < 3) {
        this.emit(
          "powder",
          at,
          velocity,
          (flesh ? 0.46 : 0.31) + Math.random() * 0.23,
          tint,
          0.29 + 0.07 * i,
          wait,
        );
      } else if (metal && i % 4) {
        this.emit(
          "ember",
          at,
          velocity.multiplyScalar(1.45),
          0.007 + Math.random() * 0.006,
          0xffe89d,
          0.14 + Math.random() * 0.2,
          wait,
        );
      } else {
        this.emit(
          !flesh && surface.wood ? "debris" : "chip",
          at,
          velocity,
          0.014 + Math.random() * 0.023,
          tint,
          0.19 + Math.random() * 0.24,
          wait,
        );
      }
    }
    return true;
  }
}
