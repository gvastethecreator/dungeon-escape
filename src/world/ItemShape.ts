import * as THREE from "three";

// A later mesh replaces the artwork without a per-kind list of flat items.
export function isFlatPickup(body: THREE.Object3D) {
  if (body.userData.flatPickup === undefined) {
    let volume = false;
    body.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || volume || child.userData.vfxOnly) return;
      const geo = child.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const size = geo.boundingBox.getSize(new THREE.Vector3());
      volume = Math.min(size.x, size.y, size.z) > 0.001;
    });
    body.userData.flatPickup = !volume;
  }
  return body.userData.flatPickup === true;
}
