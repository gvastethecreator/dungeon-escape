import * as THREE from "three";

// Bake the facets and hammered finish once. The edge is visible even in an unlit corridor.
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
export function reaperSickle() {
  const steel = new Forging();
  const ring = (y: number, r: number, h: number, c: number, tilt = 0) =>
    steel.part(new THREE.CylinderGeometry(r, r * 0.96, h, 9), c, 0.235, y, 0, tilt);
  ring(0.34, 0.065, 0.61, 0x4c251c);
  for (let i = 0; i < 12; i++)
    ring(
      0.104 + i * 0.036,
      0.074 - 0.009 * Math.sin(i * 0.28),
      0.032,
      [0xb25032, 0x762216, 0x90351c][i % 3]!,
      i % 3 === 2 ? -0.29 : 0.15,
    );
  for (const y of [0.075, 0.53, 0.63]) {
    ring(y, 0.092, 0.073, 0x966033);
    ring(y + 0.03, 0.097, 0.015, 0xffcc72);
    ring(y - 0.032, 0.096, 0.014, 0xec973d);
  }
  steel.part(new THREE.TorusGeometry(0.062, 0.019, 6, 10), 0xdca259, 0.235, -0.021);
  const blade = (start: number, end: number, color: number, z: number) => {
    const s = new THREE.Shape();
    const edge = (i: number, w: number) => {
      const f = i / 26,
        a = -0.64 + 4.1 * f;
      const r =
        0.505 -
        w * (0.166 + 0.12 * Math.sin(f * Math.PI)) * (1 - f ** 4) +
        0.009 * Math.sin(i * 4) +
        (w === 1 && (i === 9 || i === 16 || i === 17) ? 0.036 : 0);
      const x = -0.113 + r * Math.cos(a),
        y = 0.898 + r * Math.sin(a);
      if (i === 0 && w === start) s.moveTo(x, y);
      else s.lineTo(x, y);
    };
    for (let i = 0; i <= 26; i++) edge(i, start);
    for (let i = 26; i >= 0; i--) edge(i, end);
    s.closePath();
    steel.part(
      new THREE.ExtrudeGeometry(s, { depth: z * 2, bevelEnabled: false }),
      color,
      0,
      0,
      -z,
    );
  };
  blade(0, 1, 0x554137, 0.044);
  blade(0.06, 0.41, 0x948673, 0.046);
  blade(0.41, 0.76, 0xb7a590, 0.048);
  blade(0.76, 1, 0xffe8bd, 0.05);
  for (let i = 0; i < 6; i++) {
    const a = -0.36 + i * 0.52;
    steel.part(
      new THREE.IcosahedronGeometry(0.031, 0),
      0xffb84e,
      -0.113 + 0.46 * Math.cos(a),
      0.898 + 0.46 * Math.sin(a),
      0.05,
    );
  }
  steel.part(new THREE.OctahedronGeometry(0.069), 0xfd3616, 0.235, 0.589, 0.084);
  const mesh = steel.mesh();
  mesh.name = "Reaper's sickle";
  return mesh;
}
