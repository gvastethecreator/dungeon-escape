import { ACESFilmicToneMapping, SRGBColorSpace, type Texture } from "three";
import { NodeMaterial } from "three/webgpu";
import { texture, renderOutput, uv, vec2 } from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";

export function insetMaterial(source: Texture) {
  const material = new NodeMaterial();
  material.fragmentNode = renderOutput(
    texture(source, vec2(uv().x, uv().y.oneMinus())).mul(1.55),
    ACESFilmicToneMapping,
    SRGBColorSpace,
  );
  return material;
}

registerTslBuilder("key-camera", insetMaterial);
