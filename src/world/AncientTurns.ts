import marks from "./ancient-eyes.json";
import type { EnemyAnimationDefinition, EnemyAtlasFrame } from "./EnemySpriteAtlas";

export const ANCIENT_SIZE = [1920, 3232] as const;
const sector = Math.PI / 4;
const deadZone = sector / 2 + Math.PI / 60;
export function viewFromBearing(bearing: number, prev = Math.round(bearing / sector) & 7): number {
  const angle = bearing - prev * sector;
  if (Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) <= deadZone) return prev;
  return Math.round(bearing / sector) & 7;
}

export interface TurnFrame extends EnemyAtlasFrame {
  eyes: number[] | undefined;
  view: number;
  metric: number;
}

export interface TurnSet {
  move: TurnFrame[];
  attack: TurnFrame[];
  idle: TurnFrame[];
  hit: TurnFrame[];
  death: TurnFrame[];
  stride: number;
}

export function ancientTurns(kind: "goblin" | "carrion"): TurnSet {
  const series = (start: number, count: number) =>
    Array.from({ length: count * 8 }, (_, i) => {
      const view = i % 8;
      const step = Math.floor(i / 8);
      const pose = start + (step > 6 ? 12 - step : step);
      const index = pose + (kind === "goblin" ? 23 : 0);
      const side = index * 7 + view - 1;
      const w = view ? 96 : 160;
      const pair = marks[kind][pose * 8 + view]!;
      return {
        x: view ? (side % 20) * 96 : (index % 12) * 160,
        y: view ? 1600 + Math.floor(side / 20) * 96 : 960 + Math.floor(index / 12) * 160,
        w,
        h: w,
        view,
        metric: 1 + pose * 8 + view,
        eyes: pair.length === 0 ? undefined : pair.length === 2 ? [...pair, ...pair] : pair,
      };
    });
  return {
    move: series(0, 6),
    attack: series(6, 6),
    hit: series(12, 3),
    death: series(15, 1),
    idle: series(16, 12),
    stride: kind === "goblin" ? 0.975 : 0.775,
  };
}

export function frontStrip(src: string, turns: TurnSet, attack: boolean): EnemyAnimationDefinition {
  return {
    src,
    turns,
    size: ANCIENT_SIZE,
    frames: (attack ? turns.attack : turns.move)
      .filter((f) => f.view === 0)
      .map(({ x, y, w, h }) => ({ x, y, w, h })),
    fps: attack ? 16 : 12,
    loop: !attack,
  };
}

export const viewWidth = (frame?: TurnFrame) => (frame?.view ? 212 / 160 : 1);
