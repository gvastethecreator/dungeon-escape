import * as THREE from "three";
import { createSeededRandom } from "../core/random";

// Both meshes use gate coordinates. The portal projects the same vertices that
// the player walks past after detaching from the room.
export function valleySky() {
  const sky = new THREE.PlaneGeometry(1, 1, 48, 4);
  const position = sky.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const angle = position.getX(i) * Math.PI;
    const y = position.getY(i);
    // Extend only the outer sky and valley for wide FOVs. Keep the sun round.
    position.setXYZ(
      i,
      42 * Math.sin(angle),
      1.6 + (Math.abs(y) === 0.5 ? 150 : 74) * y,
      -42 * Math.cos(angle),
    );
  }
  return sky;
}

export function cliffPath() {
  const position: number[] = [],
    color: number[] = [],
    indices: number[] = [];
  const pigment = new THREE.Color();
  const random = createSeededRandom("cliff path").next;
  const gold = new THREE.Color(0xffce74);
  const sun = new THREE.Vector3(-0.13, 0.23, -1).normalize();
  const cube = new THREE.BoxGeometry();
  const rock = new THREE.DodecahedronGeometry();
  const transform = new THREE.Matrix4(),
    normal = new THREE.Vector3(),
    v = new THREE.Vector3();
  const rotation = new THREE.Quaternion(),
    euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  function vertex(x: number, y: number, z: number, gain: number) {
    position.push(x, y, z);
    color.push(pigment.r * gain, pigment.g * gain, pigment.b * gain);
  }

  // Warm, chipped caps over cool shadow. Keep all the masonry, grass and
  // rubble in one draw, with no dependence on the old room lights.
  function place(
    shape: THREE.BufferGeometry,
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    length: number,
    tint: number,
    yaw = 0,
    roll = 0,
  ) {
    const first = position.length / 3;
    const points = shape.getAttribute("position");
    const normals = shape.getAttribute("normal");
    const idx = shape.index;
    for (let i = 0; i < (idx?.count ?? points.count); i++)
      indices.push(first + (idx ? idx.getX(i) : i));
    rotation.setFromEuler(euler.set(0, yaw, roll));
    transform.compose(v.set(x, y, -d), rotation, scale.set(w, h, length));
    const gain = (0.71 + random() * 0.35) * (0.29 + 0.71 * THREE.MathUtils.smoothstep(d, 0, 3.6));
    for (let i = 0; i < points.count; i++) {
      v.fromBufferAttribute(points, i).applyMatrix4(transform);
      normal.fromBufferAttribute(normals, i).divide(scale).normalize().applyQuaternion(rotation);
      const light = Math.max(0, normal.dot(sun));
      pigment.setHex(tint).lerp(gold, Math.min(1, light * 1.9));
      vertex(v.x, v.y, v.z, gain * (0.21 + 0.14 * normal.y + 2.2 * light));
    }
  }
  // The inside rim continues the portcullis arch through a metre of stone.
  for (let j = -6; j <= 6; j++) {
    const a = (Math.PI * j) / 13;
    place(
      cube,
      1.36 * Math.sin(a),
      2 + 1.36 * Math.cos(a),
      0.59,
      0.33,
      0.49,
      1.17,
      0x65514a,
      0,
      -a,
    );
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 5; j++)
      place(cube, 1.41 * side, j * 0.4 + 0.2, 0.59, 0.56, 0.395, 1.17, 0x765144);
    // Crumbling piers lead the eye from the doorway to the precipice.
    for (let row = 0; row < 3; row++) {
      const d = 2.5 + row * 3.1,
        x = side * (1.76 + row * 0.83);
      const courses = (side === -1 ? [7, 3, 1] : [4, 9, 2])[row]!;
      for (let j = 0; j < courses; j++) {
        const w = j === 0 ? 1 : 0.68;
        place(cube, x, 0.19 + 0.38 * j, d, w, 0.369, w, 0x83756c, 0.05 * random());
      }
      place(cube, x, courses * 0.38, d, 0.92, 0.14, 0.92, 0xad9472, 0.08);
      place(cube, x, courses * 0.38 + 0.12, d, 0.8, 0.1, 0.8, 0x98866a, 0.08);
    }
  }
  place(cube, 0, -0.34, 5.7, 19, 0.54, 11.39, 0x725237);
  for (let j = 0; j < 19; j++) {
    const d = 0.31 + j * 0.59;
    const split = (random() - 0.5) * 0.9,
      offset = Math.sin(j * 0.46) * 0.18;
    for (const side of [-1, 1]) {
      const w = 1 - side * split;
      place(
        cube,
        offset + split + (side * w) / 2,
        -0.099 + random() * 0.02,
        d,
        w - 0.021,
        0.18,
        0.569,
        0xac896d,
        0.028 * (random() - 0.5),
      );
    }
  }
  for (let i = 0; i < 240; i++) {
    const x = (random() < 0.5 ? 1 : -1) * (0.76 + random() ** 2 * 7.8);
    const d = 1.5 + random() * 9.6;
    const size = 0.024 + Math.min(1.3, (Math.abs(x) - 0.7) * 0.54) * random() ** 2;
    place(rock, x, -0.018, d, size, size * 0.82, size * 0.87, 0x9d805d, random() * 6, random());
  }
  for (let i = 0; i < 1800; i++) {
    const side = random() < 0.5 ? 1 : -1;
    const x = side * (0.88 + random() ** 1.6 * 8);
    const d = 1.36 + random() * 9.96;
    const h = 0.11 + random() ** 2 * 0.57;
    for (let j = 0; j < 4; j++) {
      const b = x + random() * 0.3,
        z = -d + random() * 0.2;
      const tip = b + random() * 0.29 - 0.08;
      const first = position.length / 3;
      indices.push(first, first + 1, first + 2);
      pigment.setHex(0x553b2a);
      vertex(b - 0.025, -0.09, z, 0.5);
      vertex(b + 0.025, -0.09, z, 0.53);
      pigment.setHex(random() < 0.5 ? 0xcb913e : 0xffdc82);
      vertex(tip, h * random(), z + 0.055, 0.34 + random() * 1.2);
    }
  }
  cube.dispose();
  rock.dispose();
  const ground = new THREE.BufferGeometry();
  ground.setIndex(indices);
  ground.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  ground.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  return ground;
}
