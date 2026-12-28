import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { createFloorCampfire } from "../src/world/FloorCampfireFactory";
import { createGate, setGateOpen, updateGate } from "../src/world/GateKit";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";

interface ModelMetrics {
  triangles: number;
  drawCalls: number;
  materials: number;
}

function modelMetrics(root: THREE.Object3D, solidOnly = false, visibleOnly = false): ModelMetrics {
  let triangles = 0;
  let drawCalls = 0;
  const materials = new Set<THREE.Material>();
  const visit = (object: THREE.Object3D, ancestorsVisible: boolean): void => {
    const visible = ancestorsVisible && object.visible;
    if ((visibleOnly && !visible) || (solidOnly && object.userData.vfxOnly)) return;
    if (!(object instanceof THREE.Mesh)) {
      object.children.forEach((child) => visit(child, visible));
      return;
    }
    const positions = object.geometry.getAttribute("position");
    const instances = object instanceof THREE.InstancedMesh ? object.count : 1;
    triangles += ((object.geometry.index?.count ?? positions.count) / 3) * instances;
    drawCalls += 1;
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
    meshMaterials.forEach((material) => materials.add(material));
    object.children.forEach((child) => visit(child, visible));
  };
  visit(root, true);
  return { triangles, drawCalls, materials: materials.size };
}

function expectValidTriangleUvs(root: THREE.Object3D, solidOnly = false): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || (solidOnly && object.userData.vfxOnly)) return;
    const uv = object.geometry.getAttribute("uv");
    expect(uv, `${object.name} has UVs`).toBeDefined();
    const indices = object.geometry.index;
    const vertexIndex = (corner: number): number => indices?.getX(corner) ?? corner;
    const cornerCount = indices?.count ?? uv.count;
    for (let corner = 0; corner < cornerCount; corner += 3) {
      const a = vertexIndex(corner);
      const b = vertexIndex(corner + 1);
      const c = vertexIndex(corner + 2);
      const values = [uv.getX(a), uv.getY(a), uv.getX(b), uv.getY(b), uv.getX(c), uv.getY(c)];
      expect(values.every(Number.isFinite), `${object.name} has finite UVs`).toBe(true);
      expect(
        values.every((value) => value >= -1e-6 && value <= 1 + 1e-6),
        `${object.name} keeps UVs in range`,
      ).toBe(true);
      const area = Math.abs(
        (values[2]! - values[0]!) * (values[5]! - values[1]!) -
          (values[3]! - values[1]!) * (values[4]! - values[0]!),
      );
      expect(area, `${object.name} has positive UV triangle area`).toBeGreaterThan(1e-8);
    }
  });
}

describe("model budget repairs", () => {
  test("gate stays within the draw budget and unbolts before lifting the portcullis", () => {
    const materials = createDungeonMaterials({ compact: true });
    const { root } = createGate("ancient", materials);
    const leaf = root.getObjectByName("Portcullis")!;
    const stair = root.getObjectByName("Gate stair")!;
    expect(modelMetrics(root).drawCalls).toBeLessThanOrEqual(9 + 4);
    expect(new THREE.Box3().setFromObject(stair).min.z).toBeLessThan(-7.9);
    expect(modelMetrics(stair).drawCalls).toBe(4);
    const treads = stair.getObjectByName("Stair treads")!;
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, -1, 0));
    let previous = 0;
    for (let i = 2; i < 16; i++) {
      ray.ray.origin.z = -0.25 - i * 0.5;
      const hit = ray.intersectObject(treads)[0]!;
      expect(hit.point.y).toBeLessThan(previous);
      previous = hit.point.y;
    }
    // Keep the original independent gate and UV budget. The corridor
    // samples repeating environment textures in world units.
    stair.removeFromParent();
    const metrics = modelMetrics(root);
    expect(metrics).toEqual({ triangles: 2934, drawCalls: 8, materials: 7 });
    expect(modelMetrics(root, false, true)).toEqual(metrics);
    expect(metrics.triangles).toBeLessThanOrEqual(3000);
    expect(metrics.drawCalls).toBeLessThanOrEqual(10);
    expect(metrics.materials).toBeLessThanOrEqual(7);
    expectValidTriangleUvs(root);
    expect(leaf.visible).toBe(true);
    setGateOpen(root, true);
    updateGate(root, 0.1);
    expect(Math.abs(leaf.position.y)).toBe(0);
    updateGate(root, 2);
    expect(leaf.position.y).toBeGreaterThan(0.4);
    expect(modelMetrics(root, false, true).drawCalls).toBe(8);
    setGateOpen(root, false);
    updateGate(root, 3);
    expect(leaf.visible).toBe(true);
    expect(Math.abs(leaf.position.y)).toBe(0);
  });

  test("floor campfire keeps three solid batches and one procedural flame", () => {
    const materials = createDungeonMaterials({ compact: true });
    const campfire = createFloorCampfire(new THREE.Vector3(), false, materials, 2);
    const metrics = modelMetrics(campfire.root, true);
    const fullAssemblyMetrics = modelMetrics(campfire.root);
    const runtime = campfire.root.userData.sculptRuntime;

    expect(metrics).toEqual({ triangles: 616, drawCalls: 3, materials: 3 });
    expect(fullAssemblyMetrics).toEqual({ triangles: 632, drawCalls: 5, materials: 5 });
    expect(metrics.triangles).toBeLessThanOrEqual(1_500);
    expect(runtime.geometry).toMatchObject({
      materialBatches: 3,
      drawCalls: 3,
      baseOnly: true,
    });
    expect(runtime.geometry.materialRoles).toEqual([
      "ash-and-coal",
      "charred-wood",
      "faceted-stone",
    ]);
    expect(runtime.runtimeBatching).toMatchObject({
      sourceMeshes: 18,
      drawCalls: 3,
      partMarkersPreserved: 18,
    });
    expect(runtime.sockets["Campfire floor contact socket"].type).toBe("floor");
    expect(runtime.sockets["Campfire flame socket"].type).toBe("flame");
    expect(runtime.sockets["Campfire smoke socket"].type).toBe("smoke");
    expect(runtime.destructionGroups.body).toContain("charred-log-3");
    expect(campfire.root.getObjectByName("Campfire stone ring")).toBeDefined();
    expect(campfire.root.getObjectByName("Campfire log triangle")).toBeDefined();
    expect(campfire.root.getObjectByName("Campfire coal bed")).toBeDefined();
    expect(campfire.root.getObjectByName("Campfire charred log 1")?.userData).toMatchObject({
      renderedByMaterialBatch: true,
      sourceGeometryType: "CylinderGeometry",
    });

    const bounds = new THREE.Box3();
    campfire.root.traverse((object) => {
      if (object instanceof THREE.Mesh && !object.userData.vfxOnly) bounds.expandByObject(object);
    });
    const size = bounds.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(0.9);
    expect(size.y).toBeGreaterThan(0.4);
    expect(size.z).toBeGreaterThan(0.9);
    expectValidTriangleUvs(campfire.root, true);
  });
});
