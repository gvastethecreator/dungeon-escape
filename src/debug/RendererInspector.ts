import * as THREE from "three";

import type { FrameGapProfiler, FrameGapSnapshot } from "../systems/FrameGapProfiler";

export interface RendererDiagnostics {
  calls: number;
  triangles: number;
  points: number;
  lines: number;
  geometries: number;
  textures: number;
  materials: number;
  programs: number;
  frameMs: number;
  fps: number;
  dpr: number;
  shadowMap: boolean;
  shadowType: number;
  frameGaps: FrameGapSnapshot;
  programProfiles?: readonly RendererProgramProfile[];
  renderList?: RendererRenderListProfile;
}

export interface RendererProgramProfile {
  id: number;
  name: string;
  type: string;
  usedTimes: number;
  objects: number;
  materials: number;
  materialTypes: readonly string[];
  features: readonly string[];
  samples: readonly string[];
}

export interface RendererRenderItemProfile {
  objectName: string;
  objectType: string;
  materialType: string;
  programId: number | null;
  items: number;
  instances: number;
}

export interface RendererRenderListProfile {
  opaque: number;
  transmissive: number;
  transparent: number;
  items: number;
  profiles: readonly RendererRenderItemProfile[];
}

const MATERIAL_COUNT_TTL_MS = 2500;

export interface RendererInspectorSource {
  scene: THREE.Scene;
  renderer: {
    getPixelRatio(): number;
    shadowMap: { enabled: boolean; type: THREE.ShadowMapType };
    info: {
      memory: { geometries: number; textures: number; programs?: number };
      programs: unknown[] | null;
    };
  };
  /** Null on WebGPU, which has no program or render list access. */
  webGlRenderer: THREE.WebGLRenderer | null;
  /** Draw counts of the last main-scene frame. */
  frame: { calls: number; triangles: number; points: number; lines: number };
  frameMs(): number;
  frameGaps: FrameGapProfiler;
  /** Adds the expensive program and render list profiles. */
  performanceAudit: boolean;
}

/** Read-only renderer numbers for the debug panel, the QA scripts and the audits. */
export function createRendererInspector(source: RendererInspectorSource) {
  const { scene, renderer, webGlRenderer } = source;
  /** Full scene material counts are expensive; cache for API consumers. */
  let cachedMaterialCount = 0;
  let lastMaterialCountAt = 0;

  function countSceneMaterials(): number {
    const now = performance.now();
    if (now - lastMaterialCountAt < MATERIAL_COUNT_TTL_MS) return cachedMaterialCount;
    const materials = new Set<THREE.Material>();
    scene.traverse((object) => {
      const material = (object as THREE.Mesh).material;
      if (Array.isArray(material)) material.forEach((entry) => materials.add(entry));
      else if (material) materials.add(material);
    });
    cachedMaterialCount = materials.size;
    lastMaterialCountAt = now;
    return cachedMaterialCount;
  }

  /** Aggregate live material-to-program ownership for opt-in performance audits. */
  function collectRendererProgramProfiles(): readonly RendererProgramProfile[] {
    if (!webGlRenderer?.properties) return [];
    type Program = {
      id: number;
      name?: string;
      type?: string;
      usedTimes?: number;
    };
    type MutableProfile = {
      program: Program;
      objects: Set<THREE.Object3D>;
      materials: Set<THREE.Material>;
      materialTypes: Set<string>;
      features: Set<string>;
      samples: Set<string>;
    };
    const profiles = new Map<number, MutableProfile>();
    const ensure = (program: Program): MutableProfile => {
      let profile = profiles.get(program.id);
      if (!profile) {
        profile = {
          program,
          objects: new Set(),
          materials: new Set(),
          materialTypes: new Set(),
          features: new Set(),
          samples: new Set(),
        };
        profiles.set(program.id, profile);
      }
      return profile;
    };
    for (const program of renderer.info.programs ?? []) ensure(program as Program);
    scene.traverse((object) => {
      const candidate = object as THREE.Object3D & {
        material?: THREE.Material | THREE.Material[];
      };
      const materials = Array.isArray(candidate.material)
        ? candidate.material
        : candidate.material
          ? [candidate.material]
          : [];
      for (const material of materials) {
        const program = (webGlRenderer.properties.get(material) as { currentProgram?: Program })
          .currentProgram;
        if (!program) continue;
        const profile = ensure(program);
        profile.objects.add(object);
        profile.materials.add(material);
        profile.materialTypes.add(material.type);
        const textured = material as THREE.Material & Record<string, unknown>;
        for (const key of [
          "map",
          "normalMap",
          "roughnessMap",
          "metalnessMap",
          "emissiveMap",
          "alphaMap",
        ]) {
          if (textured[key]) profile.features.add(key);
        }
        if (material.transparent) profile.features.add("transparent");
        if (material.alphaTest > 0) profile.features.add("alphaTest");
        if ((material as THREE.MeshStandardMaterial).vertexColors)
          profile.features.add("vertexColors");
        if (object instanceof THREE.InstancedMesh) profile.features.add("instanced");
        if (profile.samples.size < 5) {
          profile.samples.add(`${object.name || object.type} :: ${material.name || material.type}`);
        }
      }
    });
    return [...profiles.values()]
      .map(({ program, objects, materials, materialTypes, features, samples }) => ({
        id: program.id,
        name: program.name ?? "",
        type: program.type ?? "",
        usedTimes: program.usedTimes ?? 0,
        objects: objects.size,
        materials: materials.size,
        materialTypes: [...materialTypes].sort(),
        features: [...features].sort(),
        samples: [...samples],
      }))
      .sort((a, b) => b.objects - a.objects || b.usedTimes - a.usedTimes || a.id - b.id);
  }

  /** Read the completed main-scene render list without traversing hidden slabs. */
  function collectRendererRenderList(): RendererRenderListProfile {
    if (!webGlRenderer?.renderLists || !webGlRenderer.properties) {
      return {
        opaque: 0,
        transmissive: 0,
        transparent: 0,
        items: 0,
        profiles: [],
      };
    }
    const renderList = webGlRenderer.renderLists.get(scene, 0) as {
      opaque: Array<{ object: THREE.Object3D; material: THREE.Material }>;
      transmissive: Array<{ object: THREE.Object3D; material: THREE.Material }>;
      transparent: Array<{ object: THREE.Object3D; material: THREE.Material }>;
    };
    const items = [...renderList.opaque, ...renderList.transmissive, ...renderList.transparent];
    const profiles = new Map<string, RendererRenderItemProfile>();
    for (const item of items) {
      const program = (
        webGlRenderer.properties.get(item.material) as {
          currentProgram?: { id: number };
        }
      ).currentProgram;
      const objectName = item.object.name || item.object.type;
      const key = `${objectName}|${item.object.type}|${item.material.type}|${program?.id ?? "none"}`;
      let profile = profiles.get(key);
      if (!profile) {
        profile = {
          objectName,
          objectType: item.object.type,
          materialType: item.material.type,
          programId: program?.id ?? null,
          items: 0,
          instances: 0,
        };
        profiles.set(key, profile);
      }
      profile.items += 1;
      profile.instances += item.object instanceof THREE.InstancedMesh ? item.object.count : 1;
    }
    return {
      opaque: renderList.opaque.length,
      transmissive: renderList.transmissive.length,
      transparent: renderList.transparent.length,
      items: items.length,
      profiles: [...profiles.values()]
        .sort((a, b) => b.items - a.items || b.instances - a.instances)
        .slice(0, 80),
    };
  }

  function snapshot(): RendererDiagnostics {
    const frameMs = source.frameMs();
    return {
      calls: source.frame.calls,
      triangles: source.frame.triangles,
      points: source.frame.points,
      lines: source.frame.lines,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      materials: countSceneMaterials(),
      programs: renderer.info.memory.programs ?? renderer.info.programs?.length ?? 0,
      frameMs: Number(frameMs.toFixed(2)),
      fps: Number((1000 / frameMs).toFixed(1)),
      dpr: renderer.getPixelRatio(),
      shadowMap: renderer.shadowMap.enabled,
      shadowType: renderer.shadowMap.type,
      frameGaps: source.frameGaps.snapshot(),
      programProfiles: source.performanceAudit ? collectRendererProgramProfiles() : undefined,
      renderList: source.performanceAudit ? collectRendererRenderList() : undefined,
    };
  }

  return {
    snapshot,
    /** The scene graph changed: count the materials again on the next read. */
    invalidate(): void {
      lastMaterialCountAt = 0;
    },
  };
}
