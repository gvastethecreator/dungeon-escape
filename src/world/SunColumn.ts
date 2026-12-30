import * as THREE from "three";

const fade = THREE.MathUtils.smoothstep;

// Shared by both renderers. The floor and the shaft use normal alpha so the
// ivory centre keeps its colour even against a brightly lit wall.
function panel(name: string, columns: number, rows: number, order: number) {
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows);
  const colors = new THREE.BufferAttribute(
    new Float32Array(geometry.attributes.position.count * 4),
    4,
  );
  geometry.setAttribute("color", colors);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      toneMapped: false,
      fog: false,
    }),
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}

export class SunColumn {
  readonly shaft = panel("Sun column", 32, 1, 2);
  readonly tile = panel("Sun seal", 24, 24, 1);
  readonly scorch = panel("Sun scorch", 32, 32, 0);

  constructor() {
    const color = new THREE.Color();
    const rim = new THREE.Color(0xe9bc5f);
    for (const mesh of [this.tile, this.scorch]) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.018;
      const position = mesh.geometry.getAttribute("position");
      const tint = mesh.geometry.getAttribute("color");
      for (let i = 0; i < position.count; i++) {
        const x = 2 * position.getX(i),
          z = 2 * position.getY(i);
        const grain = 0.5 + 0.5 * Math.sin(i * 19.45 + Math.cos(i * 32));
        if (mesh === this.scorch) {
          const d = Math.hypot(x, z) + grain * 0.16;
          tint.setXYZW(i, 0.044 + grain * 0.05, 0.021, 0.008, 1 - fade(d, 0.45, 1));
        } else {
          const d = Math.max(Math.abs(x), Math.abs(z));
          color.setRGB(2.8, 2.48, 1.72).lerp(rim, fade(d, 0.74, 1));
          tint.setXYZW(i, color.r, color.g, color.b, 1 - fade(d, 0.81, 1));
        }
      }
    }
    rim.setRGB(0.67, 0.48, 0.15);
    const position = this.shaft.geometry.getAttribute("position");
    const tint = this.shaft.geometry.getAttribute("color");
    for (let i = 0; i < position.count; i++) {
      const x = Math.abs(2 * position.getX(i));
      // The dungeon grades linear values through ACES. Keep the white
      // stripe narrow and let the walls show through the outer gold.
      color.setRGB(3.8, 3.55, 3.02).lerp(rim, fade(x, 0.12, 0.59));
      color.r += 0.55 * (1 - fade(x, 0.32, 0.86));
      tint.setXYZW(i, color.r, color.g, color.b, 1 - 0.81 * fade(x, 0.45, 1.09));
    }
  }

  update(
    frame: number,
    width: number,
    height: number,
    yaw: number,
    strength: number,
    reduced: boolean,
  ) {
    const { shaft, tile, scorch } = this;
    const close = THREE.MathUtils.clamp((frame - 96) / 41, 0, 1);
    const light = reduced
      ? fade(frame, 32, 54)
      : 0.12 * fade(frame, 39, 40) + 0.88 * fade(frame, 42, 43);
    const beam = light * (1 - fade(close, reduced ? 0 : 0.76, 1));
    // A late change to reduced motion holds the current width, even if
    // the column has already narrowed to a thread.
    const span = reduced ? (shaft.visible ? shaft.scale.x : width * 0.8) : width * (1 - close);
    shaft.visible = beam > 0;
    shaft.rotation.y = yaw;
    shaft.position.y = height / 2;
    shaft.scale.set(span, height, 1);
    const core = reduced ? 0.32 : 1 - fade(close, 0, 1) * 0.91;
    shaft.material.color.setRGB(core, core * (1 - close * 0.38), core * (1 - close * 0.84));
    shaft.material.opacity = strength * beam * (reduced ? 0.43 : 0.96);

    const ground = fade(frame, 22, reduced ? 38 : 25) * (1 - fade(frame, 87, 111));
    tile.visible = ground > 0;
    tile.scale.setScalar(width * 1.02);
    tile.material.color.setScalar(reduced ? 0.41 : 1);
    tile.material.opacity = strength * ground * (reduced ? 0.48 : 0.96);
    scorch.visible = frame > 92;
    scorch.scale.setScalar(width * 0.82);
    scorch.material.opacity = strength * 0.86 * fade(frame, 92, 117) * (1 - fade(frame, 144, 166));
    return (ground * 0.28 + beam * 0.72) * strength * (reduced ? 0.35 : 1);
  }
}
