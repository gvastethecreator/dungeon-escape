import * as THREE from "three";

import type { DungeonMaterials } from "./MaterialLibrary";
import {
  bevelBoxGeometry,
  mergePlaced,
  objectMaterialVariant,
  projectBoxUvs,
  strapGeometry,
  studGeometry,
  type PlacedGeometry,
} from "./ObjectGeometryKit";

export type LightingPropFamily = "wall-torch" | "wall-lantern" | "floor-campfire" | "brazier";

const REFERENCE_ROOT = "assets-source/imagegen/model-references-v2/lighting";

const SOURCE_IMAGES: Readonly<Record<LightingPropFamily, string>> = {
  "wall-torch": `${REFERENCE_ROOT}/wall-torch-three-view.png`,
  "wall-lantern": `${REFERENCE_ROOT}/wall-lantern-three-view.png`,
  "floor-campfire": `${REFERENCE_ROOT}/floor-campfire-three-view.png`,
  brazier: `${REFERENCE_ROOT}/brazier-three-view.png`,
};

const TRIANGLE_BUDGETS: Readonly<Record<LightingPropFamily, { target: number; maximum: number }>> =
  {
    "wall-torch": { target: 520, maximum: 700 },
    "wall-lantern": { target: 1_100, maximum: 1_800 },
    "floor-campfire": { target: 900, maximum: 1_500 },
    brazier: { target: 220, maximum: 400 },
  };

interface PartOptions {
  relief?: boolean;
}

function part(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  name: string,
  partId: string,
  materialRole: string,
  { relief = false }: PartOptions = {},
): THREE.Mesh {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.castShadow = true;
  object.receiveShadow = true;
  object.userData.partId = partId;
  object.userData.materialRole = materialRole;
  object.userData.closedVolume = true;
  if (relief) object.userData.explodeWithParent = true;
  return object;
}

function pivot(name: string, partId: string): THREE.Group {
  const object = new THREE.Group();
  object.name = name;
  object.userData.partId = partId;
  object.userData.pivot = true;
  return object;
}

function socket(
  name: string,
  type: string,
  position: readonly [number, number, number],
): THREE.Group {
  const object = new THREE.Group();
  object.name = name;
  object.position.set(...position);
  object.userData.socket = { type };
  return object;
}

function triangleCount(root: THREE.Object3D): number {
  let triangles = 0;
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const position = object.geometry.getAttribute("position");
    if (!position) return;
    const solidTriangles = object.geometry.index
      ? object.geometry.index.count / 3
      : position.count / 3;
    triangles += solidTriangles * (object instanceof THREE.InstancedMesh ? object.count : 1);
  });
  return Math.round(triangles);
}

function finish(root: THREE.Group, family: LightingPropFamily): THREE.Group {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const nodes: Record<string, string> = {};
  const sockets: Record<string, { name: string; type: string; localPosition: number[] }> = {};
  const materialRoles = new Set<string>();

  root.traverse((object) => {
    const partId = object.userData.partId as string | undefined;
    if (partId) nodes[partId] = object.name;
    const socketData = object.userData.socket as { type: string } | undefined;
    if (socketData) {
      sockets[object.name] = {
        name: object.name,
        type: socketData.type,
        localPosition: object.position.toArray(),
      };
    }
    if (object instanceof THREE.Mesh) {
      materialRoles.add(String(object.userData.materialRole ?? "unassigned"));
    }
  });

  const nodeIds = Object.keys(nodes);
  const budget = TRIANGLE_BUDGETS[family];
  root.userData.propFamily = family;
  root.userData.sculptRuntime = {
    sourceImage: SOURCE_IMAGES[family],
    specification: `.scratch/img2threejs/model-references-v2/lighting/${family}/spec.json`,
    approximation: "procedural low-poly reconstruction from admitted three-view crops",
    family,
    units: "meters",
    origin: family.startsWith("wall-") ? "wall-contact" : "floor-contact",
    nodes,
    sockets,
    collider: { type: "box", size: size.toArray(), offset: center.toArray() },
    destructionGroups: {
      mount: nodeIds.filter((id) => id.includes("mount") || id.includes("plate")),
      supports: nodeIds.filter(
        (id) => id.includes("bracket") || id.includes("chain") || id.includes("stem"),
      ),
      body: nodeIds.filter(
        (id) =>
          !id.includes("mount") &&
          !id.includes("plate") &&
          !id.includes("bracket") &&
          !id.includes("chain") &&
          !id.includes("stem"),
      ),
    },
    geometry: {
      triangles: triangleCount(root),
      materialBatches: materialRoles.size,
      materialRoles: [...materialRoles].sort(),
      targetTriangles: budget.target,
      maxTriangles: budget.maximum,
      closedVolumesOnly: true,
    },
    lod: { near: 0, mid: 14, far: 28 },
  };
  return root;
}

function cylinderBetween(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  name: string,
  partId: string,
  materialRole: string,
  radialSegments = 6,
): THREE.Mesh {
  const delta = end.clone().sub(start);
  const object = part(
    new THREE.CylinderGeometry(radius, radius, delta.length(), radialSegments),
    material,
    name,
    partId,
    materialRole,
  );
  object.position.copy(start).add(end).multiplyScalar(0.5);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return object;
}

function charredWoodMaterial(materials: DungeonMaterials): THREE.MeshStandardMaterial {
  return objectMaterialVariant(materials.wood, "charred-wood", (material) => {
    material.name = "Shared charred wood material";
    material.color.multiplyScalar(0.16);
    material.emissive.setHex(0x000000);
    material.emissiveMap = null;
    material.emissiveIntensity = 0;
    material.roughness = Math.max(0.9, material.roughness);
    material.metalness = 0;
  });
}

function blackCoalMaterial(materials: DungeonMaterials): THREE.MeshStandardMaterial {
  return objectMaterialVariant(materials.darkStone, "black-coal", (material) => {
    material.name = "Shared black coal material";
    material.color.setHex(0x171516);
    material.emissive.setHex(0x000000);
    material.emissiveMap = null;
    material.emissiveIntensity = 0;
    material.roughness = 1;
    material.metalness = 0;
  });
}

/** Coal under a live flame: dark crust, warm cracks. */
function hotCoalMaterial(materials: DungeonMaterials): THREE.MeshStandardMaterial {
  return objectMaterialVariant(materials.darkStone, "hot-coal", (material) => {
    material.name = "Shared hot coal material";
    material.color.setHex(0x3b2a24);
    material.emissive.setHex(0xa33c14);
    material.emissiveMap = material.map;
    material.emissiveIntensity = 0.5;
    material.roughness = 1;
    material.metalness = 0;
    material.userData.localReadableCoal = true;
  });
}

/** One iron for all fire fixtures. Edges stay readable outside the light cone. */
function fixtureIronMaterial(materials: DungeonMaterials): THREE.MeshStandardMaterial {
  return objectMaterialVariant(materials.iron, "fixture-iron", (material) => {
    material.name = "Shared fixture iron";
    material.color.offsetHSL(0, -0.015, 0.075);
    material.roughness = 0.66;
    material.metalness = 0.5;
    material.envMapIntensity = Math.max(material.envMapIntensity, 1.2);
    material.emissive.copy(material.color);
    material.emissiveMap = material.map;
    material.emissiveIntensity = 0.06;
  });
}

function restrainedEmberMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0x6f2d17,
    emissive: 0xc34f1d,
    emissiveIntensity: 0.58,
    roughness: 0.88,
    metalness: 0,
    toneMapped: true,
  });
  material.name = "Brazier restrained ember material";
  return material;
}

/** Flat forged plate with a clipped outline and a chamfered rim. */
function forgedPlateGeometry(
  width: number,
  height: number,
  point: number,
  thickness = 0.05,
): THREE.BufferGeometry {
  const half = width / 2;
  const shoulder = height / 2 - point;
  const shape = new THREE.Shape(
    [
      [0, -height / 2],
      [half * 0.72, -shoulder],
      [half, -shoulder * 0.35],
      [half, shoulder],
      [half * 0.45, height / 2],
      [-half * 0.45, height / 2],
      [-half, shoulder],
      [-half, -shoulder * 0.35],
      [-half * 0.72, -shoulder],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - 0.018,
    steps: 1,
    curveSegments: 1,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    bevelOffset: -0.018,
  });
  // The rear bevel sinks into the wall.
  geometry.translate(0, 0, -0.014);
  return projectBoxUvs(geometry, "y");
}

function wallTorch(materials: DungeonMaterials): THREE.Group {
  const root = pivot("Wall torch base", "root");
  const iron = fixtureIronMaterial(materials);

  const mount = pivot("Torch wall plate", "wall-mount");
  mount.add(
    part(
      mergePlaced([
        { geometry: forgedPlateGeometry(0.27, 0.66, 0.12) },
        { geometry: studGeometry(0.036), position: [0, 0.23, 0.04] },
        { geometry: studGeometry(0.036), position: [0, -0.19, 0.04] },
      ]),
      iron,
      "Torch forged shield plate",
      "shield-plate",
      "blackened-iron",
    ),
  );
  root.add(mount, socket("Wall contact socket", "wall", [0, 0, -0.014]));

  const bracket = pivot("Torch scroll bracket", "scroll-bracket");
  bracket.add(
    part(
      mergePlaced([
        {
          geometry: strapGeometry(
            [
              [0.02, -0.06],
              [0.17, -0.1],
              [0.33, -0.05],
              [0.45, 0.07],
              [0.52, 0.22],
            ],
            0.045,
            0.06,
          ),
        },
        { geometry: bevelBoxGeometry([0.05, 0.045, 0.5], 0.01), position: [0, 0.23, 0.27] },
        {
          geometry: new THREE.TorusGeometry(0.092, 0.026, 4, 8),
          position: [0, 0.23, 0.61],
          rotation: [Math.PI / 2, 0, 0],
        },
      ]),
      iron,
      "Torch forged bracket",
      "scroll-bracket-arm",
      "blackened-iron",
    ),
  );
  root.add(bracket);

  const handlePivot = pivot("Torch tapered handle pivot", "handle-pivot");
  const handle = part(
    new THREE.CylinderGeometry(0.076, 0.046, 0.76, 7),
    materials.wood,
    "Torch tapered handle",
    "tapered-handle",
    "aged-wood",
  );
  handle.position.set(0, 0.25, 0.61);
  handlePivot.add(handle);

  const cup = new THREE.LatheGeometry(
    [
      [0.02, 0],
      [0.092, 0.012],
      [0.165, 0.12],
      [0.19, 0.2],
      [0.162, 0.2],
      [0.14, 0.12],
      [0.02, 0.09],
      [0.02, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    8,
  );
  const prongs: PlacedGeometry[] = [0, 1, 2, 3].map((index) => {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    return {
      geometry: new THREE.ConeGeometry(0.026, 0.24, 4),
      position: [Math.sin(angle) * 0.2, 0.82, 0.61 + Math.cos(angle) * 0.2],
      rotation: [Math.cos(angle) * 0.24, 0, -Math.sin(angle) * 0.24],
    };
  });
  const basket = pivot("Torch basket pivot", "basket-pivot");
  basket.add(
    part(
      mergePlaced([
        { geometry: cup, position: [0, 0.55, 0.61] },
        ...prongs,
        // Bands and pommel hold the shaft and break its outline.
        {
          geometry: new THREE.CylinderGeometry(0.085, 0.081, 0.05, 7),
          position: [0, 0.47, 0.61],
        },
        {
          geometry: new THREE.CylinderGeometry(0.064, 0.061, 0.045, 7),
          position: [0, 0, 0.61],
        },
        {
          geometry: new THREE.ConeGeometry(0.062, 0.13, 6),
          position: [0, -0.17, 0.61],
          rotation: [Math.PI, 0, 0],
        },
      ]),
      iron,
      "Torch iron fire cup",
      "fire-cup",
      "blackened-iron",
    ),
  );
  const lumps: PlacedGeometry[] = [0, 1, 2, 3, 4].map((index) => {
    const angle = (index / 5) * Math.PI * 2;
    return {
      geometry: new THREE.TetrahedronGeometry(0.06, 0),
      position: [
        Math.sin(angle) * 0.085,
        0.735 + (index % 2) * 0.014,
        0.61 + Math.cos(angle) * 0.085,
      ],
      rotation: [angle * 0.4, angle, angle * 0.25],
    };
  });
  basket.add(
    part(
      mergePlaced([
        {
          geometry: new THREE.CylinderGeometry(0.15, 0.14, 0.05, 8),
          position: [0, 0.7, 0.61],
        },
        ...lumps,
      ]),
      hotCoalMaterial(materials),
      "Torch charcoal bed",
      "basket-charcoal-bed",
      "black-coal",
    ),
  );
  root.add(handlePivot, basket, socket("Torch flame socket", "flame", [0, 0.86, 0.61]));
  root.userData.detailInventory = [
    "small forged plate with a clipped outline",
    "curved strap and straight arm that clasp the shaft",
    "wooden shaft with iron bands and pommel",
    "octagonal fire cup with four prongs and a hot coal bed",
  ];
  return finish(root, "wall-torch");
}

const LANTERN_CAGE_Z = 0.42;

function wallLantern(materials: DungeonMaterials): THREE.Group {
  const root = pivot("Wall lantern base", "root");
  const iron = fixtureIronMaterial(materials);

  const mount = pivot("Lantern wall mount pivot", "wall-mount");
  mount.add(
    part(
      mergePlaced([
        { geometry: forgedPlateGeometry(0.25, 0.6, 0.1), position: [0, 0.36, 0] },
        { geometry: studGeometry(0.034), position: [0, 0.2, 0.04] },
        { geometry: studGeometry(0.034), position: [0, 0.58, 0.04] },
        // Arm, brace and hook carry the cage.
        {
          geometry: bevelBoxGeometry([0.05, 0.05, 0.5], 0.011),
          position: [0, 0.52, 0.26],
        },
        {
          geometry: strapGeometry(
            [
              [0.02, 0.24],
              [0.13, 0.27],
              [0.23, 0.37],
              [0.28, 0.5],
            ],
            0.038,
            0.045,
          ),
        },
        {
          geometry: new THREE.TorusGeometry(0.04, 0.012, 4, 8),
          position: [0, 0.465, LANTERN_CAGE_Z],
        },
      ]),
      iron,
      "Lantern forged wall arm",
      "wall-plate-and-bracket",
      "blackened-iron",
    ),
  );
  root.add(mount, socket("Lantern wall contact socket", "wall", [0, 0.36, -0.014]));

  const cage = pivot("Lantern cage pivot", "cage-pivot");
  const posts: PlacedGeometry[] = [];
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      posts.push({
        geometry: new THREE.BoxGeometry(0.03, 0.47, 0.03),
        position: [x * 0.137, -0.04, LANTERN_CAGE_Z + z * 0.137],
      });
  cage.add(
    part(
      mergePlaced([
        ...posts,
        // Pyramid roof with a broad eave: the outline that reads as a lantern.
        {
          geometry: new THREE.CylinderGeometry(0.045, 0.265, 0.17, 4),
          position: [0, 0.31, LANTERN_CAGE_Z],
          rotation: [0, Math.PI / 4, 0],
        },
        {
          geometry: new THREE.CylinderGeometry(0.05, 0.05, 0.05, 4),
          position: [0, 0.415, LANTERN_CAGE_Z],
          rotation: [0, Math.PI / 4, 0],
        },
        {
          geometry: bevelBoxGeometry([0.34, 0.045, 0.34], 0.012),
          position: [0, 0.205, LANTERN_CAGE_Z],
        },
        {
          geometry: bevelBoxGeometry([0.35, 0.06, 0.35], 0.016),
          position: [0, -0.3, LANTERN_CAGE_Z],
        },
        {
          geometry: new THREE.ConeGeometry(0.1, 0.09, 4),
          position: [0, -0.37, LANTERN_CAGE_Z],
          rotation: [Math.PI, Math.PI / 4, 0],
        },
      ]),
      iron,
      "Lantern square iron cage",
      "cage",
      "blackened-iron",
    ),
    part(
      mergePlaced([
        {
          geometry: new THREE.CylinderGeometry(0.075, 0.115, 0.1, 8),
          position: [0, -0.22, LANTERN_CAGE_Z],
        },
        {
          geometry: new THREE.CylinderGeometry(0.036, 0.046, 0.06, 6),
          position: [0, -0.14, LANTERN_CAGE_Z],
        },
      ]),
      materials.brass,
      "Lantern brass oil reservoir",
      "brass-reservoir",
      "aged-brass",
    ),
  );
  root.add(cage, socket("Lantern flame socket", "flame", [0, 0.03, LANTERN_CAGE_Z]));
  root.userData.detailInventory = [
    "small forged plate with arm, brace and hook",
    "square cage under a pyramid roof",
    "brass oil reservoir below the flame socket",
  ];
  return finish(root, "wall-lantern");
}

function floorCampfire(materials: DungeonMaterials, variant: number): THREE.Group {
  const root = pivot("Floor campfire base", "root");
  root.rotation.y = (variant % 4) * (Math.PI / 5);
  root.add(socket("Campfire floor contact socket", "floor", [0, 0, 0]));

  const ash = part(
    new THREE.CylinderGeometry(0.48, 0.5, 0.045, 10),
    materials.darkStone,
    "Campfire ash bed",
    "decagonal-ash-pan",
    "ash-stone",
  );
  ash.position.y = 0.0225;
  root.add(ash);

  const ring = pivot("Campfire stone ring", "stone-ring-pivot");
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2 + (index % 2) * 0.035;
    const stone = part(
      new THREE.DodecahedronGeometry(0.105 + (index % 3) * 0.008, 0),
      materials.stone,
      `Campfire ring stone ${index + 1}`,
      `ring-stone-${index + 1}`,
      "faceted-stone",
    );
    stone.scale.set(1.12 + (index % 2) * 0.08, 0.72 + (index % 3) * 0.04, 0.94);
    stone.position.set(Math.sin(angle) * 0.39, 0.11, Math.cos(angle) * 0.39);
    stone.rotation.set(0.05 * (index % 2), angle, 0.04 * ((index % 3) - 1));
    ring.add(stone);
  }
  root.add(ring);

  const logs = pivot("Campfire log triangle", "log-triangle-pivot");
  const charredWood = charredWoodMaterial(materials);
  const logAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  for (const [index, angle] of logAngles.entries()) {
    const start = new THREE.Vector3(Math.sin(angle) * 0.24, 0.15, Math.cos(angle) * 0.24);
    const apexAngle = angle + Math.PI;
    const end = new THREE.Vector3(Math.sin(apexAngle) * 0.025, 0.43, Math.cos(apexAngle) * 0.025);
    const log = cylinderBetween(
      start,
      end,
      0.06,
      charredWood,
      `Campfire charred log ${index + 1}`,
      `charred-log-${index + 1}`,
      "charred-wood",
    );
    logs.add(log);
  }
  root.add(logs);

  const coals = pivot("Campfire coal bed", "coal-bed-pivot");
  const blackCoal = blackCoalMaterial(materials);
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const coal = part(
      new THREE.DodecahedronGeometry(0.052 + (index % 2) * 0.008, 0),
      blackCoal,
      `Campfire coal lump ${index + 1}`,
      `coal-lump-${index + 1}`,
      "black-coal",
    );
    coal.position.set(Math.cos(angle) * 0.09, 0.105 + (index % 2) * 0.012, Math.sin(angle) * 0.09);
    coal.rotation.set(angle * 0.7, angle, angle * 0.4);
    coals.add(coal);
  }
  root.add(
    coals,
    socket("Campfire flame socket", "flame", [0, 0.32, 0]),
    socket("Campfire smoke socket", "smoke", [0, 0.58, 0]),
  );
  return finish(root, "floor-campfire");
}

function createClosedBowlGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.13, -0.16),
    new THREE.Vector2(0.38, -0.1),
    new THREE.Vector2(0.48, 0.08),
    new THREE.Vector2(0.5, 0.17),
    new THREE.Vector2(0.42, 0.18),
    new THREE.Vector2(0.39, 0.09),
    new THREE.Vector2(0.31, -0.035),
    new THREE.Vector2(0.13, -0.08),
    new THREE.Vector2(0.13, -0.16),
  ];
  return new THREE.LatheGeometry(profile, 8);
}

function brazier(materials: DungeonMaterials): THREE.Group {
  const root = pivot("Brazier base", "root");
  root.add(socket("Brazier floor contact socket", "floor", [0, 0, 0]));
  const iron = fixtureIronMaterial(materials);
  const lowerFoot = part(
    new THREE.CylinderGeometry(0.29, 0.32, 0.12, 8),
    iron,
    "Brazier broad octagonal lower foot",
    "lower-foot",
    "blackened-iron",
  );
  lowerFoot.position.y = 0.06;
  const upperFoot = part(
    new THREE.CylinderGeometry(0.24, 0.28, 0.1, 8),
    iron,
    "Brazier stepped octagonal upper foot",
    "upper-foot",
    "blackened-iron",
  );
  upperFoot.position.y = 0.17;
  const stem = part(
    new THREE.CylinderGeometry(0.17, 0.235, 0.52, 8),
    iron,
    "Brazier centered octagonal tapered stem",
    "octagonal-stem",
    "blackened-iron",
  );
  stem.position.y = 0.46;
  const collar = part(
    new THREE.CylinderGeometry(0.245, 0.225, 0.1, 8),
    iron,
    "Brazier octagonal bowl support collar",
    "bowl-support-collar",
    "blackened-iron",
  );
  collar.position.y = 0.75;
  const bowl = part(
    createClosedBowlGeometry(),
    iron,
    "Brazier shallow octagonal iron bowl",
    "octagonal-bowl",
    "blackened-iron",
  );
  bowl.position.y = 0.93;
  const rim = part(
    new THREE.TorusGeometry(0.495, 0.03, 4, 8),
    iron,
    "Brazier thin octagonal rolled rim",
    "octagonal-rim",
    "blackened-iron",
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.105;

  const coal = hotCoalMaterial(materials);
  const coalBed = part(
    new THREE.CylinderGeometry(0.34, 0.37, 0.055, 8),
    coal,
    "Brazier recessed charcoal bed",
    "charcoal-bed",
    "black-coal",
  );
  coalBed.position.y = 1.055;
  const coalLumps = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.072, 0), coal, 5);
  coalLumps.name = "Brazier faceted coal lumps";
  coalLumps.castShadow = true;
  coalLumps.receiveShadow = true;
  coalLumps.userData.partId = "coal-lumps";
  coalLumps.userData.materialRole = "black-coal";
  coalLumps.userData.closedVolume = true;
  coalLumps.userData.instanceCount = 5;
  const ember = restrainedEmberMaterial();
  const emberLumps = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.046, 0), ember, 4);
  emberLumps.name = "Brazier restrained ember nodes";
  emberLumps.castShadow = true;
  emberLumps.receiveShadow = true;
  emberLumps.userData.partId = "ember-nodes";
  emberLumps.userData.materialRole = "restrained-ember";
  emberLumps.userData.closedVolume = true;
  emberLumps.userData.instanceCount = 4;
  const transform = new THREE.Object3D();
  for (let index = 0; index < coalLumps.count; index += 1) {
    const angle = (index / coalLumps.count) * Math.PI * 2 + 0.2;
    transform.position.set(
      Math.sin(angle) * 0.21,
      1.105 + (index % 2) * 0.018,
      Math.cos(angle) * 0.2,
    );
    transform.rotation.set(angle * 0.4, angle, angle * 0.25);
    transform.updateMatrix();
    coalLumps.setMatrixAt(index, transform.matrix);
  }
  coalLumps.instanceMatrix.needsUpdate = true;
  for (let index = 0; index < emberLumps.count; index += 1) {
    const angle = (index / emberLumps.count) * Math.PI * 2 + 0.65;
    transform.position.set(Math.sin(angle) * 0.13, 1.115, Math.cos(angle) * 0.12);
    transform.rotation.set(angle * 0.3, angle, angle * 0.2);
    transform.updateMatrix();
    emberLumps.setMatrixAt(index, transform.matrix);
  }
  emberLumps.instanceMatrix.needsUpdate = true;

  root.add(
    lowerFoot,
    upperFoot,
    stem,
    collar,
    bowl,
    rim,
    coalBed,
    coalLumps,
    emberLumps,
    socket("Brazier flame socket", "flame", [0, 1.19, 0]),
  );
  root.userData.detailInventory = [
    "two-step octagonal foot",
    "tapered octagonal stem and support collar",
    "shallow closed bowl with thin rolled rim",
    "recessed coal bed with restrained ember nodes",
  ];
  return finish(root, "brazier");
}

export function createLightingPropBase(
  family: LightingPropFamily,
  materials: DungeonMaterials,
  variant = 0,
): THREE.Group {
  if (family === "wall-torch") return wallTorch(materials);
  if (family === "wall-lantern") return wallLantern(materials);
  if (family === "floor-campfire") return floorCampfire(materials, variant);
  return brazier(materials);
}
