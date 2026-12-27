import { beginCuts, cutWalls, sign } from "./slate";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";
import { worldToGridInto } from "../dungeon/gridCollision";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import { cellKey } from "../game/FloorExploration";
import type { MinimapEnemy, MinimapFeatures, MinimapKey } from "./minimapFeatures";

export { cellKey, collectExploredAround, MINIMAP_REVEAL_RADIUS } from "../game/FloorExploration";

/** Match the HUD: reserve colour for navigation. */
export const MINIMAP_COLORS = {
  field: "#000000",

  exit: "#ffbd58",
  spawn: "#aaaaaa",
  enemy: "#c0c0c0",
  fire: "#595959",
  hazard: "#777777",
  key: "#ffcf66",
  keyCollected: "#594529",
  pickup: "#dddddd",
  timeFreeze: "#dddddd",
  luminousWard: "#dddddd",
  annihilationPulse: "#dddddd",
  cullBrand: "#dddddd",
  shotgun: "#dddddd",
  phoenixEgg: "#dddddd",
  map: "#dddddd",
  mobility: "#dddddd",
  clarity: "#dddddd",
  swarmCurse: "#dddddd",
  slowCurse: "#dddddd",
  frenzyCurse: "#dddddd",
  gloomCurse: "#dddddd",
  mirrorCurse: "#dddddd",
  spinCurse: "#dddddd",

  player: "#ff5436",
  playerCore: "#080808",
} as const;

/** Alias kept for internal use; the const is exported for tests/extension. */
const COLORS = MINIMAP_COLORS;

/**
 * Precomputed minimap viewport. Pass this to drawMinimap to skip the per-call
 * getBoundingClientRect() (which forces a layout reflow) and devicePixelRatio
 * read. Caller is responsible for invalidating it on resize.
 */
export interface MinimapViewport {
  /** CSS pixel width of the canvas layout box. */
  width: number;
  /** CSS pixel height of the canvas layout box. */
  height: number;
  /** Pre-clamped device pixel ratio. */
  pixelRatio: number;
}

export interface DrawMinimapOptions {
  features?: MinimapFeatures;
  chests?: readonly { opened: boolean; root: { position: { x: number; z: number } } }[];
  viewport?: MinimapViewport;
  /**
   * Keys `"x,y"` of revealed floor cells. When omitted, the full floor plan is
   * drawn (tests / editor). When provided, unexplored floors stay under fog.
   */
  explored?: ReadonlySet<string>;
  /**
   * Player look yaw in radians (FirstPersonController.lookYaw).
   * Forward maps to canvas (-sin(yaw), -cos(yaw)).
   */
  playerYaw?: number;
  /** Monotonic exploration revision supplied by the active floor view. */
  staticLayerKey?: number;
}

interface MinimapStaticLayer {
  dungeon: DungeonData;
  explored: ReadonlySet<string> | undefined;
  key: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
  cellSize: number;
  cssWidth: number;
  cssHeight: number;
  pixelRatio: number;
  canvas: HTMLCanvasElement;
  painted: Set<string>;
}

const staticLayers = new WeakMap<HTMLCanvasElement, MinimapStaticLayer>();

export function drawMinimap(
  canvas: HTMLCanvasElement,
  dungeon: DungeonData,
  playerCell: GridCell | null,
  featuresOrOptions?: MinimapFeatures | DrawMinimapOptions,
  viewportArg?: MinimapViewport,
  exploredArg?: ReadonlySet<string>,
  playerYawArg?: number,
): void {
  // Support both legacy positional args and the options bag (4th parameter).
  let features: MinimapFeatures | undefined;
  let viewport: MinimapViewport | undefined;
  let explored: ReadonlySet<string> | undefined;
  let playerYaw: number | undefined;
  let staticLayerKey: number | undefined;
  if (featuresOrOptions && isOptionsBag(featuresOrOptions)) {
    features = featuresOrOptions.features;
    viewport = featuresOrOptions.viewport ?? viewportArg;
    explored = featuresOrOptions.explored ?? exploredArg;
    playerYaw = featuresOrOptions.playerYaw ?? playerYawArg;
    staticLayerKey = featuresOrOptions.staticLayerKey;
  } else {
    features = featuresOrOptions;
    viewport = viewportArg;
    explored = exploredArg;
    playerYaw = playerYawArg;
  }

  // Hot path: use the caller-provided viewport to avoid getBoundingClientRect()
  // (forced reflow) on every cell change. Fall back to measuring for tests/legacy.
  let cssWidth: number;
  let cssHeight: number;
  let pixelRatio: number;
  if (viewport) {
    cssWidth = viewport.width;
    cssHeight = viewport.height;
    pixelRatio = viewport.pixelRatio;
  } else {
    const bounds = canvas.getBoundingClientRect();
    cssWidth = bounds.width;
    cssHeight = bounds.height;
    pixelRatio = Math.min((typeof window !== "undefined" ? window.devicePixelRatio : 1) || 1, 2);
  }
  const width = Math.max(1, Math.floor(cssWidth * pixelRatio));
  const height = Math.max(1, Math.floor(cssHeight * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, cssWidth, cssHeight);
  context.fillStyle = COLORS.field;
  context.fillRect(0, 0, cssWidth, cssHeight);

  const padding = 12;
  const scale = Math.min(
    (cssWidth - padding * 2) / dungeon.width,
    (cssHeight - padding * 2) / dungeon.height,
  );
  // The pocket map is a window over the same cached plate. Pan the blit, never repaint walls to scroll.
  const local = cssWidth < 340 && playerCell;
  const cellSize = local ? Math.max(Math.round(cssHeight / 15), scale) : scale;
  const plateW = Math.max(cssWidth, dungeon.width * cellSize + padding * 2);
  const plateH = Math.max(cssHeight, dungeon.height * cellSize + padding * 2);
  const left = local
    ? Math.round(
        Math.min(
          plateW - cssWidth,
          Math.max(0, padding + (local.x + 0.5) * cellSize - cssWidth / 2),
        ),
      )
    : 0;
  const top = local
    ? Math.round(
        Math.min(
          plateH - cssHeight,
          Math.max(0, padding + (local.y + 0.5) * cellSize - cssHeight / 2),
        ),
      )
    : 0;
  const originX = (plateW - dungeon.width * cellSize) / 2 - left;
  const originY = (plateH - dungeon.height * cellSize) / 2 - top;
  const center: [number, number] = [0, 0];
  const cellCenter = (cell: { x: number; y: number }): [number, number] => {
    center[0] = originX + cell.x * cellSize + cellSize / 2;
    center[1] = originY + cell.y * cellSize + cellSize / 2;
    return center;
  };
  const isExplored = (x: number, y: number): boolean => !explored || explored.has(cellKey(x, y));

  const layerKey = staticLayerKey ?? explored?.size ?? -1;
  const staticLayer = getStaticLayer(
    canvas,
    dungeon,
    explored,
    layerKey,
    Math.ceil(plateW * pixelRatio),
    Math.ceil(plateH * pixelRatio),
    plateW,
    plateH,
    pixelRatio,
    originX + left,
    originY + top,
    cellSize,
  );
  if (staticLayer) {
    context.drawImage(
      staticLayer,
      left * pixelRatio,
      top * pixelRatio,
      width,
      height,
      0,
      0,
      cssWidth,
      cssHeight,
    );
  } else {
    drawStaticLayer(context, dungeon, explored, cssWidth, cssHeight, originX, originY, cellSize);
  }

  if (features) {
    drawFeatures(context, features, cellCenter, cellSize, isExplored);
  }

  if (featuresOrOptions && "chests" in featuresOrOptions && featuresOrOptions.chests) {
    const cell = { x: 0, y: 0 };
    for (const chest of featuresOrOptions.chests) {
      if (chest.opened) continue;
      worldToGridInto(dungeon, chest.root.position, WORLD_TILE_SIZE, cell);
      if (!isExplored(cell.x, cell.y)) continue;
      const [x, y] = cellCenter(cell);
      sign(context, "treasure", x, y, cellSize * 1.6, "#e39954");
    }
  }
  if (isExplored(dungeon.exit.x, dungeon.exit.y)) {
    const [x, y] = cellCenter(dungeon.exit);
    sign(context, "exit", x, y, cellSize * 2.2, COLORS.exit);
  }
  if (features && isExplored(features.spawn.x, features.spawn.y)) {
    const [sx, sy] = cellCenter(features.spawn);
    const spawnR = Math.max(2, cellSize * 0.7);
    context.lineWidth = Math.max(1, cellSize * 0.18);
    context.strokeStyle = COLORS.spawn;
    context.beginPath();
    context.arc(sx, sy, spawnR, 0, Math.PI * 2);
    context.stroke();
  }

  if (playerCell) {
    const cx = originX + playerCell.x * cellSize + cellSize / 2;
    const cy = originY + playerCell.y * cellSize + cellSize / 2;
    drawPlayerMarker(context, cx, cy, cellSize, playerYaw ?? 0);
  }
}

function getStaticLayer(
  canvas: HTMLCanvasElement,
  dungeon: DungeonData,
  explored: ReadonlySet<string> | undefined,
  key: number,
  width: number,
  height: number,
  cssWidth: number,
  cssHeight: number,
  pixelRatio: number,
  originX: number,
  originY: number,
  cellSize: number,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const cached = staticLayers.get(canvas);
  const sameLayout =
    cached &&
    cached.dungeon === dungeon &&
    cached.width === width &&
    cached.height === height &&
    cached.originX === originX &&
    cached.originY === originY &&
    cached.cellSize === cellSize &&
    cached.cssWidth === cssWidth &&
    cached.cssHeight === cssHeight &&
    cached.pixelRatio === pixelRatio;
  if (sameLayout && cached.key === key && cached.explored === explored) {
    return cached.canvas;
  }
  if (
    sameLayout &&
    explored &&
    cached.explored &&
    key >= cached.key &&
    cached.painted.size <= explored.size
  ) {
    const context = cached.canvas.getContext("2d");
    if (context) {
      paintNewExploredCells(context, dungeon, explored, cached.painted, originX, originY, cellSize);
      cached.explored = explored;
      cached.key = key;
      return cached.canvas;
    }
  }
  const layer = sameLayout ? cached.canvas : document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  const context = layer.getContext("2d");
  if (!context) return null;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  drawStaticLayer(context, dungeon, explored, cssWidth, cssHeight, originX, originY, cellSize);
  const painted = new Set<string>();
  if (explored) for (const cell of explored) painted.add(cell);
  staticLayers.set(canvas, {
    dungeon,
    explored,
    key,
    width,
    height,
    originX,
    originY,
    cellSize,
    cssWidth,
    cssHeight,
    pixelRatio,
    canvas: layer,
    painted,
  });
  return layer;
}

function paintNewExploredCells(
  context: CanvasRenderingContext2D,
  dungeon: DungeonData,
  explored: ReadonlySet<string>,
  painted: Set<string>,
  originX: number,
  originY: number,
  cellSize: number,
): void {
  beginCuts(context, cellSize);
  for (const key of explored) {
    if (painted.has(key)) continue;
    const sep = key.indexOf(",");
    const x = Number(key.slice(0, sep));
    const y = Number(key.slice(sep + 1));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    paintExploredFloorCell(context, dungeon, x, y, originX, originY, cellSize);
    painted.add(key);
  }
  context.stroke();
}

function drawStaticLayer(
  context: CanvasRenderingContext2D,
  dungeon: DungeonData,
  explored: ReadonlySet<string> | undefined,
  cssWidth: number,
  cssHeight: number,
  originX: number,
  originY: number,
  cellSize: number,
): void {
  context.clearRect(0, 0, cssWidth, cssHeight);
  context.fillStyle = COLORS.field;
  context.fillRect(0, 0, cssWidth, cssHeight);
  beginCuts(context, cellSize);
  if (explored) {
    for (const key of explored) {
      const sep = key.indexOf(",");
      const x = Number(key.slice(0, sep));
      const y = Number(key.slice(sep + 1));
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      paintExploredFloorCell(context, dungeon, x, y, originX, originY, cellSize);
    }
    context.stroke();
    return;
  }
  for (let y = 0; y < dungeon.height; y += 1) {
    for (let x = 0; x < dungeon.width; x += 1) {
      if (dungeon.grid[y]?.[x] !== FLOOR) continue;
      paintExploredFloorCell(context, dungeon, x, y, originX, originY, cellSize);
    }
  }
  context.stroke();
}

function paintExploredFloorCell(
  context: CanvasRenderingContext2D,
  dungeon: DungeonData,
  x: number,
  y: number,
  originX: number,
  originY: number,
  cellSize: number,
): void {
  if (dungeon.grid[y]?.[x] !== FLOOR) return;
  if (cellSize >= 6) {
    // A survey point keeps a newly seen stretch legible even inside a room with no walls in sight.
    context.fillStyle = "#444";
    context.fillRect(
      Math.round(originX + (x + 0.5) * cellSize),
      Math.round(originY + (y + 0.5) * cellSize),
      1,
      1,
    );
  }
  cutWalls(context, dungeon, x, y, originX, originY, cellSize);
}

function isOptionsBag(value: MinimapFeatures | DrawMinimapOptions): value is DrawMinimapOptions {
  return (
    "chests" in value ||
    "explored" in value ||
    "playerYaw" in value ||
    "staticLayerKey" in value ||
    "viewport" in value ||
    ("features" in value && !("doors" in value))
  );
}

/**
 * Small heading arrow. Yaw 0 faces world -Z, which is up on the minimap.
 */
function drawPlayerMarker(
  context: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  yaw: number,
): void {
  const dx = -Math.sin(yaw);
  const dy = -Math.cos(yaw);
  const len = Math.max(13, cellSize * 1.9);
  const halfW = Math.max(5, cellSize * 0.72);
  const px = -dy;
  const py = dx;

  const tipX = cx + dx * len * 0.62;
  const tipY = cy + dy * len * 0.62;
  const baseX = cx - dx * len * 0.42;
  const baseY = cy - dy * len * 0.42;
  const leftX = baseX + px * halfW;
  const leftY = baseY + py * halfW;
  const rightX = baseX - px * halfW;
  const rightY = baseY - py * halfW;

  // Black backing cuts across the wall strokes.
  context.beginPath();
  context.moveTo(tipX + dx * 1.2, tipY + dy * 1.2);
  context.lineTo(leftX + px * 1.5 - dx * 0.4, leftY - py * 0.8 - dy * 0.4);
  context.lineTo(rightX - px * 1.5 - dx * 0.4, rightY + py * 0.8 - dy * 0.4);
  context.closePath();
  context.fillStyle = COLORS.playerCore;
  context.fill();

  context.beginPath();
  context.moveTo(tipX, tipY);
  context.lineTo(leftX, leftY);
  context.lineTo(rightX, rightY);
  context.closePath();
  context.fillStyle = COLORS.player;
  context.fill();
}

/** Renders every world-feature marker layer below the exit/player caps. */
function drawFeatures(
  context: CanvasRenderingContext2D,
  features: MinimapFeatures,
  cellCenter: (cell: { x: number; y: number }) => [number, number],
  cellSize: number,
  isExplored: (x: number, y: number) => boolean,
): void {
  // Hazards sit under fires and pickups so an item keeps its readable marker.
  context.fillStyle = COLORS.hazard;
  const hazardR = Math.max(0.65, cellSize * 0.16);
  for (const hazard of features.hazards ?? []) {
    if (!isExplored(hazard.x, hazard.y)) continue;
    const [cx, cy] = cellCenter(hazard);
    context.fillRect(cx - hazardR, cy - hazardR, hazardR * 2, hazardR * 2);
  }

  // Fires: small ember dots.
  context.fillStyle = COLORS.fire;
  const fireR = Math.max(0.65, cellSize * 0.16);
  for (const fire of features.fires) {
    if (!isExplored(fire.x, fire.y)) continue;
    const [cx, cy] = cellCenter(fire);
    context.beginPath();
    context.arc(cx, cy, fireR, 0, Math.PI * 2);
    context.fill();
  }

  // Resolve pickups.
  context.fillStyle = COLORS.pickup;
  const pickupR = Math.max(1.2, cellSize * 0.32);
  for (const pickup of features.pickups) {
    if (!isExplored(pickup.x, pickup.y)) continue;
    const [cx, cy] = cellCenter(pickup);
    context.beginPath();
    context.arc(cx, cy, pickupR, 0, Math.PI * 2);
    context.fill();
  }

  if (features.timeFreeze && isExplored(features.timeFreeze.x, features.timeFreeze.y)) {
    const [cx, cy] = cellCenter(features.timeFreeze);
    const r = Math.max(2, cellSize * 0.52);
    context.fillStyle = COLORS.timeFreeze;
    context.beginPath();
    context.moveTo(cx, cy - r);
    context.lineTo(cx + r * 0.72, cy);
    context.lineTo(cx, cy + r);
    context.lineTo(cx - r * 0.72, cy);
    context.closePath();
    context.fill();
  }

  if (features.luminousWard && isExplored(features.luminousWard.x, features.luminousWard.y)) {
    const [cx, cy] = cellCenter(features.luminousWard);
    const r = Math.max(2, cellSize * 0.58);
    context.strokeStyle = COLORS.luminousWard;
    context.lineWidth = Math.max(1, cellSize * 0.16);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.luminousWard;
    context.beginPath();
    context.arc(cx, cy, Math.max(1.2, r * 0.34), 0, Math.PI * 2);
    context.fill();
  }

  if (
    features.annihilationPulse &&
    isExplored(features.annihilationPulse.x, features.annihilationPulse.y)
  ) {
    const [cx, cy] = cellCenter(features.annihilationPulse);
    const r = Math.max(2, cellSize * 0.62);
    context.strokeStyle = COLORS.annihilationPulse;
    context.lineWidth = Math.max(1, cellSize * 0.14);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.annihilationPulse;
    context.beginPath();
    context.moveTo(cx, cy - r * 0.52);
    context.lineTo(cx + r * 0.52, cy);
    context.lineTo(cx, cy + r * 0.52);
    context.lineTo(cx - r * 0.52, cy);
    context.closePath();
    context.fill();
  }

  if (features.cullBrand && isExplored(features.cullBrand.x, features.cullBrand.y)) {
    const [cx, cy] = cellCenter(features.cullBrand);
    const r = Math.max(2, cellSize * 0.58);
    context.strokeStyle = COLORS.cullBrand;
    context.lineWidth = Math.max(1, cellSize * 0.14);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.cullBrand;
    context.beginPath();
    context.moveTo(cx, cy - r * 0.55);
    context.lineTo(cx + r * 0.42, cy + r * 0.45);
    context.lineTo(cx - r * 0.42, cy + r * 0.45);
    context.closePath();
    context.fill();
  }

  if (features.shotgun && isExplored(features.shotgun.x, features.shotgun.y)) {
    const [cx, cy] = cellCenter(features.shotgun);
    const r = Math.max(2, cellSize * 0.55);
    context.strokeStyle = COLORS.shotgun;
    context.lineWidth = Math.max(1, cellSize * 0.14);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.shotgun;
    context.fillRect(cx - r * 0.55, cy - r * 0.18, r * 1.1, r * 0.36);
  }

  if (features.phoenixEgg && isExplored(features.phoenixEgg.x, features.phoenixEgg.y)) {
    const [cx, cy] = cellCenter(features.phoenixEgg);
    const r = Math.max(2, cellSize * 0.55);
    context.fillStyle = COLORS.phoenixEgg;
    context.beginPath();
    context.moveTo(cx, cy - r);
    context.lineTo(cx + r * 0.72, cy);
    context.lineTo(cx, cy + r);
    context.lineTo(cx - r * 0.72, cy);
    context.closePath();
    context.fill();
  }

  for (const [cell, color, shape] of [
    [features.map, COLORS.map, "square"],
    [features.mobility, COLORS.mobility, "circle"],
    [features.clarity, COLORS.clarity, "circle"],
    [features.swarmCurse, COLORS.swarmCurse, "circle"],
    [features.slowCurse, COLORS.slowCurse, "circle"],
    [features.frenzyCurse, COLORS.frenzyCurse, "circle"],
    [features.gloomCurse, COLORS.gloomCurse, "circle"],
    [features.mirrorCurse, COLORS.mirrorCurse, "circle"],
    [features.spinCurse, COLORS.spinCurse, "circle"],
  ] as const) {
    if (!cell || !isExplored(cell.x, cell.y)) continue;
    const [cx, cy] = cellCenter(cell);
    const radius = Math.max(1.8, cellSize * 0.5);
    context.fillStyle = color;
    context.beginPath();
    if (shape === "circle") context.arc(cx, cy, radius, 0, Math.PI * 2);
    else context.rect(cx - radius, cy - radius * 0.72, radius * 2, radius * 1.44);
    context.fill();
  }

  // Enemies: silver dots, size scales with tier.
  for (const enemy of features.enemies) {
    if (!isExplored(enemy.cell.x, enemy.cell.y)) continue;
    drawEnemy(context, enemy, cellCenter, cellSize);
  }

  // The gap in the wall is the door.
  for (const key of features.keys) {
    if (!isExplored(key.cell.x, key.cell.y)) continue;
    drawKey(context, key, cellCenter, cellSize);
  }
}

function drawEnemy(
  context: CanvasRenderingContext2D,
  enemy: MinimapEnemy,
  cellCenter: (cell: { x: number; y: number }) => [number, number],
  cellSize: number,
): void {
  const [cx, cy] = cellCenter(enemy.cell);
  // Tier 0 → 0.32, tier 3 → 0.5; bigger threat, bigger dot.
  const tierScale = 0.32 + Math.max(0, Math.min(3, enemy.tier)) * 0.06;
  const bodyScale = Math.max(0.78, Math.min(1.16, 1 + ((enemy.height ?? 1.75) - 1.75) * 0.28));
  const r = Math.max(1.4, cellSize * tierScale * bodyScale);
  context.fillStyle = COLORS.enemy;
  context.beginPath();
  context.arc(cx, cy, r, 0, Math.PI * 2);
  context.fill();
}

function drawKey(
  context: CanvasRenderingContext2D,
  key: MinimapKey,
  cellCenter: (cell: { x: number; y: number }) => [number, number],
  cellSize: number,
): void {
  const [cx, cy] = cellCenter(key.cell);
  sign(context, "key", cx, cy, cellSize * 1.8, key.collected ? COLORS.keyCollected : COLORS.key);
}
