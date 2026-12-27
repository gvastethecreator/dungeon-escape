import type * as THREE from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import {
  attribute,
  cameraViewMatrix,
  float,
  materialOpacity,
  min,
  normalView,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { LIQUID_SHADER_FACTORY_ID, type LiquidMotion } from "./LiquidSectionKit";

// Mirror the standard material hooks in LiquidSectionKit. World coordinates
// keep the water continuous when a pool crosses several instanced tiles.
export function createLiquidMaterialTsl(
  params: THREE.MeshStandardMaterialParameters,
  motion: LiquidMotion,
  lava: boolean,
  ice: boolean,
): THREE.MeshStandardMaterial {
  const material = new MeshStandardNodeMaterial(params);
  const t = uniform(0),
    step = uniform(motion.step),
    eye = uniform(motion.eye);
  material.userData.liquidTimeUniform = t;
  if (!ice && !lava) {
    const wave = sin(positionLocal.x.mul(1.65).add(t.mul(1.15))).add(
      sin(positionLocal.z.mul(2.2).sub(t.mul(0.82))),
    );
    material.positionNode = positionLocal.add(vec3(0, wave.mul(0.002), 0));
  }
  const p = positionWorld.xz;
  const cell = uv();
  const shared = attribute("liquidShared", "vec4");
  const ext = vec4(cell.y.oneMinus(), cell.x.oneMinus(), cell.y, cell.x).add(shared);
  const rim = min(min(ext.x, ext.y), min(ext.z, ext.w));
  const curl = sin(p.x.mul(5.3).add(p.y.mul(7)))
    .mul(0.019)
    .add(sin(p.y.mul(13).sub(p.x.mul(9))).mul(0.013));
  const flow = vec2(p.x.add(p.y.mul(0.29)), p.y.sub(p.x.mul(0.29)))
    .mul(lava ? 0.38 : 0.28)
    .add(sin(p.yx.mul(vec2(1.7, 2.3))).mul(0.034))
    .add(vec2(curl, curl.negate()).mul(0.23))
    .add(uniform(params.map!.offset));
  const bed = texture(params.map!, flow);
  const shore = rim.add(curl).add(lava ? float(0) : bed.a.sub(0.5).mul(0.095));
  const depth = smoothstep(0.01, 0.32, shore);
  material.opacityNode = materialOpacity
    .mul(smoothstep(0.012, 0.135, shore))
    .mul(depth.mul(0.34).add(0.66));
  const base = bed.rgb.mul(depth.mul(-0.74).add(1.4));
  if (lava) {
    material.colorNode = base;
    material.emissiveNode = texture(params.emissiveMap!, flow)
      .rgb.mul(uniform(0.91).onRenderUpdate(() => material.emissiveIntensity))
      .mul(depth.mul(0.64).add(0.36));
  } else {
    const grain = texture(
      params.map!,
      p.yx.mul(0.54).sub(vec2(0.009, 0.004).mul(ice ? float(0) : t)),
    );
    let ripple = grain.a.sub(bed.a).mul(0.36);
    if (!ice) {
      const wave = sin(
        p.x.mul(16).add(p.y.mul(36)).add(bed.a.mul(14)).add(grain.a.mul(14)).add(t.mul(1.16)),
      );
      ripple = ripple.add(wave.mul(grain.a.mul(0.082).add(0.022)));
      const seed = attribute("liquidDrop", "vec3");
      const drop = t.mul(0.32).add(seed.z).fract();
      const delta = cell.sub(seed.xy).length().sub(drop.mul(0.288)).abs();
      const age = t.sub(step.z).clamp(0, 1);
      const front = p.sub(step.xy).length().sub(age.mul(1.13)).abs();
      ripple = ripple
        .add(smoothstep(0, 0.016, delta).oneMinus().mul(drop.oneMinus()).mul(0.43))
        .add(smoothstep(0, 0.062, front).oneMinus().mul(age.oneMinus()).mul(0.49));
    }
    const spot = p.sub(eye.xy).mul(vec2(3, 2)).add(ripple);
    const glint = spot.dot(spot).oneMinus().max(0).mul(eye.z);
    material.colorNode = base
      .add(vec3(0.16, 0.085, 0.042).mul(glint))
      .mul(ripple.add(1))
      .add(vec3(0.014, 0.029, 0.044).mul(ripple.sub(0.057).max(0)));
    const offset = vec4(ripple, 0, bed.a.sub(0.5).mul(0.31).sub(ripple.mul(0.46)), 0);
    material.normalNode = normalView.add(cameraViewMatrix.mul(offset).xyz).normalize();
  }
  return material as unknown as THREE.MeshStandardMaterial;
}
registerTslBuilder(LIQUID_SHADER_FACTORY_ID, createLiquidMaterialTsl);
