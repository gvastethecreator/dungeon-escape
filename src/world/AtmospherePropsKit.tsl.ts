/**
 * TSL / WebGPU half of the cobweb silk material (WGP-16).
 * Loaded lazily by TslMaterialModules; the WebGL boot never imports it.
 */
import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn,
  abs,
  float,
  fract,
  fwidth,
  length,
  max,
  min,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import {
  applyCobwebMaterialMetadata,
  COBWEB_SILK_SHADER_FACTORY_ID,
  type CobwebVariant,
} from "./AtmospherePropsKit";

export function makeCobwebMaterialTsl(
  color = 0xb8b4a8,
  strength = 0.22,
  variant: CobwebVariant = 0,
): MeshBasicNodeMaterial {
  const uColor = uniform(new THREE.Color(color));
  const uStrength = uniform(strength);
  const uVariant = uniform(variant);

  // Same corner coordinates and pixel coverage as COBWEB_FRAGMENT.
  const sample = Fn(() => {
    const p = uv();
    const r = length(p);
    const u = p.x.div(max(0.001, p.x.add(p.y)));
    const rib = u.mul(u.oneMinus().mul(1.3).add(7)).add(sin(u.mul(12.56)).mul(0.12));
    const t = fract(rib);
    const sag = t.mul(t.oneMinus()).mul(sin(rib.mul(3)).mul(0.065).add(0.19));
    const ring = r
      .mul(float(9).sub(r.mul(2.1)))
      .add(sag)
      .add(sin(u.mul(8).add(r.mul(3))).mul(0.23));
    const footprint = max(fwidth(p.x), fwidth(p.y));
    const width = max(uVariant.mul(0.0015).add(0.0027), footprint.mul(0.82));
    const strand = smoothstep(0, width, min(t, t.oneMinus()).mul(r).mul(0.21)).oneMinus();
    const crossThread = smoothstep(0, width, abs(fract(ring).sub(0.5)).mul(0.15)).oneMinus();
    const silk = max(strand, crossThread.mul(0.72).mul(smoothstep(0.06, 0.2, r)));
    const fade = smoothstep(0.47, 1, r)
      .oneMinus()
      .mul(smoothstep(0.011, 0.038, footprint).oneMinus());
    return vec4(vec3(uColor as any), silk.mul(uStrength).mul(fade));
  })();

  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.blending = THREE.NormalBlending;
  material.toneMapped = false;
  material.colorNode = sample.rgb;
  material.opacityNode = sample.a;
  material.alphaTest = 0.02;
  material.userData.cobwebSilkHandles = { uColor, uStrength, uVariant };
  return applyCobwebMaterialMetadata(material, "tsl", variant) as MeshBasicNodeMaterial;
}
registerTslBuilder(COBWEB_SILK_SHADER_FACTORY_ID, makeCobwebMaterialTsl);
