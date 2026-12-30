import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import { fleshClock, fleshMotion, pulseGLSL } from "./FleshPulse";
import { BREATH_REACH, PULSE_REACH } from "./FleshTissue";
import type { FloorWear } from "./FloorWear";
import type { LocalLightGrid } from "./LocalLightGrid";

export const FLESH_BUILDER_ID = "flesh-tissue";

/** Linear pigments. Shape comes from the light, so they stay close in value. */
export const FLESH = {
  meat: [0.118, 0.013, 0.013],
  slack: [0.066, 0.008, 0.012],
  fascia: [0.16, 0.054, 0.046],
  fat: [0.17, 0.09, 0.044],
  vein: [0.03, 0.008, 0.023],
  pit: [0.014, 0.0015, 0.003],
} as const;

/** One strand map: slopes in RG, height in B, vessels in A. It repeats without
 * an edge, and two scales with different projections hide the repeat. */
let strands: THREE.DataTexture | undefined;
function strandMap(): THREE.DataTexture {
  if (strands) return strands;
  const n = 512;
  const rng = createSeededRandom("muscle strands");
  const lattice = (w: number, h: number) => {
    const values = Float32Array.from({ length: w * h }, () => rng.next());
    return (u: number, v: number) => {
      const x = u * w,
        y = v * h;
      const i = Math.floor(x),
        j = Math.floor(y);
      let a = x - i,
        b = y - j;
      a = a * a * (3 - 2 * a);
      b = b * b * (3 - 2 * b);
      const l = ((i % w) + w) % w,
        r = (l + 1) % w,
        t = (((j % h) + h) % h) * w,
        d = (t + w) % (w * h);
      const top = values[t + l]! + (values[t + r]! - values[t + l]!) * a,
        low = values[d + l]! + (values[d + r]! - values[d + l]!) * a;
      return top + (low - top) * b;
    };
  };
  const wander = lattice(4, 3),
    curl = lattice(5, 6),
    bundle = lattice(15, 2),
    fibre = lattice(46, 5),
    thread = lattice(120, 11),
    film = lattice(6, 5),
    grain = lattice(170, 170),
    crimp = lattice(9, 58);
  // Vessels run along the borders of a warped, periodic cell pattern.
  const cells = 5;
  const sites = Float32Array.from({ length: cells * cells * 2 }, () => 0.12 + 0.76 * rng.next());
  const border = (u: number, v: number) => {
    const x = u * cells,
      y = v * cells;
    const i = Math.floor(x),
      j = Math.floor(y);
    let a = 9,
      b = 9;
    for (let q = -1; q <= 1; q++)
      for (let p = -1; p <= 1; p++) {
        const k =
          ((((j + q) % cells) + cells) % cells) * cells + ((((i + p) % cells) + cells) % cells);
        const d = Math.hypot(i + p + sites[k * 2]! - x, j + q + sites[k * 2 + 1]! - y);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    return b - a;
  };
  const height = new Float32Array(n * n),
    vessel = new Float32Array(n * n);
  const ridge = (v: number) => 1 - Math.abs(2 * v - 1);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n,
        v = y / n;
      const w = u + 0.13 * (wander(u, v) - 0.5) + 0.05 * (curl(u, v) - 0.5);
      const sheet = THREE.MathUtils.smoothstep(film(u, v), 0.5, 0.68);
      const d = border(w + 0.05 * (curl(v, u) - 0.5), v + 0.11 * (curl(u, v) - 0.5));
      // Branches thin out and end. A closed net would read as cracked leather.
      const flow = THREE.MathUtils.smoothstep(film(v + 0.31, u), 0.34, 0.64);
      const calibre = 0.004 + 0.095 * flow;
      const tube = Math.sqrt(Math.max(0, 1 - (d / calibre) ** 2));
      const muscle =
        0.44 * ridge(bundle(w, v)) ** 0.7 +
        0.27 * ridge(fibre(w, v)) +
        0.13 * thread(w, v) +
        0.12 * ridge(crimp(u, v + 0.03 * wander(u, v))) * film(u + 0.5, v);
      const k = y * n + x;
      // A film flattens the strands under it. The larger vessels still lift it.
      height[k] =
        muscle * (1 - 0.72 * sheet) + 0.36 * sheet + 0.17 * tube * flow + 0.045 * grain(u, v);
      vessel[k] = tube * flow;
    }
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const right = height[y * n + ((x + 1) % n)]!,
        left = height[y * n + ((x + n - 1) % n)]!,
        below = height[((y + 1) % n) * n + x]!,
        above = height[((y + n - 1) % n) * n + x]!;
      data[k * 4] = 127.5 + 620 * (right - left);
      data[k * 4 + 1] = 127.5 + 620 * (below - above);
      data[k * 4 + 2] = 235 * height[k]!;
      data[k * 4 + 3] = 255 * vessel[k]!;
    }
  strands = new THREE.DataTexture(new Uint8Array(data.buffer), n, n);
  strands.name = "Muscle strands";
  strands.wrapS = strands.wrapT = THREE.RepeatWrapping;
  strands.generateMipmaps = true;
  strands.minFilter = THREE.LinearMipmapLinearFilter;
  strands.magFilter = THREE.LinearFilter;
  strands.anisotropy = 4;
  strands.needsUpdate = true;
  return strands;
}

const rgb = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(",")})`;

const common = /* glsl */ `
varying vec3 vRest;
varying vec3 vFleshWorld;
varying vec3 vFleshNormal;
varying vec4 vFlesh;
varying float vBeat;
`;

const fragment = /* glsl */ `
uniform sampler2D uStrands;
${common}
// Three projections of the same strands, anchored to the resting surface so
// nothing slides when it moves. Returns the surface gradient in world space.
vec4 strands(vec3 p, vec3 w, out vec2 fine) {
  vec4 x = texture2D(uStrands, p.zy);
  vec4 y = texture2D(uStrands, p.xz);
  vec4 z = texture2D(uStrands, p.xy);
  vec2 a = x.rg * 2.0 - 1.0, b = y.rg * 2.0 - 1.0, c = z.rg * 2.0 - 1.0;
  fine = x.ba * w.x + y.ba * w.y + z.ba * w.z;
  return vec4(vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z, 0.0);
}
float fleshCavity, fleshRough;
vec3 fleshWorldNormal, fleshSlope;
`;

/** The visible skin of The Flesh, on either renderer. */
export function createFleshMaterial(grid?: LocalLightGrid, wear?: FloorWear): THREE.Material {
  const map = strandMap();
  if (getShaderProgramModeRegistry().mode === "tsl")
    return requireTslBuilder<typeof import("./FleshMaterial.tsl").createFleshNodeMaterial>(
      FLESH_BUILDER_ID,
    )(map, grid, wear);
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.6,
    metalness: 0,
    envMapIntensity: 0.3,
    dithering: true,
  });
  material.name = "Living tissue";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStrands = { value: map };
    shader.uniforms.uFleshTime = fleshClock;
    shader.uniforms.uFleshMotion = fleshMotion;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 aPulse, aTaut, aFlesh;
        uniform float uFleshTime, uFleshMotion;
        ${common}
        ${pulseGLSL}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        vBeat = uFleshMotion * fleshBeat(uFleshTime, position.x, position.z, aPulse.w * 0.12);
        float swell = uFleshMotion * (0.5 + 0.5 * fleshBreath(uFleshTime, position.x, position.z));
        vec3 objectNormal = normalize(mix(normalize(normal), normalize(aTaut.xyz), vBeat));
        vFleshNormal = objectNormal;
        vFlesh = aFlesh;
        vRest = position;`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 transformed = position + aPulse.xyz * (${PULSE_REACH.toFixed(3)} * vBeat)
          - normal * (${BREATH_REACH.toFixed(3)} * aTaut.w * swell);
        vFleshWorld = transformed;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + fragment)
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec3 skin = normalize(vFleshNormal);
        vec3 w = pow(abs(skin), vec3(5.0));
        w /= w.x + w.y + w.z;
        float crease = vFlesh.x, tension = vFlesh.y, tint = vFlesh.z, burn = vFlesh.w;
        // Two scales on turned axes. The broad one bends the strands of a whole lobe.
        vec2 near, broad;
        vec3 p = vRest;
        vec3 fineSlope = strands(p * 1.05 + vec3(0.0, 0.0, tint * 0.02), w, near).xyz;
        vec3 broadSlope = strands((p.zyx + 7.3) * vec3(0.41, 0.31, 0.41), w.zyx, broad).zyx;
        float dist = length(vViewPosition);
        float close = 1.0 - smoothstep(3.5, 11.0, dist);
        // Shortened fibres bunch up. Taut membranes smooth them out again.
        float slackness = 1.0 - tension;
        float grip = 1.0 + 0.55 * vBeat;
        float ground = smoothstep(0.55, 0.9, skin.y);
        float valley = 1.0 - smoothstep(0.0, 0.42 - 0.2 * ground, crease);
        // Fluid fills the strands wherever it gathers.
        float drowned = max(0.8 * valley, 0.4 * ground);
        fleshSlope = fineSlope * (0.34 + 0.4 * slackness) * (1.0 - drowned) * grip * (0.35 + 0.65 * close)
          + broadSlope * (0.42 + 0.35 * slackness) * (1.0 - 0.5 * drowned) * grip;
        fleshSlope -= skin * dot(skin, fleshSlope);
        fleshWorldNormal = normalize(skin - fleshSlope);

        float film = smoothstep(0.36, 0.74, tension * 0.62 + broad.x * 0.6 - 0.18);
        float slit = 1.0 - smoothstep(0.015, 0.17, crease + 0.12 * (near.x - 0.4));
        vec3 flesh = mix(${rgb(FLESH.meat)}, ${rgb(FLESH.slack)}, clamp(slackness * 0.7 + 0.5 * tint - 0.2, 0.0, 1.0));
        flesh *= 0.62 + 0.95 * near.x;
        flesh = mix(flesh, ${rgb(FLESH.fascia)} * (0.72 + 0.5 * near.x), film * (0.3 + 0.38 * tension));
        // Fat gathers beside some creases, never inside them.
        float fat = smoothstep(0.08, 0.2, crease) * (1.0 - smoothstep(0.25, 0.5, crease))
          * smoothstep(0.62, 0.86, tint) * (1.0 - ground);
        flesh = mix(flesh, ${rgb(FLESH.fat)} * (0.6 + 0.7 * near.x), 0.45 * fat);
        // Vessels sit under the film: soft edges, darker where the tissue is thin.
        float vessel = smoothstep(0.12, 0.75, near.y) * (0.35 + 0.65 * film)
          + 0.8 * smoothstep(0.3, 0.9, broad.y);
        flesh = mix(flesh, ${rgb(FLESH.vein)}, clamp(vessel, 0.0, 1.0) * (0.62 + 0.16 * vBeat));
        flesh = mix(flesh, ${rgb(FLESH.pit)}, max(slit, 0.55 * valley * (0.6 + 0.4 * vBeat)));
        flesh = mix(flesh, vec3(0.022, 0.014, 0.012), burn * 0.86);
        fleshCavity = mix(0.16, 1.0, smoothstep(0.0, 0.55 + 0.14 * vBeat - 0.25 * ground, crease))
          * mix(0.62, 1.0, smoothstep(0.18, 0.52, near.x));
        // Wet films and creases, dry stretched bellies.
        fleshRough = mix(0.66, 0.31, max(film * (0.45 + 0.55 * broad.x), 0.85 * valley));
        fleshRough = clamp(fleshRough + 0.16 * (0.45 - near.x) - 0.07 * vBeat + 0.4 * burn, 0.3, 0.95);
        ${
          wear
            ? /* glsl */ `
        vec4 worn = texture2D(uFootprint, vFleshWorld.xz * uFloorScale + 0.5);
        fleshCavity *= 1.0 - ground * (0.34 * worn.r + 0.38 * smoothstep(0.68, 1.0, worn.r));
        flesh *= 1.0 - 0.3 * ground;
        fleshRough = mix(fleshRough, max(fleshRough, 0.46), ground);`
            : ""
        }
        diffuseColor.rgb = flesh * fleshCavity;
        `,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = fleshRough;")
      .replace(
        "#include <normal_fragment_maps>",
        "normal = normalize((viewMatrix * vec4(fleshWorldNormal, 0.0)).xyz);",
      );
    if (wear) {
      shader.uniforms.uFootprint = { value: wear.mask };
      shader.uniforms.uFloorScale = { value: wear.scale };
      shader.fragmentShader =
        "uniform sampler2D uFootprint;\nuniform vec2 uFloorScale;\n" + shader.fragmentShader;
    }
    if (grid) {
      shader.uniforms.uReflection = { value: grid.reflection };
      shader.uniforms.uSpill = { value: grid.map };
      shader.uniforms.uWindow = { value: grid.transform };
      shader.fragmentShader = (
        "uniform sampler2D uReflection, uSpill;\nuniform vec3 uWindow;\n" + shader.fragmentShader
      ).replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `
        // The room light is a flat map. Its slope tells where the light comes from,
        // so lobes far from the hand keep a lit side and a shaded side.
        vec2 seat = vFleshWorld.xz + skin.xz * 0.52;
        vec2 uvLight = (seat - uWindow.xy) * uWindow.z;
        float span = 0.7 * uWindow.z;
        vec4 spill = texture2D(uSpill, uvLight);
        vec3 east = texture2D(uSpill, uvLight + vec2(span, 0.0)).rgb;
        vec3 south = texture2D(uSpill, uvLight + vec2(0.0, span)).rgb;
        const vec3 luma = vec3(0.3, 0.59, 0.11);
        float here = dot(spill.rgb, luma);
        vec2 rise = vec2(dot(east, luma) - here, dot(south, luma) - here);
        vec3 toward = vec3(rise * 4.0, (here + 0.02) * clamp(1.7 - vFleshWorld.y, -1.0, 1.0)).xzy;
        toward /= length(toward) + 0.012;
        float wrap = 0.5 + 0.5 * dot(fleshWorldNormal, toward);
        spill.rgb *= 0.22 + 0.78 * smoothstep(vec3(0.0), vec3(0.031), spill.rgb);
        diffuseColor.rgb *= 1.0 - spill.a * 0.78 * smoothstep(0.55, 0.9, skin.y);
        float heightFade = 1.0 - 0.64 * smoothstep(1.2, 4.4, vFleshWorld.y);
        totalEmissiveRadiance += diffuseColor.rgb * spill.rgb
          * (4.0 + 13.0 * smoothstep(5.0, 12.0, vViewPosition.z)) * heightFade
          * mix(0.24, 1.55, wrap * wrap);
        // Light leaks through the thin edges of a lobe that has its back to it.
        vec3 look = normalize(cameraPosition - vFleshWorld);
        float rim = pow(1.0 - clamp(dot(fleshWorldNormal, look), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += vec3(0.5, 0.055, 0.03) * spill.rgb * rim * fleshCavity
          * (0.5 + 0.9 * clamp(-dot(look, toward), 0.0, 1.0));
        float plane = smoothstep(0.75, 0.95, skin.y);
        vec4 reflected = texture2D(uReflection, uvLight - fleshSlope.xz * uWindow.z * 0.74);
        float facets = 0.035 + smoothstep(0.06, 0.24, abs(fleshSlope.x + 0.55 * fleshSlope.z));
        totalEmissiveRadiance += reflected.rgb * (plane * (1.0 - smoothstep(0.36, 0.64, fleshRough))
          * facets * 1.3);
        `,
      );
    }
  };
  material.customProgramCacheKey = () =>
    `flesh-tissue-v1${grid ? "-lit" : ""}${wear ? "-worn" : ""}`;
  return material;
}
