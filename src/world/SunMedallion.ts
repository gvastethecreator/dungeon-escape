import * as THREE from "three";

// Bake the facets and hammered finish once. The sun is visible even in an unlit corridor.
class Forging {
  private xyz: number[] = [];
  private colors: number[] = [];
  private color = new THREE.Color();
  part(g: THREE.BufferGeometry, hex: number, x = 0, y = 0, z = 0, tilt = 0, pitch = 0) {
    g.rotateX(pitch).rotateZ(tilt).translate(x, y, z);
    const pos = g.getAttribute("position"),
      normals = g.getAttribute("normal");
    const count = g.index?.count ?? pos.count;
    for (let i = 0; i < count; i++) {
      const j = g.index?.getX(i) ?? i;
      this.xyz.push(pos.getX(j), pos.getY(j), pos.getZ(j));
      this.color
        .setHex(hex)
        .multiplyScalar(
          (0.94 +
            0.36 * normals.getY(j) -
            0.25 * normals.getX(j) +
            0.19 * Math.abs(normals.getZ(j))) *
            (0.88 + 0.11 * Math.cos(15 * Math.floor(i / 3))),
        );
      this.colors.push(this.color.r, this.color.g, this.color.b);
    }
    g.dispose();
  }
  mesh() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    return new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  }
}
// Blackened bronze between two rings of gilt rays. Both faces travel with the
// pickup so the same sun remains visible through the chest reveal and spin.
export function sunMedallion() {
  const metal = new Forging();
  const y = 0.73;
  const brass = 0xd99033;
  const gold = 0xffcd60;
  const dark = 0x542913;
  const ring = (r: number, thickness: number, z: number, color: number) =>
    metal.part(new THREE.TorusGeometry(r, thickness, 5, 32), color, 0, y, z);
  metal.part(new THREE.CylinderGeometry(0.36, 0.36, 0.115, 32), dark, 0, y, 0, 0, Math.PI / 2);
  ring(0.409, 0.018, 0, brass);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const length = i % 2 ? 0.26 : 0.465;
    const radius = 0.3 + length / 2;
    const ray = new THREE.ConeGeometry(i % 2 ? 0.072 : 0.107, length, 4);
    ray.scale(1, 1, 0.6);
    metal.part(ray, i % 2 ? brass : gold, -radius * Math.sin(a), y + radius * Math.cos(a), 0, a);
  }
  for (const face of [1, -1]) {
    ring(0.342, 0.023, 0.06 * face, gold);
    ring(0.244, 0.022, 0.067 * face, brass);
    metal.part(
      new THREE.SphereGeometry(0.201, 16, 6).scale(1, 1, 0.33),
      0xffaa20,
      0,
      y,
      0.058 * face,
    );
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      metal.part(
        new THREE.OctahedronGeometry(0.028),
        gold,
        0.293 * Math.sin(a),
        y + 0.293 * Math.cos(a),
        0.065 * face,
      );
    }
    // An eight-point star is chased into the amber boss.
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.OctahedronGeometry(1).scale(0.047, i % 2 ? 0.145 : 0.235, 0.02);
      metal.part(spike, 0xfff6ad, 0, y, 0.124 * face, (i * Math.PI) / 4);
    }
  }
  const disk = metal.mesh();
  disk.name = "Sun medallion";
  return disk;
}
