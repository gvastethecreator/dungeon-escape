import type { HeroAura } from "../world/HeroAura";
import * as THREE from "three";
import { stairElevation } from "./GateWalk";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadModel } from "../world/LoadModel";
import { softenCloseLight } from "../world/CloseLight";
import type { ControllerState } from "./FirstPersonController";
import { RunnerLegs, runnerScale, runnerSetback } from "./RunnerLegs";
import { FOOT_CLEARANCE } from "./VerticalMotion";

const runner = await loadModel("/assets/models/runner.glb");
const cycle = 2 * Math.PI;

// The figure is modelled with an open hand and has no finger bones. Roll the
// fingers around the palm on the copy that the player sees while running.
function closeFist(arm: THREE.BufferGeometry, side: number) {
  const position = (arm.getAttribute("position") as THREE.BufferAttribute).clone();
  const normal = (arm.getAttribute("normal") as THREE.BufferAttribute).clone();
  const knuckle = -0.226;
  const palm = 0.452;
  for (let i = 0; i < position.count; i++) {
    const reach = knuckle - position.getY(i);
    const out = position.getX(i) * side - palm;
    // The thumb already lies in front of the palm.
    if (reach <= 0 || out < -0.01) continue;
    const angle = reach / 0.036;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    position.setXY(i, side * (palm + out * cos), knuckle - out * sin);
    const x = normal.getX(i) * side;
    const y = normal.getY(i);
    normal.setXY(i, side * (x * cos + y * sin), y * cos - x * sin);
  }
  arm.setAttribute("position", position).setAttribute("normal", normal);
}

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
  private readonly stride = new RunnerLegs(this.root, this.legs);
  private readonly sleeves = [this.sleeve(-1), this.sleeve(1)];
  private readonly equipmentRotation = new THREE.Quaternion();
  private current?: THREE.AnimationAction;
  private age = 0;
  private wall = false;
  private landing = 0;

  /** What the viewmodel layer is holding. Its hands replace the ones on this body. */
  carried: "torch" | "shotgun" | "empty" = "empty";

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
    for (const mesh of [this.legs, this.coat, this.hood, ...this.sleeves]) {
      mesh.frustumCulled = false;
    }
    for (const mesh of this.sleeves) mesh.material = this.material;
    this.scene.add(this.root);
  }

  // The arms share the coat's vertices. Draw only the triangles that follow one arm.
  private sleeve(side: number) {
    const { geometry, skeleton } = this.coat;
    const { index, attributes } = geometry;
    const { skinIndex, skinWeight } = attributes;
    const suffix = side < 0 ? "R" : "L";
    const arm = ["Arm", "Elbow", "Wrist"].map((name) =>
      skeleton.bones.findIndex((bone) => bone.name === name + suffix),
    );
    const follows = (vertex: number) => {
      let weight = 0;
      for (let i = 0; i < 4; i++) {
        if (arm.includes(skinIndex.getComponent(vertex, i)))
          weight += skinWeight.getComponent(vertex, i);
      }
      return weight > 0.5;
    };
    const faces: number[] = [];
    for (let i = 0; i < index!.count; i += 3) {
      const face = [index!.getX(i), index!.getX(i + 1), index!.getX(i + 2)];
      if (face.every(follows)) faces.push(...face);
    }
    const part = new THREE.BufferGeometry();
    for (const name in attributes) part.setAttribute(name, attributes[name]!);
    part.setIndex(faces);
    closeFist(part, side);
    const mesh = new THREE.SkinnedMesh(part, this.coat.material);
    mesh.name = "Sleeve" + suffix;
    mesh.bind(skeleton, this.coat.bindMatrix);
    this.coat.parent!.add(mesh);
    return mesh;
  }

  private show(parent: THREE.Object3D, whole: boolean) {
    if (this.root.parent !== parent) parent.add(this.root);
    this.root.visible = true;
    this.stride.restore();
    this.equipment.visible = this.coat.visible = this.hood.visible = whole;
    this.sleeves[0]!.visible = !whole && this.carried === "empty";
    this.sleeves[1]!.visible = !whole && this.carried !== "shotgun";
    this.material.lightMapIntensity = parent === this.scene ? 1.35 : 3.4;
  }
  // The last stair is a separate, baked scene without the dungeon's light array.
  preview(stair: THREE.Scene) {
    const figure = this.root.clone();
    figure.traverse((node) => {
      node.visible = !node.name.startsWith("Sleeve");
    });
    stair.add(figure);
  }
  warm(visible: boolean) {
    if (visible) {
      this.show(this.scene, true);
      this.torch.visible = this.gun.visible = true;
      for (const sleeve of this.sleeves) sleeve.visible = true;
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
    aura?: HeroAura,
  ) {
    if (wallJump) this.wall = true;
    if (p.grounded) this.wall = false;
    this.landing = landed ? 0.26 : Math.max(0, this.landing - dt);
    // Cull only once even a raised toe is below the frustum.
    if (!visible || (!p.sliding && p.lookPitch - (camera.fov * Math.PI) / 360 > -0.96)) {
      this.stride.reset();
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
    const scale = runnerScale(p);
    const behind = runnerSetback(p, scale);
    // Below the knee the torch cone clears the shrunken first-person mesh.
    // Return more of its diffuse bounce as the eye approaches the lit floor.
    const bounce = 1 + 2.1 * THREE.MathUtils.smoothstep(p.slideDepth, 0, 1);
    this.material.lightMapIntensity = 1.42 + Math.min(14, lantern * 10.4) * bounce;
    this.root.scale.set(scale * 1.01, scale, scale);
    this.root.position.set(
      p.position.x + Math.sin(p.lookYaw) * behind,
      0.951 * scale + p.jumpHeight + FOOT_CLEARANCE,
      p.position.z + Math.cos(p.lookYaw) * behind,
    );
    this.stride.pose(p, dt, reduced, aura);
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
    this.equipment.quaternion.multiply(this.root.getWorldQuaternion(this.equipmentRotation));
  }

  reset() {
    this.show(this.scene, false);
    this.stride.reset();
    this.wall = false;
    this.landing = 0;
    this.root.visible = false;
    this.mixer.stopAllAction();
    this.current = undefined;
  }
}
