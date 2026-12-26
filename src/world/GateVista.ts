import * as THREE from "three";

// A small nearest-filtered backdrop at the end of the recess. The sill, jambs
// and moving leaves occlude it in world space, even from a grazing angle.
export function gateVista() {
  const size = 192;
  const texture = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 3.34), material);
  mesh.position.set(0, 1.67, -1.08);
  const color = new THREE.Color();
  function paint(final: boolean, tint: number) {
    const data = texture.image.data!;
    const sky = new THREE.Color(0xb24221);
    const hue = new THREE.Color(tint);
    for (let j = 0; j < size; j++) {
      const y = j / size;
      for (let i = 0; i < size; i++) {
        const x = (i - size / 2) / size,
          a = Math.abs(x);
        const grain = ((i * 741 + j * 317 + i * j * 39) % 67) / 67;
        if (final) {
          const h = y - 0.46;
          const ray = Math.sin(Math.atan2(x, h) * 23) > 0 ? 1.13 : 0.96;
          color
            .set(0xffc155)
            .lerp(sky, Math.max(0, h) * 1.4)
            .multiplyScalar(ray);
          if (x * x + h * h < 0.006) color.set(0xfff6bd);
          for (let k = 0; k < 4; k++) {
            const u = x * (13 + k * 3) + k * 4;
            const ridge =
              0.39 -
              0.092 * k +
              a * (0.21 + 0.1 * k) +
              0.039 * Math.sin(u) +
              0.016 * Math.cos(3 * u) +
              grain * 0.012;
            if (y < ridge) color.set([0xed9844, 0xbb5525, 0x702b19, 0x30151a][k]!);
          }
          if (y < 0.32 && a < 0.07 + (0.32 - y) * 0.5)
            color.set(a < 0.012 + grain * 0.03 ? 0xffdb73 : 0xca6e36);
          for (let k = 0; k < 7; k++) {
            const dx = Math.abs(i - 103 - 6 * k);
            if (dx <= 2 && j === 112 + Math.round(6 * Math.sin(k * 2.3) + dx * 0.7))
              color.set(0x57201a);
          }
        } else {
          const h = y - 0.48;
          const r = Math.max(a, Math.hypot(a, Math.max(0, h) * 1.24), -h * 0.87);
          const band = Math.floor(10 * r);
          let light = 0.025 + 0.023 * grain;
          if (r < 0.13) light = 1.6 + grain * 0.25;
          else if (h < 0 && -h * 0.87 >= a) light = (0.17 + grain * 0.15) * (a < 0.08 ? 2 : 1);
          else if (r * 10 - band < 0.16) light = 0.52;
          else if (Math.abs(a - 0.25) < 0.012 && Math.abs(h) < 0.08) light = 2;
          color.copy(hue).multiplyScalar(light);
        }
        color.convertLinearToSRGB();
        const n = (j * size + i) * 4;
        data[n] = Math.min(255, 255 * color.r);
        data[n + 1] = Math.min(255, 255 * color.g);
        data[n + 2] = Math.min(255, 255 * color.b);
        data[n + 3] = 255;
      }
    }
    texture.needsUpdate = true;
  }
  return { mesh, paint };
}
