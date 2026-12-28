import { reliefGLSL } from "./SurfaceWear";
import { shaftGLSL } from "./WaterReflection";
import { FLOOR_UV_SCALE, floorFragment, floorUniforms, type FloorWear } from "./FloorWear";
import type { LocalLightGrid } from "./LocalLightGrid";
import { floodMarkGlsl } from "./SunkenDetail";
import * as THREE from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

export type SeamMode = "none" | "mirror" | "edge-blend";

/** One texture repeat spans about 1.6 world cells, avoiding a stamped tile grid. */
export const DUNGEON_SURFACE_WORLD_UV_SCALE = 0.62;
export { FLOOR_UV_SCALE };

/** ShaderProgramMode factory id for the dungeon surface treatment. */
export const ROOM_RELIEF_FACTORY_ID = "room-surface:relief";
export const DUNGEON_SURFACE_SHADER_FACTORY_ID = "dungeon-surface";

const DUNGEON_SURFACE_GLSL_CACHE_KEY = "dungeon-surface-v4";

export type DungeonSurfaceMaterial = THREE.MeshStandardMaterial | MeshStandardNodeMaterial;

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerDungeonSurfaceShaderFactory(
  registry = getShaderProgramModeRegistry(),
): void {
  registry.register({
    id: DUNGEON_SURFACE_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerDungeonSurfaceShaderFactory();
onShaderProgramModeRegistryChange(registerDungeonSurfaceShaderFactory);

interface LinkedTextureState {
  linked: Set<THREE.Texture>;
  seamMode: SeamMode;
  resolvedImage?: unknown;
  sourcePath: string;
}

function state(texture: THREE.Texture): LinkedTextureState | undefined {
  return texture.userData.linkedTextureState as LinkedTextureState | undefined;
}

function imageSize(image: CanvasImageSource): { width: number; height: number } {
  if (
    image instanceof HTMLImageElement ||
    image instanceof HTMLCanvasElement ||
    image instanceof ImageBitmap
  ) {
    return { width: image.width, height: image.height };
  }
  const video = image as HTMLVideoElement;
  return { width: video.videoWidth || 0, height: video.videoHeight || 0 };
}

function mirroredCanvas(image: CanvasImageSource): HTMLCanvasElement {
  const { width, height } = imageSize(image);
  const half = Math.max(64, Math.min(512, Math.max(width, height)));
  const canvas = document.createElement("canvas");
  canvas.width = half * 2;
  canvas.height = half * 2;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.imageSmoothingEnabled = false;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(image, 0, 0, half, half);
  context.setTransform(-1, 0, 0, 1, half * 2, 0);
  context.drawImage(image, 0, 0, half, half);
  context.setTransform(1, 0, 0, -1, 0, half * 2);
  context.drawImage(image, 0, 0, half, half);
  context.setTransform(-1, 0, 0, -1, half * 2, half * 2);
  context.drawImage(image, 0, 0, half, half);
  return canvas;
}

/** Join the boundary without reflecting a second copy of either strip.
 * Each side keeps its own interior detail as the seam weight falls to zero. */
export function edgeBlendSeamlessRgba(
  data: Uint8ClampedArray,
  size: number,
  blendRatio = 0.045,
): void {
  const width = Math.min(Math.floor(size / 2), Math.max(2, Math.round(size * blendRatio)));
  function join(along: number, across: number) {
    for (let i = 0; i < size; i++) {
      for (let k = 0; k < width; k++) {
        const t = k / Math.max(1, width - 1);
        const weight = 0.5 * (1 - t * t * (3 - 2 * t));
        for (let channel = 0; channel < 3; channel++) {
          const a = i * along + k * across + channel;
          const b = i * along + (size - 1 - k) * across + channel;
          const delta = (data[b]! - data[a]!) * weight;
          data[a] = data[a]! + delta;
          data[b] = data[b]! - delta;
        }
      }
    }
  }
  join(size * 4, 4);
  join(4, size * 4);
}

/** Mean RGB mismatch across opposite borders; zero is a perfect wrap. */
export function textureEdgeMismatchRgba(data: Uint8ClampedArray, size: number): number {
  let error = 0;
  let samples = 0;
  for (let offset = 0; offset < size; offset += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const left = offset * size * 4 + channel;
      const right = (offset * size + size - 1) * 4 + channel;
      const top = offset * 4 + channel;
      const bottom = ((size - 1) * size + offset) * 4 + channel;
      error += Math.abs(data[left]! - data[right]!);
      error += Math.abs(data[top]! - data[bottom]!);
      samples += 2;
    }
  }
  return samples > 0 ? error / samples : 0;
}

export function edgeBlendSeamlessCanvas(
  image: CanvasImageSource,
  blendRatio = 0.045,
): HTMLCanvasElement {
  const { width: srcW, height: srcH } = imageSize(image);
  const size = Math.max(64, Math.min(512, Math.max(srcW, srcH) || 256));
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return canvas;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, size, size);
  const imageData = context.getImageData(0, 0, size, size);
  // Baked maps already match at the border. Keep their edge detail intact.
  if (textureEdgeMismatchRgba(imageData.data, size) > 2) {
    edgeBlendSeamlessRgba(imageData.data, size, blendRatio);
  }
  context.putImageData(imageData, 0, 0);
  return canvas;
}

function applySeamTreatment(image: CanvasImageSource, mode: SeamMode): CanvasImageSource {
  if (typeof document === "undefined") return image;
  if (mode === "mirror") return mirroredCanvas(image);
  if (mode === "edge-blend") return edgeBlendSeamlessCanvas(image);
  return image;
}

export interface TextureLuminanceLevels {
  targetLuma: number;
  contrast: number;
  gamma: number;
}

/** Roughness maps are linear grayscale data; the floor keeps dark maps matte. */
export interface TextureRoughnessLevels {
  floor: number;
  gamma?: number;
}

export function liftTextureLuminanceRgba(
  data: Uint8ClampedArray,
  levels: TextureLuminanceLevels,
): void {
  const pixelCount = data.length / 4;
  if (pixelCount === 0) return;
  // Each byte has only 256 possible levels. Keep the original accumulation
  // order for the means, without a three-float scratch buffer per pixel.
  const gamma = new Float64Array(256);
  for (let value = 0; value < 256; value++) gamma[value] = Math.pow(value / 255, levels.gamma);
  const means = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    means[0]! += gamma[data[i]!]!;
    means[1]! += gamma[data[i + 1]!]!;
    means[2]! += gamma[data[i + 2]!]!;
  }
  means.forEach((value, channel) => {
    means[channel] = value / pixelCount;
  });
  const meanLuma = means[0]! * 0.2126 + means[1]! * 0.7152 + means[2]! * 0.0722;
  const gain = levels.targetLuma / Math.max(0.01, meanLuma);

  const colors = new Uint8Array(3 * 256);
  for (let channel = 0; channel < 3; channel++) {
    const mean = means[channel]!;
    for (let value = 0; value < 256; value++) {
      // Preserve Float32 rounding before applying contrast.
      const centered = mean + (Math.fround(gamma[value]!) - mean) * levels.contrast;
      colors[channel * 256 + value] = Math.round(
        THREE.MathUtils.clamp(centered * gain, 0, 1) * 255,
      );
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = colors[data[i]!]!;
    data[i + 1] = colors[256 + data[i + 1]!]!;
    data[i + 2] = colors[512 + data[i + 2]!]!;
  }
}

export function liftTextureRoughnessRgba(
  data: Uint8ClampedArray,
  levels: TextureRoughnessLevels,
): void {
  const floor = THREE.MathUtils.clamp(levels.floor, 0, 0.95);
  const gamma = THREE.MathUtils.clamp(levels.gamma ?? 1, 0.65, 1.5);
  const shades = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const remapped = floor + Math.pow(i / 255, gamma) * (1 - floor);
    shades[i] = Math.round(THREE.MathUtils.clamp(remapped, 0, 1) * 255);
  }
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    const output = shades[data[pixel]!]!;
    data[pixel] = output;
    data[pixel + 1] = output;
    data[pixel + 2] = output;
  }
}

/**
 * Normalize a dark authored albedo before sRGB decoding. The transform keeps
 * each channel mean and raises local contrast around it.
 */
export function liftTextureLuminanceSource(
  texture: THREE.Texture,
  levels: TextureLuminanceLevels,
  maxSide = 512,
): void {
  if (typeof document === "undefined") return;
  const image = texture.image as HTMLImageElement | HTMLCanvasElement | undefined;
  const sourceWidth = image?.width ?? 0;
  const sourceHeight = image?.height ?? 0;
  if (!image || sourceWidth === 0 || sourceHeight === 0) return;

  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  liftTextureLuminanceRgba(pixels.data, levels);
  context.putImageData(pixels, 0, 0);
  texture.image = canvas;
}

export function liftTextureRoughnessSource(
  texture: THREE.Texture,
  levels: TextureRoughnessLevels,
  maxSide = 512,
): void {
  if (typeof document === "undefined") return;
  const image = texture.image as HTMLImageElement | HTMLCanvasElement | undefined;
  const sourceWidth = image?.width ?? 0;
  const sourceHeight = image?.height ?? 0;
  if (!image || sourceWidth === 0 || sourceHeight === 0) return;

  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  liftTextureRoughnessRgba(pixels.data, levels);
  context.putImageData(pixels, 0, 0);
  texture.image = canvas;
}

function seamLabel(mode: SeamMode): string {
  if (mode === "mirror") return "mirrored-2x2";
  if (mode === "edge-blend") return "edge-blend-wrap";
  return "source-image";
}

/** @deprecated Prefer registerTextureSource(texture, path, { seam }) */
export function registerTextureSource(
  texture: THREE.Texture,
  sourcePath: string,
  mirroredOrOptions: boolean | { seam?: SeamMode } = false,
): void {
  const seamMode: SeamMode =
    typeof mirroredOrOptions === "boolean"
      ? mirroredOrOptions
        ? "mirror"
        : "none"
      : (mirroredOrOptions.seam ?? "none");
  texture.userData.linkedTextureState = {
    linked: new Set([texture]),
    seamMode,
    sourcePath,
  } satisfies LinkedTextureState;
  texture.userData.seamTreatment = seamLabel(seamMode);
}

export function resolveTextureSource(texture: THREE.Texture): void {
  const linkedState = state(texture);
  if (!linkedState) return;
  const sourceImage = texture.image as CanvasImageSource | undefined;
  if (!sourceImage) return;
  const image = applySeamTreatment(sourceImage, linkedState.seamMode);
  linkedState.resolvedImage = image;
  for (const linked of linkedState.linked) {
    linked.image = image;
    linked.needsUpdate = true;
    refreshDerivedNormalMap(linked);
  }
  refreshDerivedNormalMap(texture);
}

export function linkTextureClone(source: THREE.Texture, clone: THREE.Texture): void {
  const linkedState = state(source);
  if (!linkedState) {
    if (source.image) {
      clone.image = source.image;
      clone.needsUpdate = true;
    }
    return;
  }
  linkedState.linked.add(clone);
  clone.userData.linkedTextureSource = source;
  clone.userData.seamTreatment = seamLabel(linkedState.seamMode);
  clone.userData.textureSourcePath = linkedState.sourcePath;
  if (linkedState.resolvedImage) {
    clone.image = linkedState.resolvedImage;
    clone.needsUpdate = true;
  }
  refreshDerivedNormalMap(clone);
}

export function unlinkTextureClone(clone: THREE.Texture): void {
  const source = clone.userData.linkedTextureSource as THREE.Texture | undefined;
  if (!source) return;
  state(source)?.linked.delete(clone);
  delete clone.userData.linkedTextureSource;
}

/** Sobel height → tangent-space normal map (R=X, G=Y, B=Z). Seamless wrap. */
export function normalMapRgbaFromAlbedo(
  albedo: Uint8ClampedArray,
  size: number,
  strength = 3.2,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  const heightAt = (x: number, y: number): number => {
    const sx = ((x % size) + size) % size;
    const sy = ((y % size) + size) % size;
    const i = (sy * size + sx) * 4;
    // Luma as height — mortar (dark) sits lower than stone faces.
    return (albedo[i]! * 0.299 + albedo[i + 1]! * 0.587 + albedo[i + 2]! * 0.114) / 255;
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (heightAt(x - 1, y) - heightAt(x + 1, y)) * strength;
      const dy = (heightAt(x, y - 1) - heightAt(x, y + 1)) * strength;
      // OpenGL-style normal map: +X right, +Y up, +Z out.
      let nx = dx;
      let ny = dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

export function bakeNormalMapCanvas(image: CanvasImageSource, strength = 3.2): HTMLCanvasElement {
  const { width: srcW, height: srcH } = imageSize(image);
  const size = Math.max(64, Math.min(512, Math.max(srcW, srcH) || 256));
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return canvas;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, size, size);
  const src = context.getImageData(0, 0, size, size);
  const normals = normalMapRgbaFromAlbedo(src.data, size, strength);
  const out = context.createImageData(size, size);
  out.data.set(normals);
  context.putImageData(out, 0, 0);
  return canvas;
}

/**
 * Derive (or refresh) a normal map texture from an albedo map's current image.
 * Shared via albedo.userData.derivedNormalMap so clones can re-bake together.
 */
export function ensureDerivedNormalMap(albedo: THREE.Texture, strength = 3.2): THREE.Texture {
  let normal = albedo.userData.derivedNormalMap as THREE.Texture | undefined;
  if (!normal) {
    normal = new THREE.Texture();
    normal.name = `${albedo.name || "albedo"}#normal`;
    normal.colorSpace = THREE.NoColorSpace;
    normal.wrapS = THREE.RepeatWrapping;
    normal.wrapT = THREE.RepeatWrapping;
    normal.magFilter = THREE.LinearFilter;
    normal.minFilter = THREE.LinearMipmapLinearFilter;
    normal.generateMipmaps = true;
    albedo.userData.derivedNormalMap = normal;
  }
  normal.userData.normalStrength = strength;
  refreshDerivedNormalMap(albedo);
  return normal;
}

function refreshDerivedNormalMap(albedo: THREE.Texture): void {
  const normal = albedo.userData.derivedNormalMap as THREE.Texture | undefined;
  if (!normal || typeof document === "undefined") return;
  const image = albedo.image as CanvasImageSource | undefined;
  if (!image || !imageSize(image).width) return;
  const strength = (normal.userData.normalStrength as number | undefined) ?? 3.2;
  normal.image = bakeNormalMapCanvas(image, strength);
  normal.needsUpdate = true;
  // Keep UV transform in lockstep with albedo (world UV still overrides sampling).
  normal.repeat.copy(albedo.repeat);
  normal.offset.copy(albedo.offset);
  normal.wrapS = albedo.wrapS;
  normal.wrapT = albedo.wrapT;
}

/**
 * Minimal, safe fuse: after standard UV setup, add a per-instance tile offset.
 * Keeps mesh TBN valid (UV only translated) so normal maps keep working, while
 * neighboring cells continue the pattern instead of restarting at 0..1.
 *
 * Requires geometry attribute `aTileUvOffset` (InstancedBufferAttribute, vec2).
 */
export function enableInstanceTileUvOffset(
  material: DungeonSurfaceMaterial,
  mode?: ShaderProgramMode,
): void {
  enableDungeonSurfaceShader(material, mode);
}

/**
 * GLSL onBeforeCompile path (WebGL default): per-instance tile UV offset +
 * world-space FBM macro variation + damp floor grime on vertical surfaces.
 *
 * Requires geometry attribute `aTileUvOffset` (InstancedBufferAttribute, vec2).
 */
export function enableDungeonSurfaceShaderGlsl(
  material: THREE.MeshStandardMaterial,
  grid?: LocalLightGrid,
  wear?: FloorWear,
  layer: "floor" | "wall" = "floor",
): void {
  if (material.userData.dungeonSurfaceShader) return;
  material.userData.dungeonSurfaceShader = true;
  material.userData.dungeonSurfaceShaderMode = "glsl";
  const floorWear = layer === "floor" ? wear : undefined;
  const uvScale = (floorWear ? FLOOR_UV_SCALE : DUNGEON_SURFACE_WORLD_UV_SCALE).toFixed(2);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
attribute vec2 aTileUvOffset;
${floorWear ? "attribute vec2 aFloorShear;" : "attribute vec2 aWallWear;"}
varying vec3 vBfWorldPos;
varying vec4 vWallWear;
varying vec3 vBfWorldNormal;
`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `#include <beginnormal_vertex>
{
	vec3 bfN = objectNormal;
	#ifdef USE_INSTANCING
	bfN = mat3( instanceMatrix ) * bfN;
	#endif
	vBfWorldNormal = normalize( mat3( modelMatrix ) * bfN );
}
`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
{
	vec4 bfWp = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
	bfWp = instanceMatrix * bfWp;
	#endif
	bfWp = modelMatrix * bfWp;
	vBfWorldPos = bfWp.xyz;
    ${floorWear ? "" : "vWallWear = vec4(aWallWear, position.xz);"}
}
`,
      )
      .replace(
        "#include <uv_vertex>",
        /* glsl */ `#include <uv_vertex>
vec2 tileOrigin = aTileUvOffset ${floorWear ? "+ aFloorShear * uv.yx" : ""};
#ifdef USE_MAP
	vMapUv = ( vMapUv + tileOrigin ) * ${uvScale};
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( vNormalMapUv + tileOrigin ) * ${uvScale};
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( vRoughnessMapUv + tileOrigin ) * ${uvScale};
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( vMetalnessMapUv + tileOrigin ) * ${uvScale};
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( vAoMapUv + tileOrigin ) * ${uvScale};
#endif
`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vBfWorldPos;
varying vec4 vWallWear;
varying vec3 vBfWorldNormal;

${floorWear ? floorUniforms : ""}
float bfHash21( vec2 p ) {
	return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

float bfValueNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = bfHash21( i );
	float b = bfHash21( i + vec2( 1.0, 0.0 ) );
	float c = bfHash21( i + vec2( 0.0, 1.0 ) );
	float d = bfHash21( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

float bfFbm( vec2 p ) {
	float v = 0.0;
	float amp = 0.5;
	for ( int i = 0; i < 3; i++ ) {
		v += amp * bfValueNoise( p );
		p = p * 2.13 + vec2( 17.3, 9.1 );
		amp *= 0.5;
	}
	return v;
}
`,
      )
      .replace(
        "#include <map_fragment>",
        floorWear
          ? floorFragment
          : /* glsl */ `#include <map_fragment>
{
	vec3 bfAn = abs( normalize( vBfWorldNormal ) );
	// Project along the dominant axis so walls/floors/ceilings all vary in-plane.
	vec2 bfQ = bfAn.y > 0.6
		? vBfWorldPos.xz
		: ( bfAn.x > bfAn.z ? vBfWorldPos.zy : vBfWorldPos.xy );
	#ifdef USE_AOMAP
    // Trade two procedural octaves for the actual stepped depth of the joint.
    float bfMacro = bfValueNoise(bfQ * 0.33) * 0.875;
    float relief = texture2D(aoMap, vAoMapUv).r;
    diffuseColor.rgb *= 0.46 + 0.56 * smoothstep(0.19,0.72,relief);
    // Recover the short grain that the broad wall projection loses at arm's length.
    float nearWall = (1.0-bfAn.y)*(1.0-smoothstep(.45,2.35,vViewPosition.z));
    float pit=texture2D(aoMap,vAoMapUv*5.0).r;
    diffuseColor.rgb *= 1.0 + nearWall * (pit-.52)*.52;
    float skirting = 1.0 - smoothstep(0.1,0.13,vBfWorldPos.y);
    diffuseColor.rgb *= 1.0 - skirting * (1.0 - bfAn.y) * 0.62;
    #else
    float bfMacro = bfFbm( bfQ * 0.33 );
    #endif
	float bfVar = mix( 0.69, 1.22, bfMacro );
	// Damp grime band where vertical masonry meets the floor.
	float bfGrime = (1.0 - smoothstep( 0.04, 1.1, vBfWorldPos.y )) * ( 1.0 - bfAn.y );
	bfVar *= 1.0 - bfGrime * 0.3;
	diffuseColor.rgb *= bfVar;
    if (vWallWear.x != 0.0) {
      // World metres. Runoff crosses joints and changes from one wall to the next.
      float y = vBfWorldPos.y;
      float streak = bfValueNoise(vec2(bfQ.x*5.7 + dot(bfAn.xz,vBfWorldPos.xz),y*.54));
      // Faded paper in vertical strips. The chipped seams, fine woven
      // diamonds and water stains stay anchored through torch movement.
      if (vWallWear.x < -1.5) {
        float seam = abs(fract(bfQ.x*1.72+.012*streak)-.5);
        vec2 weave = abs(fract(vec2(bfQ.x*8.,y*6.))-.5);
        float printWear = smoothstep(.04,.14,abs(weave.x+weave.y-.5));
        float stain = bfValueNoise(bfQ*vec2(13.,2.7));
        diffuseColor.rgb *= (.42+.23*printWear+.28*stain)*(.58+.42*smoothstep(.003,.021,seam));
      }
      float pool = smoothstep(.2,.76,bfMacro+.32*streak);
      float damp = 1.0-smoothstep(.12,.92+.43*min(2.,abs(vWallWear.x)),y+.65-.97*pool);
      ${floodMarkGlsl}
      vec3 patina = vWallWear.x < 0.0 ? vec3(.61,.48,.42)
        : (vWallWear.x > 1.0 ? vec3(.27,.79,.44) : vec3(.56,.72,.33));
      float salt = smoothstep(2.0,4.3,y+streak) * smoothstep(.45,.91,streak) * (1.0-.82*pool);
      float soot = vWallWear.y*smoothstep(1.54,2.03,y)*(1.0-smoothstep(2.46,4.21,y))
        *(1.0-smoothstep(.03,.17+.12*y,abs(vWallWear.z+.13*streak-.065)));
      diffuseColor.rgb *= mix(vec3(1.0),patina,damp*pool)
        * (1.0+salt*vec3(.39,.31,.18)) * (1.0-soot*(.52+.36*streak));
    }
}
`,
      );
    if (floorWear) {
      shader.uniforms.uFootprint = { value: floorWear.mask };
      shader.uniforms.uGeode = { value: floorWear.geode };
      shader.uniforms.uGrain = { value: floorWear.grain };
      shader.uniforms.uFloorScale = { value: floorWear.scale };
      shader.uniforms.uDeposit = { value: floorWear.deposit };
      shader.uniforms.uFinish = { value: floorWear.finish };
      shader.uniforms.uThreshold = { value: floorWear.threshold };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          /* glsl */ `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + edge*.17 + crust*.19
            - worn*uFinish.z - water*.33 + grit*.11, .32, 1.);
        `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `
          #ifdef USE_NORMALMAP_TANGENTSPACE
            vec3 mapN = texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
            mapN.xy = mapN.xy*normalScale*(1.-water*.6)+(grain.rg-.5)*pores;
            normal = normalize(tbn * mapN);
          #endif
        `,
        );
    }
    if (grid) {
      shader.uniforms.uReflection = { value: grid.reflection };
      shader.uniforms.uSpill = { value: grid.map };
      shader.uniforms.uWindow = { value: grid.transform };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform sampler2D uReflection;\nuniform sampler2D uSpill;\nuniform vec3 uWindow;",
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
        vec2 uvLight = (vBfWorldPos.xz + vBfWorldNormal.xz * 0.18 - uWindow.xy) * uWindow.z;
        vec4 spill = texture2D(uSpill, uvLight);
        // Ease the first few RGBA8 levels before amplifying distant spill.
        spill.rgb *= 0.22 + 0.78*smoothstep(vec3(0.0),vec3(0.031),spill.rgb);
        diffuseColor.rgb *= 1.0 - spill.a * 0.78;
        float heightFade = 1.0 - 0.64 * smoothstep(1.2, 4.4, vBfWorldPos.y);
        totalEmissiveRadiance += diffuseColor.rgb * spill.rgb * (4.0+13.0*smoothstep(5.0,12.0,vViewPosition.z)) * heightFade
        #ifdef USE_AOMAP
          // Restore bounce away from the hand without washing out nearby mortar.
          * mix(0.58,mix(1.08,0.74,abs(vBfWorldNormal.y)),smoothstep(1.45,3.1,vViewPosition.z))
        #endif
        ;
        #ifdef USE_AOMAP
          float wet = 1.0 - smoothstep(0.36,0.64,roughnessFactor);
          // Local height and slope split the virtual source into bright facets.
          float plane = 1.0-smoothstep(0.05,0.15,vBfWorldPos.y);
          vec2 slope = ${floorWear ? "mapN.xy" : "texture2D(normalMap,vNormalMapUv).xy*2.0-1.0"};
          vec4 reflected = texture2D(uReflection,uvLight+slope*uWindow.z*0.74);
          float facets = 0.035+smoothstep(0.095,0.31,abs(slope.x+0.55*slope.y));
          float wetStone = plane * wet * (1.0-spill.a);
          // In ice the coherent reflection dominates the individual facets.
          facets = mix(facets,0.135 + facets*0.29,reflected.a);
          totalEmissiveRadiance += reflected.rgb * (wetStone*facets*1.85);
          diffuseColor.rgb *= 1.0 - wet * 0.39;
        #endif
        `,
        );
    }
    if (wear) {
      const ports = floorWear && grid?.volume?.ports;
      if (ports) shader.uniforms.uPorts = { value: ports };
      shader.uniforms.uDetail = { value: wear.detail };
      shader.uniforms.uProfile = { value: wear.profile };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D uDetail;
          uniform vec4 uProfile;
          ${reliefGLSL}
          ${ports ? "uniform mat4 uPorts;" + shaftGLSL : ""}
        `,
        )
        .replace(
          "#include <lights_physical_fragment>",
          `
          #if defined(USE_AOMAP) && defined(USE_NORMALMAP_TANGENTSPACE)
            vec2 course = vAoMapUv * ${floorWear ? "vec2(1.79,1.79/uFinish.w)" : "2.23"};
            vec4 fleck = texture2D(uDetail,course);
            vec4 wear = surfaceRelief(uProfile,fleck,texture2D(uDetail,course*.273).a-.5,
              texture2D(aoMap,vAoMapUv).r,vBfWorldPos.y,vViewPosition.z,${floorWear ? "1." : "0."});
            vec2 bumps = (fleck.rg-.5)*wear.y;
            normal = normalize(normal + normalize(tbn*vec3(bumps,1.))-nonPerturbedNormal);
            roughnessFactor = clamp(roughnessFactor+wear.z,.245,1.);
            diffuseColor.rgb *= wear.x;
            ${
              ports
                ? `totalEmissiveRadiance = shaftReflection(totalEmissiveRadiance,
              vBfWorldPos.xz,cameraPosition,uPorts,fleck.rg-.5,uProfile.w,wear.w);`
                : ""
            }
            ${
              floorWear
                ? `
              if (uGeode.w > 0.) {
                vec2 reach = (p-cameraPosition.xz)*(uGeode.w/max(.1,cameraPosition.y));
                vec2 at = p+(fleck.rg-.5)*.62;
                float core = textureLod(uFootprint,(at+reach)*uFloorScale+.5,0.).b;
                float tip = textureLod(uFootprint,(at+reach*1.37)*uFloorScale+.5,0.).b;
                float fade = 1.-smoothstep(2.,5.,length(reach));
                totalEmissiveRadiance += uGeode.rgb*(max(core,.72*tip)*fade*(.08+.57*wear.w));
              }
            `
                : ""
            }
            totalEmissiveRadiance *= wear.x;
          #endif
          #include <lights_physical_fragment>
        `,
        );
    }
  };
  material.customProgramCacheKey = () =>
    DUNGEON_SURFACE_GLSL_CACHE_KEY +
    (grid ? "-spill" : "") +
    (floorWear ? "-floor" : wear ? "-wall" : "");
  material.needsUpdate = true;
}

/**
 * Full dungeon surface shader: per-instance tile UV offset + world-space macro
 * luminance variation (breaks mechanical tiling) + damp grime band where walls
 * meet the floor. Lit room surfaces also sample the floor light grid.
 *
 * Picks GLSL (default) or TSL from `mode`, falling back to the active
 * ShaderProgramMode registry.
 *
 * Requires geometry attribute `aTileUvOffset` (InstancedBufferAttribute, vec2).
 */
export function enableDungeonSurfaceShader(
  material: DungeonSurfaceMaterial,
  mode?: ShaderProgramMode,
  grid?: LocalLightGrid,
  wear?: FloorWear,
  layer: "floor" | "wall" = "floor",
): void {
  registerDungeonSurfaceShaderFactory();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(DUNGEON_SURFACE_SHADER_FACTORY_ID, resolved);

  if (resolved === "tsl") {
    const nodeMaterial =
      "isMeshStandardNodeMaterial" in material && material.isMeshStandardNodeMaterial
        ? material
        : (material as unknown as MeshStandardNodeMaterial);
    const enableTsl = requireTslBuilder<
      typeof import("./TextureTreatment.tsl").enableDungeonSurfaceShaderTsl
    >(DUNGEON_SURFACE_SHADER_FACTORY_ID);
    if (nodeMaterial.userData.dungeonSurfaceShader) return;
    enableTsl(nodeMaterial, grid, layer === "floor" ? wear : undefined);
    if (wear) {
      const relief =
        requireTslBuilder<typeof import("./RoomSurfaceMaterials.tsl").applyRoomRelief>(
          ROOM_RELIEF_FACTORY_ID,
        );
      relief(nodeMaterial, wear, layer === "floor", grid);
    }
    return;
  }

  enableDungeonSurfaceShaderGlsl(material as THREE.MeshStandardMaterial, grid, wear, layer);
}

/** @deprecated */
export function enableFusedSurfaceMaps(
  material: DungeonSurfaceMaterial,
  _surface: "floor" | "wall" | "ceiling",
  _worldUnitsPerTile: number,
): void {
  enableInstanceTileUvOffset(material);
}

/** @deprecated */
export function enableWorldSpaceMapUv(
  material: DungeonSurfaceMaterial,
  _axes: "xz" | "xy" | "zy",
  _worldUnitsPerTile: number,
  _themeOffset: readonly [number, number] = [0, 0],
): void {
  enableInstanceTileUvOffset(material);
}
