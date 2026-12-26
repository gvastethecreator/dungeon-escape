import type { AudioLoadDiagnostics } from "../audio/GameAudio";
import type { DungeonData } from "../dungeon/types";
import type { RendererDiagnostics } from "../debug/RendererInspector";
import type { DungeonEngineApi, DungeonRuntimeState } from "../main";
import type { FirstPersonController } from "../player/FirstPersonController";
import type { DungeonWorld } from "../world/DungeonWorld";
import type { PerspectiveCamera, Scene } from "three";

declare global {
  interface Window {
    __DUNGEON_SHELL_INTENT__?:
      | { type: "descent"; biome: import("../systems/BiomeIdentity").BiomeId }
      | { type: "click"; targetId: string }
      | { type: "leaderboard-seed"; seed: string; biome: string }
      | { type: "profile-submit"; profileName: string; avatarIndex: number };
    __BLACK_FLAG_DUNGEON_ENGINE__: DungeonEngineApi;
    __BLACK_FLAG_PROTOTYPE__: DungeonEngineApi;
    __THREE_GAME_DIAGNOSTICS__: {
      getState(): DungeonRuntimeState;
      getDungeon(): DungeonData | null;
      getResidentFloorCount(): number;
      getRenderer(): RendererDiagnostics;
      getScene(): Scene;
      getCamera(): PerspectiveCamera;
      getController(): FirstPersonController;
      getWorld(): DungeonWorld;
      getAudio(): AudioLoadDiagnostics;
      getLoop(): { running: boolean; frames: number; renders: number };
      resetFrameGaps(warmupMs?: number): void;
    };
  }
}

export {};
