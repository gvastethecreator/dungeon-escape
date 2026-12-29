/** How the 2D map is brightened per biome, so dark texture packs stay readable. */
export interface EditorLightingProfile {
  mapBrightness: number;
  mapContrast: number;
  mapSaturation: number;
  mapAmbientOpacity: number;
  mapEdgeOpacity: number;
  mapGlowOpacity: number;
}

const PROFILE_DATA: Record<string, EditorLightingProfile> = {
  ancient: {
    mapBrightness: 1.26,
    mapContrast: 1.08,
    mapSaturation: 1.02,
    mapAmbientOpacity: 0.1,
    mapEdgeOpacity: 0.22,
    mapGlowOpacity: 0.42,
  },
  molten: {
    mapBrightness: 1.34,
    mapContrast: 1.1,
    mapSaturation: 1.08,
    mapAmbientOpacity: 0.11,
    mapEdgeOpacity: 0.23,
    mapGlowOpacity: 0.5,
  },
  frost: {
    mapBrightness: 1.06,
    mapContrast: 1.06,
    mapSaturation: 1.02,
    mapAmbientOpacity: 0.07,
    mapEdgeOpacity: 0.18,
    mapGlowOpacity: 0.34,
  },
  grim: {
    mapBrightness: 1.3,
    mapContrast: 1.08,
    mapSaturation: 1.03,
    mapAmbientOpacity: 0.1,
    mapEdgeOpacity: 0.22,
    mapGlowOpacity: 0.4,
  },
  verdant: {
    mapBrightness: 1.28,
    mapContrast: 1.08,
    mapSaturation: 1.06,
    mapAmbientOpacity: 0.1,
    mapEdgeOpacity: 0.21,
    mapGlowOpacity: 0.42,
  },
  ash: {
    mapBrightness: 1.28,
    mapContrast: 1.08,
    mapSaturation: 1.02,
    mapAmbientOpacity: 0.1,
    mapEdgeOpacity: 0.22,
    mapGlowOpacity: 0.42,
  },
  iron: {
    mapBrightness: 1.25,
    mapContrast: 1.1,
    mapSaturation: 1,
    mapAmbientOpacity: 0.1,
    mapEdgeOpacity: 0.24,
    mapGlowOpacity: 0.4,
  },
  obsidian: {
    mapBrightness: 1.72,
    mapContrast: 1.16,
    mapSaturation: 1.08,
    mapAmbientOpacity: 0.16,
    mapEdgeOpacity: 0.3,
    mapGlowOpacity: 0.56,
  },
  sunken: {
    mapBrightness: 1.55,
    mapContrast: 1.12,
    mapSaturation: 1.08,
    mapAmbientOpacity: 0.14,
    mapEdgeOpacity: 0.27,
    mapGlowOpacity: 0.5,
  },
  fungal: {
    mapBrightness: 1.48,
    mapContrast: 1.1,
    mapSaturation: 1.1,
    mapAmbientOpacity: 0.14,
    mapEdgeOpacity: 0.25,
    mapGlowOpacity: 0.5,
  },
  backrooms: {
    mapBrightness: 1.24,
    mapContrast: 1.08,
    mapSaturation: 0.96,
    mapAmbientOpacity: 0.1,
    mapEdgeOpacity: 0.2,
    mapGlowOpacity: 0.38,
  },
  inferno: {
    mapBrightness: 1.52,
    mapContrast: 1.14,
    mapSaturation: 1.02,
    mapAmbientOpacity: 0.16,
    mapEdgeOpacity: 0.28,
    mapGlowOpacity: 0.54,
  },
};

const FALLBACK_PROFILE = PROFILE_DATA.ash;

export function resolveEditorLightingProfile(themeKey: string): EditorLightingProfile {
  return PROFILE_DATA[themeKey] ?? FALLBACK_PROFILE;
}

export const EDITOR_LIGHTING_THEME_KEYS = Object.freeze(Object.keys(PROFILE_DATA));
