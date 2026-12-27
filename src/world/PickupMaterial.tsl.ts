import type * as THREE from "three";
import { MeshStandardNodeMaterial, type Node, type NodeBuilder } from "three/webgpu";
import {
  materialColor,
  materialEmissive,
  metalness,
  normalView,
  normalViewGeometry,
  positionViewDirection,
  roughness,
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
      const key = vec3(-0.62, 0.75, 0.63).normalize();
      const direct = normalView.dot(key).max(0);
      const fill = normalView.dot(vec3(0.74, -0.24, 0.62)).max(0);
      const edge = normalViewGeometry.dot(view).saturate().oneMinus().pow(4);
      const shine = normalView
        .dot(view.add(key).normalize())
        .max(0)
        .pow(roughness.mul(-45).add(54));
      const base = materialColor.rgb.mul(
        vec3(1.04, 1.08, 1.14)
          .add(vec3(2.18, 2.04, 1.86).mul(direct))
          .add(fill.mul(0.86)),
      );
      const room = outgoing.sub(materialEmissive).max(0);
      const lit = base
        .add(materialColor.rgb.mul(room).div(room.mul(1.7).add(1)))
        .add(materialEmissive.mul(edge))
        .add(metalness.mul(0.5).add(0.04).mul(shine));
      return lit.div(lit.mul(0.91).add(1));
    },
  });
}

registerTslBuilder("pickup-finish", lightPickup);
