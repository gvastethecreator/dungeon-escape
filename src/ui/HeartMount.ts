import { HEIGHT, PER_ROW, PITCH, ROW_GAP, ROW_HEIGHT, ROW_WIDTH } from "./HeartArt";
import * as THREE from "three";
import type { FirstPersonMotion } from "../player/FirstPersonMotion";
import { applyPovLensNdc } from "../systems/BodycamOptics";
import type { HurtState } from "../systems/HurtState";
import type { Seat } from "../systems/HurtFilm";

// The map overlay and the lit in-world row share one pixel canvas.
export class HeartMount {
  readonly mesh;
  readonly texture;
  /** Hearts in the row, spent or not. */
  count = 0;
  /** The place of the hearts on the canvas while they rest, or nothing when hidden. */
  seat: Seat | null = null;
  private readonly grid = new THREE.Vector4();
  private readonly lensScratch = { x: 0, y: 0 };
  private lens = -1;
  private panini = -1;
  private barrel = -1;
  private readonly compact = matchMedia("(max-width: 760px), (pointer: coarse)");

  private onPaper = this.compact.matches;

  constructor(canvas: HTMLCanvasElement) {
    this.compact.onchange = (event) => {
      this.onPaper = event.matches;
    };
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    const material = new THREE.MeshLambertMaterial({
      map: this.texture,
      emissiveMap: this.texture,
      emissive: 0xffffff,
      color: 0x393537,
      alphaTest: 0.5,
      fog: false,
      depthFunc: THREE.AlwaysDepth,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 32, 4), material);
    this.mesh.name = "Heart row";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.mesh.visible = false;
  }

  present(
    visible: boolean,
    camera: THREE.PerspectiveCamera,
    height: number,
    curvature: number,
    reflected: boolean,
    motion: FirstPersonMotion,
    hurt: HurtState,
    lantern: number,
    spill: THREE.Color,
    flash: number,
    panini = 0,
    barrel = 0,
  ) {
    const mesh = this.mesh;
    mesh.visible = visible && !this.onPaper;
    this.seat = null;
    if (!mesh.visible) return;
    // A little transmitted light keeps the blood readable in shadow. Lambert
    // adds the same local lights that fall on the gloves and shotgun.
    const fire = Math.min(1, lantern);
    const hit = hurt.strength * Math.exp(-hurt.age * 7);
    mesh.material.emissive.setRGB(
      0.49 + fire * 0.36 + spill.r * 0.36 + flash * 1.8 + hit,
      0.51 + fire * 0.28 + spill.g * 0.38 + flash * 1.2,
      0.55 + fire * 0.12 + spill.b * 0.4 + flash * 0.65,
    );

    const stride = motion.moving && motion.grounded ? (motion.sprinting ? 1.4 : 1) : 0;
    const dx =
      Math.sin(motion.stridePhase) * stride * 2 - motion.swayYaw * 30 + hurt.source.x * hit * 3;
    const dy =
      Math.cos(2 * motion.stridePhase) * stride * 1.5 -
      motion.landingDip * 48 +
      motion.swayPitch * 22 +
      flash * 4 -
      hit * 3;
    const width = Math.round(height * camera.aspect);
    const pixel = Math.min(Math.max(1, Math.round(height / 360)), (width * 0.55) / ROW_WIDTH);
    const rest = Math.max(width * 0.045, width / 2 - height * 0.86);
    const left = Math.round(rest / pixel + dx * motion.motionScale) * pixel;
    const bottom = Math.round((height * 0.06) / pixel + dy * motion.motionScale) * pixel;

    const from = (rest + 8 * pixel) / width;
    const to = from + (Math.min(this.count, PER_ROW) * PITCH * pixel) / width;
    const tall = HEIGHT + (this.count > PER_ROW ? ROW_GAP : 0);
    this.seat = [
      reflected ? 1 - to : from,
      0.94 - (tall * pixel) / height,
      reflected ? 1 - from : to,
      0.94,
    ];

    // Mirror the texture, keeping the same winding and render pipeline.
    const origin = reflected ? width - left - ROW_WIDTH * pixel : left;
    this.texture.repeat.x = reflected ? -1 : 1;
    this.texture.offset.x = reflected ? 1 : 0;
    const depth = 0.18;
    const projection = camera.projectionMatrix.elements;
    mesh.scale.set(depth / projection[0], depth / projection[5], 1);
    mesh.quaternion.copy(camera.quaternion);
    mesh.position.set(0, 0, -depth).applyQuaternion(camera.quaternion).add(camera.position);

    // Place the vertices where the POV pass samples the snapped output grid.
    // Otherwise the lens pushes the row off the edge when sprinting.
    const grid = this.grid;
    if (
      grid.x === origin &&
      grid.y === bottom &&
      grid.z === width &&
      grid.w === height &&
      this.lens === curvature &&
      this.panini === panini &&
      this.barrel === barrel
    )
      return;
    grid.set(origin, bottom, width, height);
    this.lens = curvature;
    this.panini = panini;
    this.barrel = barrel;
    const position = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    for (let i = 0; i < position.count; i++) {
      const x = (origin + uv.getX(i) * ROW_WIDTH * pixel) * (2 / width) - 1;
      const y = (bottom + (uv.getY(i) * ROW_HEIGHT - 20) * pixel) * (2 / height) - 1;
      const mapped = applyPovLensNdc(
        x,
        y,
        curvature,
        panini,
        barrel,
        camera.aspect,
        this.lensScratch,
      );
      position.setXY(i, mapped.x, mapped.y);
    }
    position.needsUpdate = true;
  }

  dispose() {
    this.compact.onchange = null;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
