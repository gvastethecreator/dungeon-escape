import { listBiomeIds, type BiomeId } from "./BiomeIdentity";
import type { AssetLibrary } from "../world/AssetLibrary";
import { enemyAnimationSetsForMood, enemyAtlasSrcForMood } from "../world/EnemySpriteAtlas";
import { biomeSpriteDecorTextureUrl } from "../world/BiomeSpriteDecorCatalogs.generated";
import { uncannyWallAtlasUrl } from "../world/UncannyWallCatalog.generated";

type Progress = (id: BiomeId, n: number, total: number) => void;
interface Welcome {
  first: BiomeId;
  progress: Progress;
  ready: () => void;
  signal: AbortSignal;
}
let welcome: Welcome | undefined;

// Initialise the real renderer under the boot screen. Hold the module before
// it binds play controls. The shell releases it on the first player choice.
export function prepareWelcomeGraphics(first: BiomeId, signal: AbortSignal, progress: Progress) {
  return new Promise<void>((ready, reject) => {
    welcome = { first, signal, progress, ready };
    void import("../main").catch(reject);
  });
}

export function takeWelcomeGraphics() {
  const request = welcome;
  welcome = undefined;
  return request;
}

// Keep the large sprite sheets compressed in the HTTP cache until selected.
// Decoding all eleven colour and relief pairs would cost over a gigabyte.
async function prime(url: string) {
  const response = await fetch(url, { cache: import.meta.env.PROD ? "force-cache" : "default" });
  if (!response.ok) throw new Error(url + " " + response.status);
  await response.blob();
}

export async function prepareWelcomeAssets(
  assets: AssetLibrary,
  first: BiomeId,
  progress: Progress,
) {
  const maps = listBiomeIds();
  for (const [i, id] of maps.entries()) {
    progress(id, i, maps.length);
    await Promise.all([
      assets.prepareArchitecture(id),
      prime(biomeSpriteDecorTextureUrl(id)),
      prime(uncannyWallAtlasUrl(id)),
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
}
