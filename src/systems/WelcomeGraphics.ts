import { recordLoad } from "../ui/LoadRecovery";
import { mapLanguage, listBiomeIds, type BiomeId } from "./BiomeIdentity";
import type { AssetLibrary } from "../world/AssetLibrary";
import { enemyAnimationSetsForMood, enemyAtlasSrcForMood } from "../world/EnemySpriteAtlas";
import { biomeSpriteDecorTextureUrl } from "../world/BiomeSpriteDecorCatalogs.generated";
import { uncannyWallAtlasUrl } from "../world/UncannyWallCatalog.generated";

type Stage = BiomeId | "scene" | "lights" | "surfaces" | "passage";
const maps = listBiomeIds();
type Progress = (stage: Stage, completed: number, total: number) => void;
interface Welcome {
  first: BiomeId;
  progress: (stage: Stage) => void;
  ready: () => void;
  signal: AbortSignal;
}
let welcome: Welcome | undefined;

// Initialise the real renderer under the boot screen. Hold the module before
// it binds play controls. The shell releases it on the first player choice.
export function prepareWelcomeGraphics(first: BiomeId, signal: AbortSignal, progress: Progress) {
  return new Promise<void>((ready, reject) => {
    let completed = 0;
    welcome = {
      first,
      signal,
      ready,
      progress: (stage) => progress(stage, completed++, maps.length + 4),
    };
    void import("../main").catch(reject);
  });
}

export function takeWelcomeGraphics() {
  const request = welcome;
  welcome = undefined;
  return request;
}

// Keep the large sprite sheets compressed in the HTTP cache until selected.
// Decoding all colour and relief pairs would cost over a gigabyte.
let pendingSheets = 0;
let loadedSheets = 0;
export function waitingForSheets() {
  if (!pendingSheets) return "";
  return (mapLanguage === "es" ? "Texturas" : "Textures") + " · " + loadedSheets;
}

async function prime(url: string) {
  const label = url.split("/").slice(-2).join("/");
  pendingSheets++;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const timeout = AbortSignal.timeout(8500);
      try {
        await readSheet(url, timeout);
        return;
      } catch (error) {
        if (!timeout.aborted || attempt) throw error;
        recordLoad(label + " · 8500 ms · " + (mapLanguage === "es" ? "reintento" : "retry"));
      }
    }
  } finally {
    pendingSheets--;
    loadedSheets++;
  }
}
async function readSheet(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    cache: import.meta.env.PROD ? "force-cache" : "default",
  });
  if (!response.ok) throw new Error(url + " " + response.status);
  const file = await response.blob();
  if (!file.size || file.type.startsWith("text/html")) throw new Error("Missing map file " + url);
}

export function prepareWelcomeAssets(
  assets: AssetLibrary,
  first: BiomeId,
  progress: Welcome["progress"],
) {
  // Prepare at most two rooms at once. Only the selected room blocks scene
  // assembly. The remaining rooms still finish before graphics warmup.
  const pending = maps.filter((id) => id !== first).values();
  async function loadRoom(id: BiomeId) {
    progress(id);
    await Promise.all([
      assets.prepareArchitecture(id),
      id !== "inferno" && prime(biomeSpriteDecorTextureUrl(id)),
      id !== "inferno" && prime(uncannyWallAtlasUrl(id)),
      id !== "inferno" &&
        prime(
          "/assets/textures/relief/" +
            (id === "ancient" ? "ancient-finish" : id + "-props") +
            ".webp",
        ),
      id === "ancient" ? prime("/assets/textures/ancient-masonry.webp") : undefined,
      id === first
        ? assets.prepareEnemyAtlas(enemyAnimationSetsForMood(id).carrion.movement)
        : Promise.all([
            prime(enemyAtlasSrcForMood(id)),
            prime("/assets/textures/relief/" + id + "-enemies.webp"),
          ]),
    ]);
  }
  async function loadRooms() {
    for (const id of pending) await loadRoom(id);
  }
  const selected = loadRoom(first);
  return { selected, remaining: Promise.all([selected.then(loadRooms), loadRooms()]) };
}
