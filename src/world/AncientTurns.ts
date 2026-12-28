import marks from "./ancient-eyes.json";
import type {
  EnemyAnimationDefinition,
  EnemyAtlasFrame,
  EnemyRosterKind,
} from "./EnemySpriteAtlas";

export const TURN_ATLAS_SIZE = [4096, 4096] as const;
const sector = Math.PI / 4;
const deadZone = sector / 2 + Math.PI / 24;
export function viewFromBearing(bearing: number, prev = Math.round(bearing / sector) & 7): number {
  const angle = bearing - prev * sector;
  const gap = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (Math.abs(gap) <= deadZone) return prev;
  // The camera can cross several sectors in one tick during a close pass.
  return (prev + Math.sign(gap)) & 7;
}

export interface TurnFrame extends EnemyAtlasFrame {
  eyes: number[] | undefined;
  view: number;
  metric: number;
  resolution: number;
}

export interface TurnSet {
  move: TurnFrame[];
  attack: TurnFrame[];
  idle: TurnFrame[];
  hit: TurnFrame[];
  death: TurnFrame[];
  stride: number;
}

export const stride: Record<EnemyRosterKind, number> = {
  carrion: 0.775,
  goblin: 0.975,
  ghost: 0.46,
  ratling: 0.89,
  husk: 0.36,
  imp: 0.79,
  "zombie-orc": 0.38,
  spider: 0.84,
  "bone-slime": 0.41,
  "white-eyed-shadow": 0.59,
  "carrion-stalker": 0.87,
};

export function ancientTurns(kind: EnemyRosterKind): TurnSet {
  const series = (start: number, count: number) =>
    Array.from({ length: count * 8 }, (_, i) => {
      const view = i % 8;
      const step = Math.floor(i / 8);
      const pose = start + (step > 6 ? 12 - step : step);
      const record = marks[kind][pose * 8 + view]!;
      const pair = record.slice(4);
      return {
        x: record[0]!,
        y: record[1]!,
        w: record[2]!,
        h: record[3]!,
        view,
        resolution: view ? 112 : record[3]!,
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
    stride: stride[kind],
  };
}

export function frontStrip(src: string, turns: TurnSet, attack: boolean): EnemyAnimationDefinition {
  return {
    src,
    turns,
    size: TURN_ATLAS_SIZE,
    frames: (attack ? turns.attack : turns.move)
      .filter((f) => f.view === 0)
      .map(({ x, y, w, h }) => ({ x, y, w, h })),
    fps: attack ? 16 : 12,
    loop: !attack,
  };
}

// Trimmed cells occupy the same world space per pixel as the untrimmed pose.
export const viewHeight = (frame?: TurnFrame) => (frame ? frame.h / frame.resolution : 1);
export const viewWidth = (frame?: TurnFrame) => (frame ? frame.w / frame.resolution : 1);
