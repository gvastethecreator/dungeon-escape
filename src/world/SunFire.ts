import * as THREE from "three";
import { preserveFlameCoverage } from "./ProceduralFlameVfx";

const ease = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const tau = Math.PI * 2;
const footprintFor = (body: number) => clamp(body * 0.62, 0.72, 1.18);
const hash = (i: number) => 0.5 + 0.5 * Math.sin(i * 61.12 + Math.cos(i * 23.35) * 7.13);

const WAVE_AZ = 32;
const WAVE_COLS = WAVE_AZ + 1;
const WAVE_RINGS = 9;
const WAVE_VERTS = WAVE_COLS * WAVE_RINGS;

const SHEET_COUNT = 6;
const SHEET_U = 9;
const SHEET_V = 10;
const SHEET_VERTS = SHEET_COUNT * SHEET_U * SHEET_V;

const FILAMENT_COUNT = 12;
const FILAMENT_SEGS = 11;
const FILAMENT_VERTS = FILAMENT_COUNT * FILAMENT_SEGS * 2;

const WISP_COUNT = 18;
const WISP_SEGS = 5;
const WISP_VERTS = WISP_COUNT * WISP_SEGS * 2;

const RAYS_VERTS = WAVE_VERTS + SHEET_VERTS + FILAMENT_VERTS + WISP_VERTS;

const SCORCH_AZ = 32;
const SCORCH_COLS = SCORCH_AZ + 1;
const SCORCH_RINGS = 6;
const SCORCH_VERTS = SCORCH_COLS * SCORCH_RINGS;

const DEFAULT_WALL_REACH = Float32Array.from({ length: 16 }, () => 3.2);

function sampleWallReach(reach: ArrayLike<number>, angle: number): number {
  const n = reach.length;
  const wrapped = (((angle % tau) + tau) % tau) / tau;
  const scaled = wrapped * n;
  const i0 = Math.floor(scaled) % n;
  const i1 = (i0 + 1) % n;
  const f = scaled - Math.floor(scaled);
  return reach[i0]! * (1 - f) + reach[i1]! * f;
}

function makeDynamicMesh(
  count: number,
  map: THREE.DataTexture,
  renderOrder: number,
  flame: boolean,
) {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage),
  );
  g.setAttribute(
    "color",
    new THREE.BufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage),
  );
  g.setAttribute(
    "uv",
    new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage),
  );
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    vertexColors: true,
    toneMapped: false,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: true,
  });
  material.forceSinglePass = true;
  if (flame) preserveFlameCoverage(material);
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
}

// Layered anisotropic coronal plasma texture: smooth flowing vertical curtains
// and magnetic filaments in both luminance and alpha so sheets read as torn
// incandescent solar plasma rather than solid cones or fireballs.
function plasmaSkin(): THREE.DataTexture {
  const n = 128;
  const cells = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const v = y / (n - 1);
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const a = u * tau;
      const b = v * tau;
      const warp =
        0.24 * Math.sin(a * 2 + b * 1 + 0.6 * Math.cos(a * 3 - b * 2)) +
        0.13 * Math.cos(a * 5 - b * 3);
      const curtain =
        0.5 +
        0.34 * Math.sin((u + warp) * tau * 3) +
        0.22 * Math.sin((u * 2 - warp * 1.4) * tau * 3 + b * 2) +
        0.16 * Math.cos(a * 7 + b * 3 + warp * 5);
      const ridge = clamp(curtain, 0, 1);
      const filament = Math.pow(
        clamp(0.5 + 0.5 * Math.sin((u * 4 + warp * 1.9) * tau + Math.sin(b * 2) * 1.2), 0, 1),
        3.2,
      );
      const shred = 0.5 + 0.5 * Math.sin(a * 9 - b * 4 + 1.7 * Math.cos(a * 4 + b * 5));
      const density = clamp(ridge * 0.68 + filament * 0.56 + shred * 0.14 - 0.16, 0, 1);
      const hot = clamp(ridge * 0.45 + filament * 0.85, 0, 1);
      const i = (y * n + x) * 4;
      cells[i] = Math.round(clamp(205 + 50 * hot, 0, 255));
      cells[i + 1] = Math.round(clamp(108 + 142 * Math.pow(hot, 0.82), 0, 255));
      cells[i + 2] = Math.round(clamp(24 + 205 * Math.pow(hot, 2.2), 0, 255));
      cells[i + 3] = Math.round(clamp(Math.pow(density, 0.88) * 255, 0, 255));
    }
  }
  const map = new THREE.DataTexture(cells, n, n);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

// Organic scorched stone veil with thin ember fracture filaments for fast
// post-wave cooling on the floor — zero 3D rock chunks or explosion debris.
function scorchSkin(): THREE.DataTexture {
  const n = 96;
  const cells = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const v = y / (n - 1);
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const a = u * tau;
      const b = v * tau;
      const mottled =
        0.5 +
        0.28 * Math.sin(a * 3 + Math.cos(b * 2 + a * 2)) +
        0.18 * Math.cos(a * 7 - b * 5) +
        0.12 * Math.sin(a * 11 + b * 7);
      const crack = Math.pow(
        clamp(1 - Math.abs(Math.sin(a * 5 + 1.2 * Math.sin(b * 3 + a * 2))), 0, 1),
        6,
      );
      const val = clamp(0.62 + 0.38 * mottled + 0.25 * crack, 0, 1);
      const alpha = clamp(0.42 + 0.58 * mottled + 0.28 * crack, 0, 1);
      const i = (y * n + x) * 4;
      cells[i] = Math.round(val * 255);
      cells[i + 1] = Math.round(val * 255);
      cells[i + 2] = Math.round(val * 255);
      cells[i + 3] = Math.round(alpha * 255);
    }
  }
  const map = new THREE.DataTexture(cells, n, n);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

export interface SunFireFrame {
  t: number;
  height: number;
  body: number;
  crown: number;
  plunge: number;
  opacity: number;
  reduced: boolean;
  crowd: number;
  wallReach?: ArrayLike<number>;
}

export class SunFire {
  private reduced = false;
  private lastWallReach: ArrayLike<number> = DEFAULT_WALL_REACH;
  private lastCrowd = 0;
  readonly rays = makeDynamicMesh(RAYS_VERTS, plasmaSkin(), 4, true);
  readonly ash = makeDynamicMesh(SCORCH_VERTS, scorchSkin(), 3, false);

  constructor() {
    this.rays.name = "Sun seal";
    this.ash.name = "Sun scorch";

    // Static index topology for `rays`: wave + sheets + filaments + rising wisps.
    const indices: number[] = [];
    // 1) Wave & pre-flare radial grid
    for (let i = 0; i < WAVE_AZ; i++) {
      for (let j = 0; j < WAVE_RINGS - 1; j++) {
        const a = j * WAVE_COLS + i;
        const b = a + 1;
        const c = a + WAVE_COLS;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    // 2) Broad descending plasma sheets
    const sheetBase = WAVE_VERTS;
    for (let s = 0; s < SHEET_COUNT; s++) {
      const start = sheetBase + s * SHEET_U * SHEET_V;
      for (let v = 0; v < SHEET_V - 1; v++) {
        for (let u = 0; u < SHEET_U - 1; u++) {
          const a = start + v * SHEET_U + u;
          const b = a + 1;
          const c = a + SHEET_U;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }
    // 3) Curling coronal plasma filaments
    const filBase = sheetBase + SHEET_VERTS;
    for (let f = 0; f < FILAMENT_COUNT; f++) {
      const start = filBase + f * FILAMENT_SEGS * 2;
      for (let k = 0; k < FILAMENT_SEGS - 1; k++) {
        const a = start + k * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    // 4) Weightless rising thermal plasma wisps
    const wispBase = filBase + FILAMENT_VERTS;
    for (let w = 0; w < WISP_COUNT; w++) {
      const start = wispBase + w * WISP_SEGS * 2;
      for (let k = 0; k < WISP_SEGS - 1; k++) {
        const a = start + k * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    this.rays.geometry.setIndex(indices);

    // Static index topology for `ash`: wall-clipped scorched ground imprint.
    const scorchIdx: number[] = [];
    for (let i = 0; i < SCORCH_AZ; i++) {
      for (let j = 0; j < SCORCH_RINGS - 1; j++) {
        const a = j * SCORCH_COLS + i;
        const b = a + 1;
        const c = a + SCORCH_COLS;
        const d = c + 1;
        scorchIdx.push(a, c, b, b, c, d);
      }
    }
    this.ash.geometry.setIndex(scorchIdx);
  }

  // Simulation confirms damage at t = 0 after the effects pass. Snap the
  // plasma flood to exact contact even if a slow frame bridged the descent.
  contact(height: number, body: number, crown: number) {
    if (!this.reduced) {
      this.writeRays(0, height, body, crown, 1, 1, false, this.lastCrowd, this.lastWallReach);
      this.rays.geometry.getAttribute("position").needsUpdate = true;
      this.rays.geometry.getAttribute("color").needsUpdate = true;
      this.rays.geometry.getAttribute("uv").needsUpdate = true;
    }
  }

  private writeRays(
    t: number,
    height: number,
    body: number,
    crown: number,
    plunge: number,
    opacity: number,
    reduced: boolean,
    crowd: number,
    wallReach: ArrayLike<number>,
  ) {
    const pos = this.rays.geometry.getAttribute("position");
    const col = this.rays.geometry.getAttribute("color");
    const uv = this.rays.geometry.getAttribute("uv");

    const footprint = footprintFor(body);
    const crowdAlpha = 1 - 0.3 * crowd;
    const crowdReach = 1 - 0.22 * crowd;
    const motion = reduced ? 0 : 1;

    // --- 1. Unmistakable footprint pre-flare (t = -0.33..0) + intense luminous ground wave (t = 0..0.98) ---
    const preOn = ease(t, -0.33, -0.25);
    const preRamp = ease(t, -0.33, -0.135);
    const preHeat = preOn * (1 - ease(t, 0.04, 0.22));
    const waveLife = ease(t, -0.025, 0.02) * (1 - ease(t, 0.24, 0.96));
    const waveProg = reduced ? ease(t, 0, 0.34) : 1 - (1 - ease(t, 0, 0.36)) ** 2.4;
    const maxWaveR = clamp(2.15 + 0.55 * footprint, 2.2, 2.95) * crowdReach;
    const preOuter = footprint * (1.08 - 0.14 * preRamp + (reduced ? 0 : 0.05 * Math.sin(t * 28)));
    const frontR = footprint * 0.42 + (maxWaveR - footprint * 0.42) * waveProg;
    const cool = ease(t, 0.18, 0.88);
    const scorchCool = ease(t, 0.34, 0.96);

    for (let j = 0; j < WAVE_RINGS; j++) {
      const f = j / (WAVE_RINGS - 1);
      for (let i = 0; i < WAVE_COLS; i++) {
        const u = i / WAVE_AZ;
        const a = u * tau;
        const wall = Math.max(0.28, sampleWallReach(wallReach, a) - 0.06);
        const ripple =
          motion *
          (0.055 * Math.sin(a * 5 + t * 11) + 0.032 * Math.cos(a * 9 - t * 16)) *
          (0.25 + 0.75 * f);
        // Seamlessly morph radial grid from tight enemy footprint (pre-flare) to wide luminous wave.
        const targetR = t < 0 ? preOuter * (0.04 + 0.96 * f) : frontR * (0.04 + 1.06 * f);
        const r = Math.min(wall, Math.max(0.02, targetR * (1 + ripple)));

        // Subtle upward lip curl at the advancing luminous wave crest.
        const crestBand = Math.exp(-(((f - 0.84) / 0.14) ** 2));
        const preRing = Math.exp(-(((f - 0.82) / 0.16) ** 2));
        const corePool = 1 - ease(f, 0.12, 0.92);
        const y =
          0.026 +
          (t >= 0
            ? crestBand * waveLife * (1 - cool * 0.85) * (reduced ? 0.02 : 0.095)
            : preRing * preHeat * (reduced ? 0.01 : 0.035));

        const idx = j * WAVE_COLS + i;
        const wx = Math.sin(a) * r;
        const wz = Math.cos(a) * r;
        pos.setXYZ(idx, wx, y, wz);
        // Planar world-space UVs advected radially outward avoid any polar pinch at the footprint center.
        const flow = r > 0.001 ? (r - t * 1.65 * motion) / r : 1;
        uv.setXY(idx, wx * 0.42 * flow + 0.5, wz * 0.42 * flow + 0.5);

        // Pre-flare: crisp golden footprint pool + luminous solar rim;
        // Post-contact: intense luminous crest + flooding wash -> fast scorched amber falloff.
        const preAlpha = preHeat * (0.34 * corePool + 0.84 * preRing) * (1 - ease(f, 0.94, 1));
        const waveInner = (1 - ease(f, 0.0, 0.92)) * (1 - cool * 0.82) * 0.56;
        const waveCrest = crestBand * (1 - cool * 0.65) * 0.98;
        const edgeFade = 1 - ease(f, 0.92, 1.0);
        const waveAlpha = waveLife * (waveInner + waveCrest) * edgeFade;
        const alpha = clamp(
          (preAlpha + waveAlpha) * opacity * crowdAlpha * (reduced ? 0.72 : 1),
          0,
          1,
        );

        const hot = clamp(
          preHeat * (0.55 + 0.55 * preRing + 0.25 * preRamp) +
            waveLife * (waveCrest * (1.25 - 0.7 * cool) + waveInner * (0.85 - 0.65 * cool)),
          0,
          1.4,
        );
        const rCol = (1.15 + 0.75 * hot) * (1 - 0.35 * scorchCool);
        const gCol = (0.28 + 0.98 * Math.pow(clamp(hot, 0, 1.2), 1.05)) * (1 - 0.72 * scorchCool);
        const bCol = 0.02 + 0.42 * Math.pow(clamp(hot - 0.35, 0, 1), 2.1) * (1 - scorchCool);
        col.setXYZW(idx, rCol, gCol, bCol, alpha);
      }
    }

    // --- 2. Broad descending sheets of solar plasma flooding the footprint ---
    // Active right at descent onset (t = -0.145) through flood/recede (t = +0.48).
    const sheetStart = ease(t, -0.145, -0.105);
    const sheetEnd = 1 - ease(t, 0.16, 0.48);
    const sheetActive = sheetStart * sheetEnd;
    const topCeiling = Math.min(height - 0.05, Math.max(crown + 1.75, 2.65));
    const descendBottom = reduced
      ? 0.03
      : THREE.MathUtils.lerp(topCeiling - 0.15, 0.024, Math.pow(plunge, 0.82));
    const recedeTop = reduced
      ? topCeiling * 0.88
      : THREE.MathUtils.lerp(topCeiling, 0.28, ease(t, 0.03, 0.42));
    const floodFlare = ease(t, -0.02, 0.28);

    const sheetBase = WAVE_VERTS;
    for (let s = 0; s < SHEET_COUNT; s++) {
      const start = sheetBase + s * SHEET_U * SHEET_V;
      const seed = hash(s * 17 + 5);
      const outerLayer = s >= 3;
      const arcCenter =
        (s / SHEET_COUNT) * tau +
        (outerLayer ? 0.52 : 0.12) +
        motion * t * (outerLayer ? -0.42 : 0.36);
      const arcSpan = (outerLayer ? 1.95 : 1.55) + 0.35 * seed; // Wide ~90°–130° broad sheets, never a thin beam!
      const baseR = footprint * (outerLayer ? 0.66 + 0.24 * seed : 0.3 + 0.22 * seed);
      const sheetFade = sheetActive * (1 - ease(t, 0.14 + 0.09 * seed, 0.42 + 0.06 * seed));
      const crowdSheet = outerLayer ? 1 - 0.38 * crowd : 1 - 0.18 * crowd;

      for (let v = 0; v < SHEET_V; v++) {
        const vf = v / (SHEET_V - 1); // 0 = lower leading hem, 1 = upper trailing hem
        const hemWave = motion * 0.16 * (1 - vf) * Math.sin(s * 3.1 + t * 14);
        const sheetY = clamp(
          THREE.MathUtils.lerp(descendBottom, Math.max(descendBottom + 0.2, recedeTop), vf) +
            hemWave,
          0.022,
          height - 0.04,
        );
        // Bottom half flares radially outward into the floor wave upon contact!
        const skirtFlare = (1 - vf) * (1 - vf) * floodFlare * (0.48 + 0.42 * seed) * crowdReach;
        const heightPinch = 1 + 0.16 * Math.sin(vf * Math.PI + s);

        for (let u = 0; u < SHEET_U; u++) {
          const uf = u / (SHEET_U - 1);
          const edgeU = Math.sin(uf * Math.PI); // Soft feathered curtain sides
          const angle =
            arcCenter +
            (uf - 0.5) * arcSpan +
            motion * 0.18 * Math.sin(vf * 4.2 - t * 11 + s * 2.1);
          const billow =
            motion * 0.14 * footprint * Math.sin(uf * 5.2 + vf * 3.6 - t * 13 + s * 1.9);
          const wall = Math.max(0.24, sampleWallReach(wallReach, angle) - 0.08);
          const r = Math.min(wall, Math.max(0.14, baseR * heightPinch + skirtFlare + billow));

          const idx = start + v * SHEET_U + u;
          pos.setXYZ(idx, Math.sin(angle) * r, sheetY, Math.cos(angle) * r);
          // Scroll UV downwards as plasma pours into the floor
          uv.setXY(idx, uf * 1.35 + s * 0.29, vf * 1.1 + t * 2.6 * motion + seed);

          const bottomEdge = ease(vf, 0.0, 0.14);
          const topEdge = 1 - ease(vf, 0.72, 1.0);
          const verticalMask = (0.35 + 0.65 * bottomEdge) * topEdge;
          const alpha =
            sheetFade <= 0.001
              ? 0
              : clamp(
                  sheetFade *
                    edgeU *
                    verticalMask *
                    opacity *
                    crowdSheet *
                    (outerLayer ? 0.52 : 0.72) *
                    (reduced ? 0.55 : 1),
                  0,
                  0.88,
                );
          // Rich molten solar plasma: hot amber-gold near lower flood, copper-orange higher & outer
          const heat = (1 - 0.55 * vf) * (outerLayer ? 0.78 : 1.05) * (1 - 0.45 * cool);
          col.setXYZW(
            idx,
            1.1 + 0.85 * heat,
            0.3 + 0.92 * heat * heat,
            0.03 + 0.34 * Math.pow(clamp(heat - 0.25, 0, 1), 2.4),
            alpha,
          );
        }
      }
    }

    // --- 3. Curling coronal filaments (pre-flare wisps + descending spirals + outward wave curls) ---
    const filBase = sheetBase + SHEET_VERTS;
    const activeFilaments = Math.max(6, Math.round(FILAMENT_COUNT * (1 - 0.4 * crowd)));
    for (let f = 0; f < FILAMENT_COUNT; f++) {
      const start = filBase + f * FILAMENT_SEGS * 2;
      const seed = hash(f * 23 + 11);
      const seed2 = hash(f * 37 + 3);
      const preWisp = f < 4;
      const enabled = f < activeFilaments && (!reduced || f < 4);
      const filStart = preWisp ? ease(t, -0.29, -0.21) : ease(t, -0.15, -0.09);
      const filEnd = 1 - ease(t, 0.18 + 0.1 * seed, 0.44 + 0.12 * seed2);
      const filLife = enabled ? filStart * filEnd : 0;

      const baseAngle = (f / FILAMENT_COUNT) * tau + seed * 0.4;
      const dir = f % 2 === 0 ? 1 : -1;
      const whip = ease(t, -0.02, 0.36);

      for (let k = 0; k < FILAMENT_SEGS; k++) {
        const s = k / (FILAMENT_SEGS - 1);
        const curlWave = Math.sin(s * Math.PI * 2.2 + f * 1.7 - motion * t * 9);
        const angle =
          baseAngle +
          dir * (s * (1.55 + 0.85 * seed) + whip * 1.15 + motion * t * 2.1) +
          0.38 * curlWave;
        const wall = Math.max(0.24, sampleWallReach(wallReach, angle) - 0.08);

        let r: number;
        let y: number;
        if (preWisp && t < -0.06) {
          // Early footprint curling solar wisps rising gently off the pre-flare rim
          r = Math.min(wall, footprint * (0.7 + 0.28 * seed + 0.22 * Math.sin(s * Math.PI)));
          y = 0.03 + s * (0.36 + 0.28 * seed2) * ease(t, -0.29, -0.14);
        } else {
          // Descending helical filaments that curl outward into solar loops above the ground wave
          const descendR =
            footprint * (0.44 + 0.48 * seed + 0.18 * curlWave) + (1 - s) * 0.26 * footprint;
          const waveCurlR =
            footprint * 0.42 +
            (maxWaveR * (0.68 + 0.28 * seed2) - footprint * 0.42) * (0.28 + 0.72 * s) * whip;
          r = Math.min(wall, THREE.MathUtils.lerp(descendR, waveCurlR, whip));
          const highY = THREE.MathUtils.lerp(
            descendBottom + 0.04,
            Math.min(topCeiling, descendBottom + 1.65 + 0.55 * seed),
            s,
          );
          const loopY =
            0.04 +
            Math.sin(s * Math.PI) *
              (0.38 + 0.52 * seed + 0.12 * curlWave) *
              (1 - 0.45 * ease(t, 0.22, 0.54));
          y = clamp(THREE.MathUtils.lerp(highY, loopY, whip), 0.028, height - 0.05);
        }

        const taper = Math.sin(s * Math.PI);
        const halfW =
          filLife <= 0.001
            ? 0
            : (0.06 + 0.08 * seed2) * footprint * taper * (1 - 0.35 * ease(t, 0.22, 0.52));
        const sinA = Math.sin(angle);
        const cosA = Math.cos(angle);
        const twist = s * 2.4 + f;
        const nx = cosA * Math.cos(twist) * halfW;
        const ny = Math.sin(twist) * halfW * 0.85;
        const nz = -sinA * Math.cos(twist) * halfW;
        const cx = sinA * r;
        const cz = cosA * r;

        const alpha = clamp(
          filLife * taper * opacity * crowdAlpha * (reduced ? 0.5 : 0.88),
          0,
          0.95,
        );
        const hot = (0.7 + 0.6 * (1 - s * 0.45)) * (1 - 0.55 * cool);
        const rCol = 1.25 + 0.75 * hot;
        const gCol = 0.35 + 0.92 * hot;
        const bCol = 0.04 + 0.35 * Math.pow(clamp(hot - 0.3, 0, 1), 2);

        const idx = start + k * 2;
        pos.setXYZ(idx, cx - nx, Math.max(0.024, y - ny), cz - nz);
        pos.setXYZ(idx + 1, cx + nx, Math.max(0.024, y + ny), cz + nz);
        uv.setXY(idx, 0.18 + seed * 0.3, s * 1.4 - t * 2.1 * motion);
        uv.setXY(idx + 1, 0.42 + seed * 0.3, s * 1.4 - t * 2.1 * motion);
        col.setXYZW(idx, rCol, gCol, bCol, alpha);
        col.setXYZW(idx + 1, rCol * 0.88, gCol * 0.74, bCol * 0.5, alpha * 0.75);
      }
    }

    // --- 4. Weightless rising thermal plasma wisps during fast dissipation (zero explosion debris!) ---
    const wispBase = filBase + FILAMENT_VERTS;
    const activeWisps = reduced ? 0 : Math.max(6, Math.round(WISP_COUNT * (1 - 0.45 * crowd)));
    for (let w = 0; w < WISP_COUNT; w++) {
      const start = wispBase + w * WISP_SEGS * 2;
      const seed = hash(w * 29 + 7);
      const seed2 = hash(w * 43 + 19);
      const age = t - (0.06 + 0.24 * seed);
      const life =
        w < activeWisps && age > 0 && age < 0.72
          ? ease(age, 0, 0.1) * (1 - ease(age, 0.28, 0.72))
          : 0;
      const angle = w * 2.399963 + seed * 0.8;
      const wall = Math.max(0.24, sampleWallReach(wallReach, angle) - 0.08);
      const r0 = Math.min(wall, footprint * (0.2 + 0.95 * seed2));
      const baseY = 0.05 + age * (0.55 + 0.55 * seed);
      const len = (0.14 + 0.18 * seed2) * (0.5 + 0.5 * life);
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      for (let k = 0; k < WISP_SEGS; k++) {
        const s = k / (WISP_SEGS - 1);
        const sway = Math.sin(age * 9 + s * 3.4 + w) * 0.06;
        const y = Math.min(height - 0.08, baseY + s * len);
        const cx = sinA * r0 + cosA * sway;
        const cz = cosA * r0 - sinA * sway;
        const halfW = life <= 0.001 ? 0 : (0.016 + 0.014 * seed) * Math.sin(s * Math.PI);
        const alpha = clamp(life * Math.sin(s * Math.PI) * opacity * crowdAlpha * 0.65, 0, 0.75);
        const ember = 1 - ease(age, 0.12, 0.68);
        const idx = start + k * 2;
        pos.setXYZ(idx, cx - cosA * halfW, y, cz + sinA * halfW);
        pos.setXYZ(idx + 1, cx + cosA * halfW, y, cz - sinA * halfW);
        uv.setXY(idx, 0.2, s);
        uv.setXY(idx + 1, 0.5, s);
        col.setXYZW(idx, 1.35 * ember, 0.45 * ember * ember, 0.04 * ember, alpha);
        col.setXYZW(idx + 1, 1.15 * ember, 0.28 * ember * ember, 0.02 * ember, alpha * 0.7);
      }
    }
  }

  private writeScorch(
    t: number,
    body: number,
    opacity: number,
    crowd: number,
    wallReach: ArrayLike<number>,
  ) {
    const pos = this.ash.geometry.getAttribute("position");
    const col = this.ash.geometry.getAttribute("color");
    const uv = this.ash.geometry.getAttribute("uv");

    const footprint = footprintFor(body);
    const crowdReach = 1 - 0.2 * crowd;
    const appear = ease(t, 0.0, 0.14);
    const vanish = 1 - ease(t, 0.42, 1.05);
    const ember = ease(t, 0.0, 0.08) * (1 - ease(t, 0.16, 0.68));
    const maxR = clamp(1.35 * footprint, 1.15, 1.85) * crowdReach;

    for (let j = 0; j < SCORCH_RINGS; j++) {
      const f = j / (SCORCH_RINGS - 1);
      for (let i = 0; i < SCORCH_COLS; i++) {
        const u = i / SCORCH_AZ;
        const a = u * tau;
        const wall = Math.max(0.24, sampleWallReach(wallReach, a) - 0.05);
        const ragged = 0.86 + 0.14 * Math.sin(a * 5 + 1.2) + 0.08 * Math.cos(a * 9);
        const r = Math.min(wall, maxR * ragged * (0.04 + 0.96 * f));
        const idx = j * SCORCH_COLS + i;
        const sx = Math.sin(a) * r;
        const sz = Math.cos(a) * r;
        pos.setXYZ(idx, sx, 0.019, sz);
        uv.setXY(idx, sx * 0.55 + 0.5, sz * 0.55 + 0.5);

        const radialFade = 1 - ease(f, 0.62, 1.0);
        const rimCrack = Math.exp(-(((f - 0.66) / 0.2) ** 2));
        const alpha = clamp(appear * vanish * radialFade * opacity * 0.78, 0, 0.82);
        // Dark charred soot body with cooling ember veins near the scorched rim
        const glow = ember * (0.28 + 0.85 * rimCrack);
        col.setXYZW(
          idx,
          0.03 + 1.15 * glow,
          0.015 + 0.28 * glow * glow,
          0.01 + 0.025 * glow * glow,
          alpha,
        );
      }
    }
  }

  update(frame: SunFireFrame) {
    const { t, height, body, crown, plunge, opacity, reduced, crowd } = frame;
    const wallReach = frame.wallReach ?? DEFAULT_WALL_REACH;
    this.reduced = reduced;
    this.lastWallReach = wallReach;
    this.lastCrowd = crowd;

    this.rays.visible = t >= -0.335 && t < 0.98;
    if (this.rays.visible) {
      this.rays.material.opacity = opacity * ease(t, -0.335, -0.28);
      this.writeRays(t, height, body, crown, plunge, 1, reduced, crowd, wallReach);
      this.rays.geometry.getAttribute("position").needsUpdate = true;
      this.rays.geometry.getAttribute("color").needsUpdate = true;
      this.rays.geometry.getAttribute("uv").needsUpdate = true;
    }

    this.ash.visible = t >= 0 && t < 1.05;
    if (this.ash.visible) {
      this.ash.material.opacity = opacity;
      this.writeScorch(t, body, 1, crowd, wallReach);
      this.ash.geometry.getAttribute("position").needsUpdate = true;
      this.ash.geometry.getAttribute("color").needsUpdate = true;
      this.ash.geometry.getAttribute("uv").needsUpdate = true;
    }
  }
}
