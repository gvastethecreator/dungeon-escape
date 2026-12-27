import * as THREE from "three";
import { stairElevation } from "./GateWalk";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadModel } from "../world/LoadModel";
import { softenCloseLight } from "../world/CloseLight";
import type { GateWalk } from "./GateWalk";
import type { ControllerState } from "./FirstPersonController";

const runner = await loadModel("/assets/models/runner.glb");
const cycle = 2 * Math.PI;

// One skin, with the triangle split made along the belt and cape at export.
// Keep the player's existing gloves and weapon on the hands pass.
export class Runner {
  private readonly root = clone(runner.scene);
  private readonly coat = this.root.getObjectByName("Mantle") as THREE.SkinnedMesh;
  private readonly hood = this.root.getObjectByName("Void") as THREE.SkinnedMesh;
  private readonly legs = this.root.getObjectByName("BootsAndBelt") as THREE.SkinnedMesh;
  private readonly mixer = new THREE.AnimationMixer(this.root);
  private readonly actions = new Map(
    runner.animations.map((clip) => [clip.name, this.mixer.clipAction(clip)]),
  );
  private readonly material = (this.legs.material as THREE.MeshStandardMaterial).clone();
  private readonly hips = this.root.getObjectByName("Hips")!;
  private readonly knees = ["R", "L"].map((side) => ({
    side: side === "R" ? -1 : 1,
    rest: new THREE.Quaternion(),
    ankle: new THREE.Quaternion(),
    plant: new THREE.Vector3(),
    step: -1,
    thigh: this.root.getObjectByName("Thigh" + side)!,
    knee: this.root.getObjectByName("Knee" + side)!,
    foot: this.root.getObjectByName("Foot" + side)!,
  }));
  private tilted = false;
  private readonly legRotation = new THREE.Quaternion();

  // Project the short stride along the view, keeping footwear level while
  // the hips stay behind the lens. Restore the authored offsets in wide shots.
  private reach(distance: number, tilt = 0) {
    this.tilted = tilt !== 0;
    if (tilt) this.hips.rotation.x = -tilt;
    for (const { thigh, knee, foot, rest, ankle, side } of this.knees) {
      foot.scale.set(tilt ? 1.14 : 1, 1, tilt ? 1.18 : 1);
      thigh.position.y = 0;
      thigh.position.z = distance * 0.28;
      const shift = this.direction
        .set(0, 0, distance * 0.4)
        .applyQuaternion(this.legRotation.copy(thigh.quaternion).invert());
      knee.position.setY(-0.258 + shift.y).setZ(shift.z);
      shift
        .set(0, 0, distance * 0.32)
        .applyQuaternion(
          this.legRotation.multiplyQuaternions(thigh.quaternion, knee.quaternion).invert(),
        );
      foot.position.set(0.022 * side, -0.281 + shift.y, shift.z);
      if (tilt) {
        ankle.copy(foot.quaternion);
        foot.rotateY(side * 0.14);
        rest.copy(thigh.quaternion);
        thigh.quaternion.premultiply(this.legRotation.copy(this.hips.quaternion).invert());
        thigh.position.applyQuaternion(this.legRotation);
      }
    }
  }
  private current?: THREE.AnimationAction;
  private age = 0;
  private wall = false;
  private landing = 0;
  private readonly direction = new THREE.Vector3();

  private readonly wrist = this.root.getObjectByName("WristR")!;
  private readonly equipment = new THREE.Group();
  private readonly torch = new THREE.Group();
  private readonly gun = new THREE.Group();

  constructor(
    private readonly scene: THREE.Object3D,
    torch: THREE.Group,
    shotgun: THREE.Group,
  ) {
    // Share the viewmodels' geometry and materials. No extra lights or muzzle FX.
    this.torch.add(torch.getObjectByName("First-person torch sculpt")!.clone());
    this.torch.scale.setScalar(0.87);
    this.torch.position.y = -0.095;
    for (const name of ["Shotgun stock", "Carved wood", "Breech bolt", "Shotgun trigger"]) {
      const part = shotgun.getObjectByName(name)!.clone(false);
      part.position.sub(shotgun.getObjectByName("Shotgun grip socket")!.position);
      part.frustumCulled = false;
      this.gun.add(part);
    }
    this.gun.rotation.x = 1.22;
    this.gun.scale.setScalar(0.87);
    this.equipment.position.set(-0.022, -0.09, 0.024);
    this.equipment.add(this.torch, this.gun);
    this.wrist.add(this.equipment);
    this.root.name = "Dungeon runner";
    this.root.visible = false;
    // Reflected diffuse light below the cone follows the lantern's falloff.
    const bounce = new THREE.DataTexture(new Uint8Array([255, 183, 127, 255]), 1, 1);
    bounce.needsUpdate = true;
    this.material.lightMap = bounce;
    this.material.side = THREE.FrontSide;
    softenCloseLight(this.material);
    this.coat.material = this.legs.material = this.material;
    (this.hood.material as THREE.MeshBasicMaterial).fog = false;
    for (const mesh of [this.legs, this.coat, this.hood]) mesh.frustumCulled = false;
    this.scene.add(this.root);
  }

  private show(parent: THREE.Object3D, whole: boolean) {
    if (this.root.parent !== parent) parent.add(this.root);
    this.root.visible = true;
    if (this.tilted) {
      this.hips.rotation.x = 0;
      for (const { thigh, rest, foot, ankle } of this.knees) {
        thigh.quaternion.copy(rest);
        foot.quaternion.copy(ankle);
      }
      this.tilted = false;
    }
    if (whole) this.reach(0);
    this.equipment.visible = this.coat.visible = this.hood.visible = whole;
    this.material.lightMapIntensity = parent === this.scene ? 1.35 : 3.4;
  }
  // The last stair is a separate, baked scene without the dungeon's light array.
  preview(stair: THREE.Scene) {
    const figure = this.root.clone();
    figure.traverse((node) => {
      node.visible = true;
    });
    stair.add(figure);
  }
  warm(visible: boolean) {
    if (visible) {
      this.show(this.scene, true);
      this.torch.visible = this.gun.visible = true;
    }
    this.root.visible = visible;
  }

  private sample(name: string, time: number, dt: number, phase?: number) {
    const action = this.actions.get(name)!;
    if (this.current !== action) {
      this.current?.fadeOut(0.08);
      action.reset().fadeIn(0.08).play();
      this.current = action;
      this.age = 0;
    }
    this.age += dt;
    const duration = action.getClip().duration;
    action.paused = true;
    action.time =
      phase !== undefined
        ? phase * duration
        : Math.min(duration - 0.0001, Math.floor(time * 16) / 16);
    this.mixer.update(dt);
  }
  update(
    p: ControllerState,
    camera: THREE.PerspectiveCamera,
    visible: boolean,
    dt: number,
    reduced: boolean,
    lantern: number,
    wallJump: boolean,
    landed: boolean,
  ) {
    if (wallJump) this.wall = true;
    if (p.grounded) this.wall = false;
    this.landing = landed ? 0.26 : Math.max(0, this.landing - dt);
    // Wait until the entire toe and instep clear the bottom of the lens.
    if (!visible || (!p.sliding && p.lookPitch > (p.moving ? -1.02 : -0.96))) {
      for (const leg of this.knees) leg.step = -1;
      this.root.visible = false;
      return;
    }
    const low = p.slideDepth > 0.38;
    let name = low ? "crouch" : "stand";
    if (p.sliding) name = "slide";
    else if (p.dashing) name = "dash";
    else if (!p.grounded) name = this.wall ? "wallJump" : "jump";
    else if (this.landing > 0) name = "land";
    else if (p.moving) name = low ? "crouchWalk" : p.sprinting ? "run" : "walk";
    const phase =
      p.moving && p.grounded && !p.sliding && !p.dashing && !this.landing
        ? (p.stridePhase / cycle) % 1
        : undefined;
    this.show(this.scene, false);
    const action = this.actions.get(name)!;
    let time = this.current === action ? this.age : 0;
    if (name === "land") time = (0.26 - this.landing) * 1.9;
    else if (reduced && !p.moving) time = 0;
    else if (name === "stand" || name === "crouch") time %= action.getClip().duration;
    this.sample(name, time, dt, phase);
    this.root.rotation.y = Math.PI + p.lookYaw;
    const scale = THREE.MathUtils.clamp((camera.position.y - p.jumpHeight) / 1.52, 0.44, 1);
    const ahead = -(p.sliding ? 0.39 : 0.405) * scale;
    // Below the knee the torch cone clears the shrunken first-person mesh.
    // Return more of its diffuse bounce as the eye approaches the lit floor.
    const bounce = 1 + 2.1 * THREE.MathUtils.smoothstep(p.slideDepth, 0, 1);
    this.material.lightMapIntensity = 0.12 + Math.min(15, lantern * 10.4) * bounce;
    this.reach(p.sliding ? 0.26 : 0.77 + 0.18 * p.slideDepth, p.sliding ? 0.46 : 0.36);
    this.root.scale.set(scale * 1.01, scale, scale);
    this.root.position.set(
      p.position.x - Math.sin(p.lookYaw) * ahead,
      0.951 * this.root.scale.y + p.jumpHeight,
      p.position.z - Math.cos(p.lookYaw) * ahead,
    );
    // Contact starts at the same half-cycle crossing that emits a footstep.
    // Pin the sole in world space until heel lift, then roll into the swing.
    for (const leg of this.knees) {
      if (phase === undefined) {
        leg.step = -1;
        continue;
      }
      const beat = p.stridePhase / Math.PI + (leg.side < 0 ? 1 : 0);
      const step = Math.floor(beat);
      const t = beat - step;
      if (step % 2 === 0) {
        const { foot, plant } = leg;
        if (leg.step !== step) {
          leg.step = step;
          foot.getWorldPosition(plant);
        }
        const lock = 1 - THREE.MathUtils.smoothstep(t, 0.105, 0.38);
        if (lock > 0) {
          const target = leg.knee.worldToLocal(this.direction.copy(plant));
          foot.position.lerp(target, lock);
        }
        const lift = THREE.MathUtils.smoothstep(t, 0.2, 0.6);
        const roll = Math.sin(lift * Math.PI);
        foot.rotateX(roll * 0.17);
        foot.position.y += roll * 0.057;
      } else {
        leg.foot.rotateX(-0.17 * Math.sin(t * Math.PI));
      }
    }
  }

  enterGate(
    walk: GateWalk,
    projection: THREE.Matrix4,
    dt: number,
    held: "torch" | "shotgun" | "empty",
  ) {
    this.show(this.scene, true);
    const depth = 1.21 * walk.t - 0.74;
    const position = this.root.position;
    position.set(0, 0.951 + stairElevation(depth), -depth);
    // The tunnel is projected into a shallow recess. Match its scale and
    // perspective once the runner's feet cross the threshold.
    const scale = depth > 0 ? 1 / (1 - projection.elements[11]! * depth) : 1;
    if (depth > 0) position.applyMatrix4(projection);
    const height = position.y;
    const distance = -position.z;
    position.copy(walk.gate).addScaledVector(walk.forward, distance);
    position.y += height;
    this.root.scale.setScalar(scale);
    this.root.rotation.y = Math.PI + walk.camera.rotation.y;
    this.sample("walk", walk.t, dt, (walk.t / 0.88) % 1);
    this.torch.visible = held === "torch";
    this.gun.visible = held === "shotgun";
    this.equipment.quaternion.identity();
  }

  exit(passage: THREE.Scene, t: number, reduced: boolean, held: "torch" | "shotgun" | "empty") {
    this.show(passage, true);
    this.root.scale.setScalar(0.83);
    this.root.position.set(0, stairElevation(7.25) + 0.951 * 0.83, -7.24);
    this.root.rotation.y = Math.PI + (held === "empty" ? 0.32 : -0.49);
    this.sample("victory", reduced ? 1.3 : Math.max(0, t - 0.42), 1 / 16);
    this.torch.visible = held === "torch";
    this.gun.visible = held === "shotgun";
    // Keep the carried item upright while the wrist follows the raised arm.
    this.wrist.getWorldQuaternion(this.equipment.quaternion).invert();
    this.equipment.quaternion.multiply(this.root.getWorldQuaternion(this.legRotation));
  }

  reset() {
    this.show(this.scene, false);
    this.wall = false;
    this.landing = 0;
    this.root.visible = false;
    this.mixer.stopAllAction();
    this.current = undefined;
  }
}
