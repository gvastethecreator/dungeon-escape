/** WebGPU half of FleshMaterial. The stages and constants follow the GLSL line by line. */
import * as THREE from "three";
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  length,
  max,
  mix,
  normalLocal,
  normalize,
  positionGeometry,
  positionView,
  pow,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  wgslFn,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { FLESH, FLESH_BUILDER_ID } from "./FleshMaterial";
import { beatWGSL, breathWGSL, fleshClock, fleshMotion } from "./FleshPulse";
import { BREATH_REACH, PULSE_REACH } from "./FleshTissue";
import type { FloorWear } from "./FloorWear";
import type { LocalLightGrid } from "./LocalLightGrid";

const fleshBeat = wgslFn(beatWGSL);
const fleshBreath = wgslFn(breathWGSL);
const tone = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);

export function createFleshNodeMaterial(
  map: THREE.Texture,
  grid?: LocalLightGrid,
  wear?: FloorWear,
): THREE.Material {
  const material = new MeshStandardNodeMaterial({
    roughness: 0.6,
    metalness: 0,
    envMapIntensity: 0.3,
    dithering: true,
  });
  material.name = "Living tissue";
  const time = uniform(0).onRenderUpdate(() => fleshClock.value);
  const motion = uniform(1).onRenderUpdate(() => fleshMotion.value);
  const rest = positionGeometry;
  const pulse = attribute("aPulse", "vec4") as Node<"vec4">;
  const taut = attribute("aTaut", "vec4") as Node<"vec4">;
  const traits = varying(attribute("aFlesh", "vec4") as Node<"vec4">);

  const beatAt = (
    fleshBeat({ t: time, x: rest.x, z: rest.z, lag: pulse.w.mul(0.12) }) as Node<"float">
  ).mul(motion);
  const swell = (fleshBreath({ t: time, x: rest.x, z: rest.z }) as Node<"float">)
    .mul(0.5)
    .add(0.5)
    .mul(motion);
  const beat = varying(beatAt);
  const bent = normalize(mix(normalize(normalLocal), normalize(taut.xyz), beatAt));
  const moved = rest
    .add(pulse.xyz.mul(beatAt.mul(PULSE_REACH)))
    .sub(normalLocal.mul(taut.w.mul(swell).mul(BREATH_REACH)));
  material.positionNode = moved;
  const anchor = varying(rest);
  const world = varying(moved);
  const skin = normalize(varying(bent));

  const planes = pow(abs(skin), vec3(5));
  const w = planes.div(planes.x.add(planes.y).add(planes.z)).toVar();
  const strands = (p: Node<"vec3">, k: Node<"vec3">) => {
    const x = texture(map, p.zy),
      y = texture(map, p.xz),
      z = texture(map, p.xy);
    const a = x.rg.mul(2).sub(1),
      b = y.rg.mul(2).sub(1),
      c = z.rg.mul(2).sub(1);
    return {
      fine: x.ba.mul(k.x).add(y.ba.mul(k.y)).add(z.ba.mul(k.z)).toVar(),
      slope: vec3(0, a.y, a.x)
        .mul(k.x)
        .add(vec3(b.x, 0, b.y).mul(k.y))
        .add(vec3(c.x, c.y, 0).mul(k.z)),
    };
  };
  const crease = traits.x,
    tension = traits.y,
    tint = traits.z,
    burn = traits.w;
  const near = strands(anchor.mul(1.05).add(vec3(0, 0, tint.mul(0.02))), w);
  const broad = strands(anchor.zyx.add(7.3).mul(vec3(0.41, 0.31, 0.41)), w.zyx);
  const close = smoothstep(3.5, 11, length(positionView)).oneMinus();
  const slackness = tension.oneMinus();
  const grip = beat.mul(0.55).add(1);
  const ground = smoothstep(0.55, 0.9, skin.y).toVar();
  const valley = smoothstep(float(0), ground.mul(-0.2).add(0.42), crease).oneMinus().toVar();
  const drowned = max(valley.mul(0.8), ground.mul(0.4)).toVar();
  const raw = near.slope
    .mul(slackness.mul(0.4).add(0.34))
    .mul(drowned.oneMinus())
    .mul(grip)
    .mul(close.mul(0.65).add(0.35))
    .add(
      broad.slope.zyx.mul(slackness.mul(0.35).add(0.42)).mul(drowned.mul(0.5).oneMinus()).mul(grip),
    );
  const slope = raw.sub(skin.mul(dot(skin, raw))).toVar();
  const normal = normalize(skin.sub(slope)).toVar();

  const film = smoothstep(
    0.36,
    0.74,
    tension.mul(0.62).add(broad.fine.x.mul(0.6)).sub(0.18),
  ).toVar();
  const slit = smoothstep(0.015, 0.17, crease.add(near.fine.x.sub(0.4).mul(0.12))).oneMinus();
  const worn = wear
    ? texture(wear.mask, world.xz.mul(uniform(wear.scale)).add(0.5))
    : vec4(0, 0, 0, 0);

  const flesh = Fn(() => {
    const c = mix(
      tone(FLESH.meat),
      tone(FLESH.slack),
      clamp(slackness.mul(0.7).add(tint.mul(0.5)).sub(0.2), 0, 1),
    )
      .mul(near.fine.x.mul(0.95).add(0.62))
      .toVar();
    c.assign(
      mix(
        c,
        tone(FLESH.fascia).mul(near.fine.x.mul(0.5).add(0.72)),
        film.mul(tension.mul(0.38).add(0.3)),
      ),
    );
    const fat = smoothstep(0.08, 0.2, crease)
      .mul(smoothstep(0.25, 0.5, crease).oneMinus())
      .mul(smoothstep(0.62, 0.86, tint))
      .mul(ground.oneMinus());
    c.assign(mix(c, tone(FLESH.fat).mul(near.fine.x.mul(0.7).add(0.6)), fat.mul(0.45)));
    const vessel = smoothstep(0.12, 0.75, near.fine.y)
      .mul(film.mul(0.65).add(0.35))
      .add(smoothstep(0.3, 0.9, broad.fine.y).mul(0.8));
    c.assign(mix(c, tone(FLESH.vein), clamp(vessel, 0, 1).mul(beat.mul(0.16).add(0.62))));
    c.assign(mix(c, tone(FLESH.pit), max(slit, valley.mul(0.55).mul(beat.mul(0.4).add(0.6)))));
    c.assign(mix(c, vec3(0.022, 0.014, 0.012), burn.mul(0.86)));
    return wear ? c.mul(ground.mul(0.3).oneMinus()) : c;
  })().toVar();
  const hollow = mix(
    float(0.16),
    float(1),
    smoothstep(float(0), beat.mul(0.14).add(0.55).sub(ground.mul(0.25)), crease),
  ).mul(mix(float(0.62), float(1), smoothstep(0.18, 0.52, near.fine.x)));
  const cavity = (
    wear
      ? hollow.mul(
          ground.mul(worn.r.mul(0.34).add(smoothstep(0.68, 1, worn.r).mul(0.38))).oneMinus(),
        )
      : hollow
  ).toVar();
  const damp = clamp(
    mix(float(0.66), float(0.31), max(film.mul(broad.fine.x.mul(0.55).add(0.45)), valley.mul(0.85)))
      .add(float(0.45).sub(near.fine.x).mul(0.16))
      .sub(beat.mul(0.07))
      .add(burn.mul(0.4)),
    0.3,
    0.95,
  );
  const rough = (wear ? mix(damp, max(damp, 0.46), ground) : damp).toVar();

  material.normalNode = normalize(cameraViewMatrix.mul(vec4(normal, 0)).xyz);
  material.roughnessNode = rough;
  const albedo = flesh.mul(cavity);
  material.colorNode = vec4(albedo, 1);
  if (grid) {
    const window = uniform(grid.transform);
    const uvLight = world.xz.add(skin.xz.mul(0.52)).sub(window.xy).mul(window.z).toVar();
    const span = window.z.mul(0.7);
    const spill = texture(grid.map, uvLight);
    const luma = vec3(0.3, 0.59, 0.11);
    const here = dot(spill.rgb, luma).toVar();
    const rise = vec2(
      dot(texture(grid.map, uvLight.add(vec2(span, 0))).rgb, luma).sub(here),
      dot(texture(grid.map, uvLight.add(vec2(0, span))).rgb, luma).sub(here),
    ).mul(4);
    const aim = vec3(rise.x, here.add(0.02).mul(clamp(float(1.7).sub(world.y), -1, 1)), rise.y);
    const toward = aim.div(length(aim).add(0.012)).toVar();
    const wrap = dot(normal, toward).mul(0.5).add(0.5);
    const light = spill.rgb
      .mul(smoothstep(vec3(0), vec3(0.031), spill.rgb).mul(0.78).add(0.22))
      .toVar();
    const lit = albedo
      .mul(
        spill.a
          .mul(0.78)
          .mul(smoothstep(0.55, 0.9, skin.y))
          .oneMinus(),
      )
      .toVar();
    material.colorNode = vec4(lit, 1);
    const look = normalize(cameraPosition.sub(world));
    const rim = pow(clamp(dot(normal, look), 0, 1).oneMinus(), 3);
    const reflected = texture(grid.reflection, uvLight.sub(slope.xz.mul(window.z).mul(0.74)));
    const facets = smoothstep(0.06, 0.24, abs(slope.x.add(slope.z.mul(0.55)))).add(0.035);
    material.emissiveNode = lit
      .mul(light)
      .mul(smoothstep(5, 12, positionView.z.negate()).mul(13).add(4))
      .mul(smoothstep(1.2, 4.4, world.y).mul(0.64).oneMinus())
      .mul(mix(float(0.24), float(1.55), wrap.mul(wrap)))
      .add(
        vec3(0.5, 0.055, 0.03)
          .mul(light)
          .mul(rim)
          .mul(cavity)
          .mul(clamp(dot(look, toward).negate(), 0, 1).mul(0.9).add(0.5)),
      )
      .add(
        reflected.rgb.mul(
          smoothstep(0.75, 0.95, skin.y)
            .mul(smoothstep(0.36, 0.64, rough).oneMinus())
            .mul(facets)
            .mul(1.3),
        ),
      );
  }
  return material;
}

registerTslBuilder(FLESH_BUILDER_ID, createFleshNodeMaterial);
