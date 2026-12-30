import type { DungeonMoodId } from "./DungeonMood";

// Shadow colour, the size and coherence of reflected sources, the finish
// of wall ornaments and the optical density of the shafts share a palette.
interface SurfaceResponse {
  air: [number, number, number];
  gain: number;
  width: number;
  length: number;
  clarity: number;
  roughness: number;
  dust: number;
}
export const surfaceResponse: Record<DungeonMoodId, SurfaceResponse> = {
  ancient: {
    air: [0.83, 0.9, 1.07],
    gain: 1,
    width: 1,
    length: 1,
    clarity: 0,
    roughness: 0.55,
    dust: 0.155,
  },
  frost: {
    air: [0.75, 0.99, 1.18],
    gain: 1,
    width: 0.82,
    length: 1.32,
    clarity: 1,
    roughness: 0.54,
    dust: 0.115,
  },
  inferno: {
    air: [1.08, 0.58, 0.54],
    gain: 0.88,
    width: 1.12,
    length: 0.92,
    clarity: 0.58,
    roughness: 0.28,
    dust: 0.115,
  },
  backrooms: {
    air: [1.01, 1, 0.74],
    gain: 0,
    width: 1,
    length: 1,
    clarity: 0,
    roughness: 0.55,
    dust: 0.115,
  },
  molten: {
    air: [1.16, 0.81, 0.71],
    gain: 0.68,
    width: 1.16,
    length: 0.72,
    clarity: 0.24,
    roughness: 0.69,
    dust: 0.145,
  },
  grim: {
    air: [0.84, 1.03, 0.79],
    gain: 0.46,
    width: 0.64,
    length: 0.76,
    clarity: 0.16,
    roughness: 0.78,
    dust: 0.137,
  },
  verdant: {
    air: [0.88, 1.1, 0.82],
    gain: 0.76,
    width: 0.87,
    length: 0.94,
    clarity: 0.29,
    roughness: 0.68,
    dust: 0.15,
  },
  ash: {
    air: [1.02, 0.95, 0.9],
    gain: 0.38,
    width: 0.69,
    length: 0.61,
    clarity: 0.08,
    roughness: 0.91,
    dust: 0.16,
  },
  iron: {
    air: [0.83, 0.94, 1.09],
    gain: 0.92,
    width: 0.58,
    length: 1.17,
    clarity: 0.49,
    roughness: 0.43,
    dust: 0.151,
  },
  obsidian: {
    air: [0.99, 0.81, 1.19],
    gain: 0.72,
    width: 0.59,
    length: 1.29,
    clarity: 0.91,
    roughness: 0.38,
    dust: 0.158,
  },
  sunken: {
    air: [0.72, 1.07, 1.12],
    gain: 0.92,
    width: 1.07,
    length: 1.18,
    clarity: 0.76,
    roughness: 0.42,
    dust: 0.151,
  },
  fungal: {
    air: [1.09, 0.85, 1.13],
    gain: 0.73,
    width: 0.9,
    length: 0.84,
    clarity: 0.43,
    roughness: 0.61,
    dust: 0.147,
  },
};
