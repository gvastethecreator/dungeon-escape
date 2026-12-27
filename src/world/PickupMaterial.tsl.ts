import type * as THREE from "three";
import { MeshStandardNodeMaterial, type Node, type NodeBuilder } from "three/webgpu";
import {
  materialAO,
  materialColor,
  materialEmissive,
  metalness,
  mix,
  normalView,
  normalViewGeometry,
  positionView,
  positionViewDirection,
  roughness,
  smoothstep,
  vec3,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";

export function lightPickup(material: THREE.MeshStandardMaterial) {
  Object.assign(material, {
    setupLighting(this: MeshStandardNodeMaterial, builder: NodeBuilder) {
      const outgoing = MeshStandardNodeMaterial.prototype.setupLighting.call(
        this,
        builder,
      ) as Node<"vec3">;
      const view = positionViewDirection;
      const held = smoothstep(1, 1.65, positionView.length()).oneMinus();
      const key = vec3(-0.78, 0.69, 0.48).normalize();
      const direct = normalView.dot(key).max(0);
      const edge = normalViewGeometry.dot(view).saturate().oneMinus().pow(held.mul(1.6).add(2.4));
      const cavity = materialAO.oneMinus().mul(3).oneMinus().max(0.32);
      const paint = materialColor.rgb;
      const pigment = mix(vec3(paint.dot(vec3(0.22, 0.7, 0.08))), paint, 1.21).max(0);
      const light = outgoing.sub(materialEmissive).max(0).div(paint.add(0.04));
      const peak = light.r.max(light.g).max(light.b);
      const room = light.div(peak.mul(0.22).add(1));
      const metal = smoothstep(0.008, 0.105, metalness);
      const shine = normalView
        .dot(view.add(key).normalize())
        .max(0)
        .pow(mix(72, 30, roughness));
      const lift = mix(0.29, 1, held);
      const lit = pigment
        .mul(
          vec3(0.34, 0.39, 0.48)
            .add(vec3(2.38, 2.13, 1.88).mul(direct))
            .mul(lift)
            .add(vec3(0.14, 0.17, 0.21).mul(held.oneMinus()))
            .add(room.mul(mix(0.84, 0.68, held))),
        )
        .add(metal.mul(0.48).add(0.012).mul(shine).mul(room.mul(0.23).add(lift)))
        .add(materialEmissive.mul(edge.mul(0.74).add(held.oneMinus().mul(0.11))))
        .add(vec3(0.034, 0.06, 0.102).mul(edge))
        .mul(cavity);
      return lit.div(lit.mul(0.76).add(1));
    },
  });
}

registerTslBuilder("pickup-finish", lightPickup);
