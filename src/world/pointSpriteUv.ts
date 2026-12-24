import * as THREE from "three";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";

/**
 * WebGPU has no `gl_PointCoord`: a textured point reads `uv`, and without it samples a
 * clear corner of the sprite. Every point takes the bright centre instead. WebGL must not
 * get this attribute, because there it would replace the sprite with one flat colour.
 */
export function addPointSpriteUv(geometry: THREE.BufferGeometry): void {
  if (getShaderProgramModeRegistry().mode !== "tsl") return;
  const uv = new Float32Array(geometry.getAttribute("position").count * 2).fill(0.5);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
