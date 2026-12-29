import * as THREE from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";

// One related wall slot for each hanging atlas slot (20–27). Pulleys over
// hoists, a vent below its duct, a leak above a collapsed hull patch, etc.
export const wallBelow: Record<DungeonMoodId, readonly number[]> = {
  ancient: [4, 4, 9, 4, 0, 2, 3, 8],
  frost: [8, 4, 6, 1, 2, 3, 6, 4],
  inferno: [],
  backrooms: [9, 0, 7, 0, 8, 5, 0, 1],
  molten: [1, 8, 4, 1, 9, 6, 5, 2],
  grim: [8, 1, 2, 3, 1, 7, 9, 4],
  verdant: [3, 5, 5, 5, 1, 4, 3, 3],
  ash: [7, 2, 0, 0, 5, 9, 4, 6],
  iron: [1, 6, 4, 4, 0, 2, 7, 3],
  obsidian: [8, 9, 0, 5, 4, 1, 2, 7],
  sunken: [4, 6, 2, 7, 4, 9, 6, 4],
  fungal: [0, 3, 2, 4, 0, 1, 5, 9],
};

// Powder, oxides and lichen on the broken edges of the contact shadow.
export const deposit: Record<DungeonMoodId, number> = {
  ancient: 0x948154,
  frost: 0xa4c6cb,
  inferno: 0x951d22,
  backrooms: 0x927843,
  molten: 0x834422,
  grim: 0x888065,
  verdant: 0x678340,
  ash: 0x9e9585,
  iron: 0x995a36,
  obsidian: 0x765592,
  sunken: 0x417565,
  fungal: 0x82854a,
};

/** Bake one shared mask at scene creation. Leave the original dark core
 * in contact with the object, and break up the rim along short fractures. */
export function weatherContact(texture: THREE.Texture): void {
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  // Composite directly onto the existing contact gradient without a readback.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5,
        v = y / size - 0.5;
      const grit = THREE.MathUtils.euclideanModulo(Math.sin(x * 117 + y * 43) * 9873, 1);
      const r =
        Math.hypot(u, v) + 0.026 * Math.sin(29 * u + 7 * v) + 0.018 * Math.cos(49 * v - 4 * u);
      const lip = 1 - THREE.MathUtils.smoothstep(Math.abs(r - 0.31), 0.035, 0.14);
      if (lip < 0.04) continue;
      const crack = Math.sin(5 * Math.atan2(v, u) + r * 6 + 0.28 * Math.sin(r * 63));
      const chipped = Math.abs(crack) < 0.07 + grit * 0.16;
      ctx.fillStyle = chipped ? "#000" : grit > 0.67 ? "#aaa" : "#222";
      ctx.globalAlpha = lip * (chipped ? 0.73 : 0.48 * grit);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
}

// The two samples run out of phase with the authored repeat. Cut into
// the edge with the same height that supplies the fine tangent slope.
// Return pigment, slope gain, roughness delta and exposed facets.
const relief = /* glsl */ `
  float tooth = fleck.b-fleck.a*0.8-0.1;
  float cut = height-mix(profile.y,profile.x,paving)+0.12*tooth+0.063*patchHeight;
  float joint = 1.0-smoothstep(-0.075,0.052,cut);
  float lip = 4.0*joint*(1.0-joint);
  float closeRange = 1.0-smoothstep(3.4,8.0,distanceZ);
  float foot = (1.0-paving)*(1.0-smoothstep(0.02,0.47,y+0.22*patchHeight+0.16*tooth));
  float grainGain = closeRange*profile.z*(1.12+1.42*lip+0.52*foot);
  float face = clamp(1.0+0.54*patchHeight+tooth*grainGain+0.27*lip
    -mix(0.34,0.68,paving)*joint-0.33*foot,0.18,1.65);
  float rough = 0.25*joint+0.09*foot+closeRange*(0.11*tooth-0.078*paving*profile.w*(1.0-joint));
  float facet = smoothstep(-0.18,0.16,tooth+patchHeight*0.44);
  return vec4(face,grainGain,rough,facet);
`;

export const reliefGLSL = `
vec4 surfaceRelief(vec4 profile,vec4 fleck,float patchHeight,float height,float y,float distanceZ,float paving){
  ${relief}
}`;

export const reliefWGSL = `
fn surfaceRelief(profile:vec4f,fleck:vec4f,patchHeight:f32,height:f32,y:f32,distanceZ:f32,paving:f32)->vec4f{
  ${relief.replaceAll("float ", "let ").replace("vec4(", "vec4f(")}
}`;
