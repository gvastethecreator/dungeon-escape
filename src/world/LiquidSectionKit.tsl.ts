import { FLOOR_UV_SCALE } from "./TextureTreatment";
import type * as THREE from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import {
  attribute,
  cameraPosition,
  step,
  mix,
  materialOpacity,
  min,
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
  const t = uniform(0);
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
  if (lava) {
    const shore = rim.add(curl);
    const depth = smoothstep(0.01, 0.32, shore);
    material.opacityNode = materialOpacity
      .mul(smoothstep(0.012, 0.135, shore))
      .mul(depth.mul(0.34).add(0.66));
    const base = bed.rgb.mul(depth.mul(-0.74).add(1.4));
    material.colorNode = base;
    material.emissiveNode = texture(params.emissiveMap!, flow)
      .rgb.mul(uniform(0.91).onRenderUpdate(() => material.emissiveIntensity))
      .mul(depth.mul(0.64).add(0.36));
  } else {
    const hand = uniform(motion.hand),
      lamp = uniform(motion.lamp);
    const room = attribute("liquidRoom", "vec4");
    const tile = attribute("liquidTile", "vec4");
    const address = tile.xy.add(cell).add(tile.zw.mul(cell.yx)).mul(FLOOR_UV_SCALE);
    const gaze = p.sub(cameraPosition.xz),
      range = gaze.length(),
      dir = gaze.div(range.max(0.001));
    const side = vec2(dir.y.negate(), dir.x);
    const fine = texture(params.map!, p.yx.mul(0.48).sub(uniform(params.map!.offset).yx));
    function wake(foot: THREE.Vector3, noise: typeof fine.r) {
      const source = uniform(foot),
        age = t.sub(source.z).clamp(0, 1),
        offset = p.sub(source.xy);
      const d = offset.length(),
        delta = d.sub(age.mul(1.15)).add(noise.sub(0.5).mul(0.018));
      return offset
        .div(d.add(0.01))
        .mul(sin(delta.mul(69)))
        .mul(smoothstep(0, 0.086, delta.abs()).oneMinus())
        .mul(age.oneMinus())
        .mul(0.32);
    }
    const ripple = ice
      ? bed.rg.sub(0.5).mul(0.026)
      : bed.rg
          .sub(0.5)
          .mul(0.61)
          .add(fine.gr.sub(0.5).mul(0.28))
          .add(wake(motion.step, fine.r))
          .add(wake(motion.wake, fine.g));
    const chop = vec2(ripple.dot(side), ripple.dot(dir));
    const shore = rim
      .add(curl)
      .add(sin(p.x.mul(3).add(p.y.mul(2))).mul(0.027))
      .add(texture(params.map!, p.mul(0.31)).b.sub(0.5).mul(0.082));
    const depth = smoothstep(0.045, 0.24, shore),
      line = smoothstep(0.036, 0.122, shore),
      wet = smoothstep(0, 0.04, shore.add(0.006)).mul(smoothstep(0, 0.038, rim));
    const ray = dir.add(ripple.mul(0.55));
    const hit = mix(room.xy, room.zw, step(vec2(0), ray))
      .sub(p)
      .div(ray.add(0.00001));
    const dist = min(hit.x, hit.y);
    const wallHit = p.add(ray.mul(dist));
    const height = dist.mul(hand.z.div(range.max(0.03)).add(chop.y.mul(0.68)).max(0.01));
    const wallUv = vec2(hit.x.lessThan(hit.y).select(wallHit.y, wallHit.x), height);
    const wall = texture(motion.wall, wallUv.mul(vec2(0.16, 0.19))).rgb;
    const fresnel = smoothstep(0.3, 6, range.add(chop.y.mul(3)))
      .mul(0.64)
      .add(0.09);
    const lampOffset = p.sub(lamp.xy);
    const lit = hand.w
      .div(range.mul(range).mul(0.26).add(1))
      .add(lamp.w.div(lampOffset.dot(lampOffset).add(1)));
    const warmth = uniform(motion.flame),
      light = vec3(0.053, 0.072, 0.091).add(warmth.mul(lit).mul(1.45));
    const slab = texture(
      motion.floor,
      address.add(ripple.mul(0.048).mul(line)).add(dir.mul(0.032).mul(depth)),
    ).rgb;
    const tint = uniform(motion.tint);
    const bottom = slab
      .mul(light)
      .mul(mix(vec3(0.44), tint, line))
      .mul(depth.oneMinus());
    const mirror = wall
      .add(0.012)
      .mul(light)
      .mul(fresnel)
      .mul(smoothstep(2.85, 3.8, height).mul(0.84).oneMinus());
    const flash = smoothstep(0.16, 0.35, chop.y.add(smoothstep(2, 7, range).mul(0.055)));
    function streak(source: typeof hand, spread: number) {
      const axis = source.xy.sub(cameraPosition.xz);
      const direction = axis.div(axis.length().max(0.001)),
        offset = p.sub(source.xy);
      const across = offset.dot(vec2(direction.y.negate(), direction.x)),
        along = offset.dot(direction);
      const x = across.div(along.abs().mul(0.024).add(0.041)).add(chop.x.mul(5.8));
      const y = along.div(spread).add(chop.y.mul(6.4));
      return source.w.div(
        x
          .mul(x)
          .mul(3)
          .add(y.mul(y).mul(3))
          .add(along.mul(along).mul(0.32 / (spread * spread)))
          .add(1),
      );
    }
    let surface = mirror
      .add(vec3(0.022, 0.033, 0.041).mul(flash))
      .add(
        warmth.mul(streak(hand, ice ? 0.12 : 1.14).add(streak(lamp, ice ? 0.09 : 0.52))).mul(2.45),
      )
      .add(uniform(motion.keyTint).mul(streak(uniform(motion.key), 0.28)))
      .add(vec3(1, 0.19, 0.048).mul(streak(uniform(motion.eye), 0.19)));
    if (ice) {
      const vein = texture(params.map!, flow.add(dir.mul(0.028))).b;
      surface = surface.add(
        vec3(0.38, 0.67, 0.84)
          .mul(light)
          .mul(vein.mul(0.49).add(bed.a.mul(0.85)).add(0.052)),
      );
    } else {
      const film = smoothstep(0.51, 0.72, bed.b.mul(0.67).add(fine.b.mul(0.33)));
      surface = surface.add(
        tint
          .mul(light)
          .mul(uniform(motion.slime))
          .mul(film.mul(depth.mul(0.92).oneMinus()).mul(0.39).add(0.069)),
      );
    }
    const color = bottom.add(surface.mul(mix(0.19, 1, line)));
    material.colorNode = color;
    material.fragmentNode = vec4(color, wet.mul(mix(0.63, 1, line)));
  }
  return material as unknown as THREE.MeshStandardMaterial;
}
registerTslBuilder(LIQUID_SHADER_FACTORY_ID, createLiquidMaterialTsl);
