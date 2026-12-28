import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { SceneTextureRegistry } from "../src/systems/SceneTextureRegistry";
import { AssetLibrary, ITEM_FRAMES, spriteRelief } from "../src/world/AssetLibrary";
import { ENEMY_ANIMATIONS } from "../src/world/EnemySpriteAtlas";

function layerTextures(layer: {
  albedo: THREE.Texture;
  normal: THREE.Texture | null;
  rough: THREE.Texture | null;
  depth: THREE.Texture | null;
}): THREE.Texture[] {
  return [layer.albedo, layer.normal, layer.rough, layer.depth].filter(
    (texture): texture is THREE.Texture => texture !== null,
  );
}

describe("AssetLibrary texture registration", () => {
  test("shares atlas sources with independent crops and applies the latest policy after loading", () => {
    const prototype = THREE.TextureLoader.prototype;
    const originalLoad = prototype.load;
    const pending: Array<{
      texture: THREE.Texture;
      onLoad: ((texture: THREE.Texture) => void) | undefined;
    }> = [];
    prototype.load = ((_url: string, onLoad?: (texture: THREE.Texture) => void) => {
      const texture = new THREE.Texture({ width: 0, height: 0 });
      pending.push({ texture, onLoad });
      return texture;
    }) as typeof prototype.load;

    try {
      const registry = new SceneTextureRegistry(false);
      const assets = new AssetLibrary(registry);
      expect(pending).toHaveLength(0);
      const flask = assets.item(ITEM_FRAMES.resolveFlask);
      const key = assets.item(ITEM_FRAMES.ironKey);
      expect(pending).toHaveLength(2);
      expect(spriteRelief(key)!.source).toBe(spriteRelief(flask)!.source);
      expect(spriteRelief(key)!.offset.equals(key.offset)).toBe(true);
      expect(key).not.toBe(flask);
      expect(key.source).toBe(flask.source);
      expect(key.version).toBe(0);
      expect(key.offset.toArray()).not.toEqual(flask.offset.toArray());
      const keyOffset = key.offset.clone();
      flask.offset.set(0, 0);
      expect(key.offset.equals(keyOffset)).toBe(true);
      expect(registry.diagnostics().pending).toBe(4);

      registry.setSmoothing(true);
      const loaded = pending[0]!;
      loaded.texture.image = { width: 8, height: 8 };
      loaded.onLoad?.(loaded.texture);
      const relief = pending[1]!;
      relief.texture.image = { width: 8, height: 8 };
      relief.onLoad?.(relief.texture);

      expect(loaded.texture.magFilter).toBe(THREE.LinearFilter);
      expect(loaded.texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(key.image).toBe(loaded.texture.image);
      expect(key.version).toBeGreaterThan(0);
      expect(key.magFilter).toBe(THREE.LinearFilter);
      expect(key.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(registry.diagnostics().pending).toBe(0);
      const lateFrame = assets.item(ITEM_FRAMES.reliquary);
      expect(lateFrame.source).toBe(flask.source);
      expect(lateFrame.magFilter).toBe(THREE.LinearFilter);
      expect(pending).toHaveLength(2);
      registry.setSmoothing(false);
      expect([flask, key, lateFrame].every((t) => t.magFilter === THREE.NearestFilter)).toBe(true);
      let disposals = 0;
      for (const texture of [flask, key, lateFrame]) {
        texture.addEventListener("dispose", () => disposals++);
      }
      assets.dispose();
      expect(disposals).toBe(3);
      const versions = [flask, key, lateFrame].map((texture) => texture.version);
      loaded.onLoad?.(loaded.texture);
      expect([flask, key, lateFrame].map((texture) => texture.version)).toEqual(versions);
      expect(registry.diagnostics().registered).toBe(0);
    } finally {
      prototype.load = originalLoad;
    }
  });

  test("makes every late loader callback a no-op after disposal", () => {
    const prototype = THREE.TextureLoader.prototype;
    const originalLoad = prototype.load;
    const pending: Array<{
      texture: THREE.Texture;
      onLoad: ((texture: THREE.Texture) => void) | undefined;
    }> = [];
    prototype.load = ((_url: string, onLoad?: (texture: THREE.Texture) => void) => {
      const texture = new THREE.Texture({ width: 0, height: 0 });
      pending.push({ texture, onLoad });
      return texture;
    }) as typeof prototype.load;

    try {
      const registry = new SceneTextureRegistry(false);
      const assets = new AssetLibrary(registry);
      assets.preloadBiome("frost");
      assets.biomeDoorSurface("frost");
      assets.enemyAnimation(ENEMY_ANIMATIONS.goblin);
      assets.item(ITEM_FRAMES.ironKey);
      const disposals = new Map<THREE.Texture, number>();
      for (const { texture } of pending) {
        texture.addEventListener("dispose", () => {
          disposals.set(texture, (disposals.get(texture) ?? 0) + 1);
        });
      }

      assets.dispose();
      const beforeCallbacks = pending.map(({ texture }) => ({
        texture,
        version: texture.version,
        magFilter: texture.magFilter,
        minFilter: texture.minFilter,
      }));
      for (const pendingLoad of pending) {
        pendingLoad.texture.image = { width: 8, height: 8 };
        pendingLoad.onLoad?.(pendingLoad.texture);
      }

      for (const before of beforeCallbacks) {
        expect(before.texture.version).toBe(before.version);
        expect(before.texture.magFilter).toBe(before.magFilter);
        expect(before.texture.minFilter).toBe(before.minFilter);
        expect(disposals.get(before.texture)).toBe(1);
      }
      expect(registry.diagnostics().registered).toBe(0);
      assets.dispose();
      expect([...disposals.values()].every((count) => count === 1)).toBe(true);
    } finally {
      prototype.load = originalLoad;
    }
  });

  test("registers every eager, lazy, animation, and derived frame texture and disposes each once", () => {
    const prototype = THREE.TextureLoader.prototype;
    const originalLoad = prototype.load;
    const created: THREE.Texture[] = [];
    prototype.load = ((url: string) => {
      const texture = new THREE.Texture({ width: 8, height: 8 });
      texture.name = url;
      created.push(texture);
      return texture;
    }) as typeof prototype.load;

    try {
      const registry = new SceneTextureRegistry(false);
      const assets = new AssetLibrary(registry);
      const surfaces = assets.preloadBiome("frost");
      const door = assets.biomeDoorSurface("frost");
      const spriteProp = assets.biomeSpriteDecorAtlas("frost");
      const animation = assets.enemyAnimation(ENEMY_ANIMATIONS.goblin);
      const enemyFrame = assets.enemy({
        src: "/assets/test/enemy-frame.webp",
        size: [64, 64],
        x: 0,
        y: 0,
        w: 32,
        h: 32,
      });
      const item = assets.item(ITEM_FRAMES.resolveFlask);
      const wallArt = assets.wallArtPbr(1);
      const allTextures = [
        ...layerTextures(surfaces.floor),
        ...layerTextures(surfaces.wall),
        ...layerTextures(surfaces.ceiling),
        ...Object.values(door),
        spriteProp,
        spriteRelief(spriteProp)!,
        animation,
        spriteRelief(animation)!,
        enemyFrame,
        item,
        spriteRelief(item)!,
        ...Object.values(wallArt),
      ];
      const uniqueTextures = new Set(allTextures);

      expect(uniqueTextures.size).toBe(created.length);
      expect(registry.diagnostics()).toEqual({
        smoothingEnabled: false,
        registered: uniqueTextures.size,
        pending: 0,
      });
      expect([...uniqueTextures].every((texture) => registry.has(texture))).toBe(true);
      expect(assets.item(ITEM_FRAMES.resolveFlask)).toBe(item);
      expect(registry.diagnostics().registered).toBe(uniqueTextures.size);

      const disposalCounts = new Map<THREE.Texture, number>();
      for (const texture of uniqueTextures) {
        texture.addEventListener("dispose", () => {
          disposalCounts.set(texture, (disposalCounts.get(texture) ?? 0) + 1);
        });
      }
      const normal = spriteRelief(animation)!;
      expect(assets.enemyAnimation(ENEMY_ANIMATIONS.ratling)).toBe(animation);
      assets.enemyAnimation({ ...ENEMY_ANIMATIONS.goblin, src: "/assets/molten-enemies.webp" });
      for (const old of [animation, normal]) {
        expect(disposalCounts.get(old)).toBe(1);
        expect(registry.has(old)).toBe(false);
      }
      expect(registry.diagnostics().registered).toBe(uniqueTextures.size);
      assets.dispose();
      assets.dispose();

      expect(registry.diagnostics().registered).toBe(0);
      expect([...uniqueTextures].every((texture) => disposalCounts.get(texture) === 1)).toBe(true);
    } finally {
      prototype.load = originalLoad;
    }
  });
});
