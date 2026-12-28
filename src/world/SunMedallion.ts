import * as THREE from "three";
import { loadModel } from "./LoadModel";

// Meshy Ancient Solar Reliquary. Both faces are baked from the dense
// sculpt onto the reduced mesh. Share the atlas across the chest and HUD.
const { scene } = await loadModel("/assets/models/sun-blessing.glb");
const source = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

export function sunMedallion() {
  const disk = new THREE.Mesh(
    source.geometry.clone(),
    new THREE.MeshBasicMaterial({
      map: source.material.map,
      vertexColors: true,
      color: new THREE.Color(2.25, 2.08, 1.95),
      toneMapped: false,
    }),
  );
  disk.name = "Sun medallion";
  return disk;
}
