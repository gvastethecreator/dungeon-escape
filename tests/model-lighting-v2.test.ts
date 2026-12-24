import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { createLightingPropBase, type LightingPropFamily } from "../src/world/LightingPropFactory";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const result: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) result.push(object);
  });
  return result;
}

function countNames(root: THREE.Object3D, pattern: RegExp): number {
  let count = 0;
  root.traverse((object) => {
    if (pattern.test(object.name)) count += 1;
  });
  return count;
}

function worldBounds(object: THREE.Object3D): THREE.Box3 {
  object.updateWorldMatrix(true, false);
  return new THREE.Box3().setFromObject(object);
}

function materialLightness(material: THREE.Material): number {
  if (!(material instanceof THREE.MeshStandardMaterial)) return 1;
  return material.color.getHSL({ h: 0, s: 0, l: 0 }).l;
}

function openBoundaryEdgeCount(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute("position");
  const index = geometry.index;
  const welded = new Map<string, number>();
  const vertexIds: number[] = [];
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    const key = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
      .map((value) => (Math.abs(value) < 0.000_005 ? 0 : value).toFixed(5))
      .join(",");
    let weldedId = welded.get(key);
    if (weldedId === undefined) {
      weldedId = welded.size;
      welded.set(key, weldedId);
    }
    vertexIds.push(weldedId);
  }

  const edges = new Map<string, number>();
  const triangleIndex = (offset: number): number =>
    vertexIds[index ? index.getX(offset) : offset] ?? -1;
  const triangleVertexCount = index ? index.count : position.count;
  for (let offset = 0; offset < triangleVertexCount; offset += 3) {
    const triangle = [triangleIndex(offset), triangleIndex(offset + 1), triangleIndex(offset + 2)];
    if (new Set(triangle).size < 3) continue;
    for (const [a, b] of [
      [triangle[0]!, triangle[1]!],
      [triangle[1]!, triangle[2]!],
      [triangle[2]!, triangle[0]!],
    ]) {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()].filter((uses) => uses === 1).length;
}

describe("lighting model family v2", () => {
  const families: readonly LightingPropFamily[] = [
    "wall-torch",
    "wall-lantern",
    "floor-campfire",
    "brazier",
  ];

  test("all stable base builders expose closed named parts, action sockets and budgets", () => {
    for (const family of families) {
      const root = createLightingPropBase(family, createDungeonMaterials({ compact: true }));
      const solidMeshes = meshes(root);
      const runtime = root.userData.sculptRuntime;

      expect(root.userData.propFamily).toBe(family);
      expect(runtime.family).toBe(family);
      expect(runtime.sourceImage).toContain(`${family}-three-view.png`);
      expect(runtime.specification).toContain(`/lighting/${family}/spec.json`);
      expect(Object.keys(runtime.nodes).length).toBeGreaterThan(0);
      expect(Object.keys(runtime.sockets).length).toBeGreaterThan(0);
      expect(runtime.collider.type).toBe("box");
      expect(runtime.geometry.triangles).toBeGreaterThan(0);
      expect(runtime.geometry.triangles).toBeLessThanOrEqual(runtime.geometry.maxTriangles);
      expect(runtime.geometry.closedVolumesOnly).toBe(true);
      expect(solidMeshes.length).toBeGreaterThan(0);

      for (const object of solidMeshes) {
        expect(object.name.length).toBeGreaterThan(0);
        expect(object.userData.partId).toBeTruthy();
        expect(object.userData.materialRole).toBeTruthy();
        expect(object.userData.closedVolume).toBe(true);
        expect(object.userData.vfxOnly).toBeUndefined();
        const uv = object.geometry.getAttribute("uv");
        expect(uv, `${family}: ${object.name} UV attribute`).toBeDefined();
        expect(uv?.count, `${family}: ${object.name} UV count`).toBe(
          object.geometry.getAttribute("position").count,
        );
        expect(openBoundaryEdgeCount(object.geometry), `${family}: ${object.name}`).toBe(0);
      }
    }
  });

  test("wall torch carries its shaft and fire cup clear of a dark wall plate", () => {
    const root = createLightingPropBase("wall-torch", createDungeonMaterials());
    const plate = worldBounds(root.getObjectByName("Torch forged shield plate")!);
    const bracket = worldBounds(root.getObjectByName("Torch forged bracket")!);
    const handle = worldBounds(root.getObjectByName("Torch tapered handle")!);
    const cup = worldBounds(root.getObjectByName("Torch iron fire cup")!);
    const coal = root.getObjectByName("Torch charcoal bed") as THREE.Mesh;
    expect(plate.intersectsBox(bracket)).toBe(true);
    expect(bracket.intersectsBox(handle)).toBe(true);
    expect(handle.intersectsBox(cup)).toBe(true);
    expect(handle.min.z).toBeGreaterThan(plate.max.z + 0.2);
    expect(cup.containsPoint(worldBounds(coal).getCenter(new THREE.Vector3()))).toBe(true);
    const flameSocket = root.getObjectByName("Torch flame socket")!;
    expect(flameSocket.userData.socket.type).toBe("flame");
    expect(flameSocket.position.y).toBeLessThanOrEqual(0.86);
  });

  test("wall lantern hangs a caged light from its wall arm", () => {
    const root = createLightingPropBase("wall-lantern", createDungeonMaterials());
    const arm = worldBounds(root.getObjectByName("Lantern forged wall arm")!);
    const cage = worldBounds(root.getObjectByName("Lantern square iron cage")!);
    const reservoir = worldBounds(root.getObjectByName("Lantern brass oil reservoir")!);
    const flame = root.getObjectByName("Lantern flame socket")!;
    expect(arm.intersectsBox(cage)).toBe(true);
    expect(cage.intersectsBox(reservoir)).toBe(true);
    expect(cage.min.z).toBeGreaterThan(0.02);
    expect(cage.containsPoint(flame.position)).toBe(true);
    expect(new Set(meshes(root).map((object) => object.userData.materialRole))).toEqual(
      new Set(["blackened-iron", "aged-brass"]),
    );
  });

  test("campfire base has exact stone, log and coal counts without baked flame geometry", () => {
    const root = createLightingPropBase("floor-campfire", createDungeonMaterials());
    expect(countNames(root, /^Campfire ring stone \d$/)).toBe(8);
    expect(countNames(root, /^Campfire charred log \d$/)).toBe(3);
    expect(countNames(root, /^Campfire coal lump \d$/)).toBe(6);
    expect(meshes(root).some((object) => /flame|smoke/i.test(object.name))).toBe(false);
    expect(root.getObjectByName("Campfire flame socket")?.userData.socket.type).toBe("flame");
    expect(root.getObjectByName("Campfire smoke socket")?.userData.socket.type).toBe("smoke");
    const log = root.getObjectByName("Campfire charred log 1") as THREE.Mesh;
    const coal = root.getObjectByName("Campfire coal lump 1") as THREE.Mesh;
    expect(materialLightness(log.material as THREE.Material)).toBeLessThan(0.2);
    expect(materialLightness(coal.material as THREE.Material)).toBeLessThan(0.1);
  });

  test("brazier has a grounded stepped base, closed bowl, coal bed and restrained embers", () => {
    const root = createLightingPropBase("brazier", createDungeonMaterials());
    expect(meshes(root).map((object) => object.name)).toEqual([
      "Brazier broad octagonal lower foot",
      "Brazier stepped octagonal upper foot",
      "Brazier centered octagonal tapered stem",
      "Brazier octagonal bowl support collar",
      "Brazier shallow octagonal iron bowl",
      "Brazier thin octagonal rolled rim",
      "Brazier recessed charcoal bed",
      "Brazier faceted coal lumps",
      "Brazier restrained ember nodes",
    ]);
    expect((root.getObjectByName("Brazier faceted coal lumps") as THREE.InstancedMesh).count).toBe(
      5,
    );
    expect(
      (root.getObjectByName("Brazier restrained ember nodes") as THREE.InstancedMesh).count,
    ).toBe(4);
    const flameSocket = root.getObjectByName("Brazier flame socket")!;
    expect(flameSocket.userData.socket.type).toBe("flame");
    expect(flameSocket.position.y).toBeGreaterThan(1.1);
    expect(worldBounds(root).min.y).toBeCloseTo(0, 4);
    expect(root.userData.sculptRuntime.geometry.triangles).toBeLessThanOrEqual(400);
    expect(new Set(meshes(root).map((object) => object.userData.materialRole))).toEqual(
      new Set(["blackened-iron", "black-coal", "restrained-ember"]),
    );
  });
});
