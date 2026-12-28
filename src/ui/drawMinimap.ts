import { PlanFrame } from "./PlanFrame";
import { activePlan as COLORS } from "./Patina";
import { beginCuts, cutWalls, doorway, drawFloor, objectiveSize, sign } from "./slate";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";
import { worldToGridInto } from "../dungeon/gridCollision";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import { cellKey } from "../game/FloorExploration";
import type { MinimapEnemy, MinimapFeatures, MinimapKey } from "./minimapFeatures";

export { cellKey, collectExploredAround, MINIMAP_REVEAL_RADIUS } from "../game/FloorExploration";

export { COLORS as MINIMAP_COLORS };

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
  expanded?: boolean;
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
  painted: Set<string>;
  width: number;
  height: number;
  originX: number;
  originY: number;
  cellSize: number;
  cssWidth: number;
  cssHeight: number;
  pixelRatio: number;
  canvas: HTMLCanvasElement;
  colors: typeof COLORS;
  revealed: Uint8Array;
  doors: MinimapFeatures["doors"] | undefined;
}

/** Reuse the projection and grid scratch while the player looks around. */
class MarkerView {
  x = 0;
  y = 0;
  size = 0;
  readonly plan = new PlanFrame();
  readonly chest = { x: 0, y: 0 };
  private readonly point: [number, number] = [0, 0];
  explored?: ReadonlySet<string>;
  layer?: MinimapStaticLayer | null;

  readonly center = (cell: GridCell): [number, number] => {
    this.point[0] = this.x + (cell.x + 0.5) * this.size;
    this.point[1] = this.y + (cell.y + 0.5) * this.size;
    return this.point;
  };

  readonly visible = (x: number, y: number): boolean => {
    if (!this.explored) return true;
    if (!this.layer) return this.explored.has(cellKey(x, y));
    const { width } = this.layer.dungeon;
    return x >= 0 && x < width && this.layer.revealed[y * width + x] === 1;
  };
}

const markerViews = new WeakMap<HTMLCanvasElement, MarkerView>();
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
  const width = Math.max(1, Math.round(cssWidth * pixelRatio));
  const height = Math.max(1, Math.round(cssHeight * pixelRatio));
  // Size the plate in whole device pixels. A second fractional scaling of
  // the cached walls blurs one side and shifts the centre by up to a pixel.
  cssWidth = width / pixelRatio;
  cssHeight = height / pixelRatio;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  // Keep both the plate and its sliding window on the CPU. A cold accelerated
  // canvas flush here blocks the corridor's WebGL frame on the same GPU queue.
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

  const padding = 12;
  const scale = Math.min(
    (cssWidth - padding * 2) / dungeon.width,
    (cssHeight - padding * 2) / dungeon.height,
  );
  // The pocket map is a window over the same cached plate. Pan the blit, never repaint walls to scroll.
  let view = markerViews.get(canvas);
  if (!view) markerViews.set(canvas, (view = new MarkerView()));
  const plan = viewport?.expanded ? view.plan : undefined;
  const local = !plan && cssWidth < 340 && playerCell;
  const layerKey = explored ? (staticLayerKey ?? explored.size) : -1;
  plan?.fit(dungeon, explored, layerKey, playerCell, cssWidth, cssHeight);
  if (local) {
    context.clearRect(0, 0, cssWidth, cssHeight);
  } else {
    context.fillStyle = COLORS.field;
    context.fillRect(0, 0, cssWidth, cssHeight);
  }
  const cellSize = plan ? plan.size : local ? Math.max(Math.round(cssHeight / 15), scale) : scale;
  const plateW = plan ? cssWidth : Math.max(cssWidth, dungeon.width * cellSize + padding * 2);
  const plateH = plan ? cssHeight : Math.max(cssHeight, dungeon.height * cellSize + padding * 2);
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
  const originX = plan?.x ?? (plateW - dungeon.width * cellSize) / 2 - left;
  const originY = plan?.y ?? (plateH - dungeon.height * cellSize) / 2 - top;
  const doors = features?.doors;
  const staticLayer = getStaticLayer(
    canvas,
    dungeon,
    explored,
    layerKey,
    doors,
    plan ? width : Math.ceil(plateW * pixelRatio),
    plan ? height : Math.ceil(plateH * pixelRatio),
    plateW,
    plateH,
    pixelRatio,
    originX + left,
    originY + top,
    cellSize,
    plan,
  );
  if (staticLayer) {
    context.drawImage(
      staticLayer.canvas,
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
    drawStaticLayer(context, dungeon, explored, doors, originX, originY, cellSize);
  }
  view.x = originX;
  view.y = originY;
  view.size = cellSize;
  view.layer = staticLayer;
  view.explored = explored;
  const { center: cellCenter, visible: isExplored } = view;
  if (
    features &&
    (playerCell?.x !== features.spawn.x || playerCell.y !== features.spawn.y) &&
    isExplored(features.spawn.x, features.spawn.y)
  ) {
    const [sx, sy] = cellCenter(features.spawn);
    sign(context, "entrance", sx, sy, Math.min(18, cellSize * 1.2), COLORS.spawn, plan);
  }

  if (features) {
    drawFeatures(context, features, cellCenter, Math.min(16, cellSize), isExplored);
  }

  if (featuresOrOptions && "chests" in featuresOrOptions && featuresOrOptions.chests) {
    const cell = view.chest;
    for (const chest of featuresOrOptions.chests) {
      if (chest.opened) continue;
      worldToGridInto(dungeon, chest.root.position, WORLD_TILE_SIZE, cell);
      if (!isExplored(cell.x, cell.y)) continue;
      const [x, y] = cellCenter(cell);
      sign(context, "treasure", x, y, Math.min(16, cellSize * 0.98), COLORS.treasure, plan);
    }
  }
  // Objectives stay above incidental markers and chest signs.
  if (features) {
    for (const key of features.keys) {
      if (isExplored(key.cell.x, key.cell.y)) drawKey(context, key, cellCenter, cellSize, plan);
    }
  }
  if (isExplored(dungeon.exit.x, dungeon.exit.y)) {
    const [x, y] = cellCenter(dungeon.exit);
    sign(context, "exit", x, y, objectiveSize(cellSize), COLORS.exit, plan);
  }
  if (playerCell) {
    const cx = originX + playerCell.x * cellSize + cellSize / 2;
    const cy = originY + playerCell.y * cellSize + cellSize / 2;
    drawPlayerMarker(context, cx, cy, playerYaw ?? 0, plan);
  }
  view.plan.align(canvas, plan ? pixelRatio : 0);
}

function getStaticLayer(
  canvas: HTMLCanvasElement,
  dungeon: DungeonData,
  explored: ReadonlySet<string> | undefined,
  key: number,
  doors: MinimapFeatures["doors"] | undefined,
  width: number,
  height: number,
  cssWidth: number,
  cssHeight: number,
  pixelRatio: number,
  originX: number,
  originY: number,
  cellSize: number,
  plan?: PlanFrame,
): MinimapStaticLayer | null {
  if (typeof document === "undefined") return null;
  const cached = staticLayers.get(canvas);
  const sameLayout =
    cached &&
    cached.dungeon === dungeon &&
    cached.colors === COLORS &&
    cached.doors === doors &&
    cached.width === width &&
    cached.height === height &&
    cached.originX === originX &&
    cached.originY === originY &&
    cached.cellSize === cellSize &&
    cached.cssWidth === cssWidth &&
    cached.cssHeight === cssHeight &&
    cached.pixelRatio === pixelRatio;
  if (sameLayout && cached.key === key && cached.explored === explored) {
    return cached;
  }
  if (
    sameLayout &&
    !plan &&
    explored &&
    cached.explored === explored &&
    cached.painted.size <= explored.size &&
    key >= cached.key
  ) {
    const context = cached.canvas.getContext("2d");
    if (context) {
      drawStaticLayer(context, dungeon, explored, doors, originX, originY, cellSize, cached);
      cached.key = key;
      return cached;
    }
  }
  const layer = cached?.canvas ?? document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  const context = layer.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  const result: MinimapStaticLayer = {
    dungeon,
    explored,
    key,
    painted: new Set(),
    width,
    height,
    originX,
    originY,
    cellSize,
    cssWidth,
    cssHeight,
    pixelRatio,
    canvas: layer,
    revealed: new Uint8Array(dungeon.width * dungeon.height),
    doors,
    colors: COLORS,
  };
  drawStaticLayer(context, dungeon, explored, doors, originX, originY, cellSize, result, plan);
  staticLayers.set(canvas, result);
  return result;
}

function drawStaticLayer(
  context: CanvasRenderingContext2D,
  dungeon: DungeonData,
  explored: ReadonlySet<string> | undefined,
  doors: MinimapFeatures["doors"] | undefined,
  originX: number,
  originY: number,
  cellSize: number,
  layer?: MinimapStaticLayer,
  plan?: PlanFrame,
): void {
  if (explored) {
    beginCuts(context, cellSize);
    for (const key of explored) {
      if (layer?.painted.has(key)) continue;
      const sep = key.indexOf(",");
      const x = Number(key.slice(0, sep));
      const y = Number(key.slice(sep + 1));
      if (dungeon.grid[y]?.[x] !== FLOOR) continue;
      cutWalls(context, dungeon, x, y, originX, originY, cellSize);
      if (layer) {
        layer.revealed[y * dungeon.width + x] = 1;
        layer.painted.add(key);
      }
    }
    context.stroke();
    if (layer && plan) plan.drawFrontier(context, layer.revealed, dungeon);
  } else {
    drawFloor(context, dungeon, originX, originY, cellSize);
  }
  if (!doors) return;
  for (const { x, y } of doors) {
    if (x < 0 || x >= dungeon.width) continue;
    if (explored && !(layer ? layer.revealed[y * dungeon.width + x] : explored.has(cellKey(x, y))))
      continue;
    doorway(
      context,
      originX + (x + 0.5) * cellSize,
      originY + (y + 0.5) * cellSize,
      cellSize,
      COLORS.door,
    );
  }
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
  yaw: number,
  plan?: PlanFrame,
): void {
  const len = plan ? Math.min(38, Math.max(11, plan.size * 1.15)) : 19;
  const dx = -Math.sin(yaw);
  const dy = -Math.cos(yaw);
  const halfW = len * 0.38;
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

  // The notch keeps the heading clear even against a bright wall.
  context.beginPath();
  context.moveTo(tipX, tipY);
  context.lineTo(leftX, leftY);
  context.lineTo(cx - dx * len * 0.2, cy - dy * len * 0.2);
  context.lineTo(rightX, rightY);
  context.closePath();
  context.lineJoin = "round";
  context.strokeStyle = COLORS.playerCore;
  context.lineWidth = Math.max(4, len * 0.21);
  context.stroke();
  context.fillStyle = COLORS.player;
  context.fill();
  context.strokeStyle = "#ffcb89";
  context.lineWidth = Math.max(1, len * 0.047);
  const edge = context.lineWidth / 2;
  plan?.mark(
    Math.min(tipX, leftX, rightX) - edge,
    Math.min(tipY, leftY, rightY) - edge,
    Math.max(tipX, leftX, rightX) + edge,
    Math.max(tipY, leftY, rightY) + edge,
  );
  context.stroke();
  context.beginPath();
  context.moveTo(tipX, tipY);
  context.lineTo(cx - dx * len * 0.2, cy - dy * len * 0.2);
  context.lineTo(rightX, rightY);
  context.closePath();
  context.fillStyle = COLORS.playerLight;
  context.fill();
}

const minorPickups = [
  "map",
  "mobility",
  "clarity",
  "swarmCurse",
  "slowCurse",
  "frenzyCurse",
  "gloomCurse",
  "mirrorCurse",
  "spinCurse",
] as const;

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
  if (features.hazards)
    for (const hazard of features.hazards) {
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
    context.fillStyle = COLORS.pickup;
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
    context.strokeStyle = COLORS.pickup;
    context.lineWidth = Math.max(1, cellSize * 0.14);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.pickup;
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
    context.strokeStyle = COLORS.pickup;
    context.lineWidth = Math.max(1, cellSize * 0.14);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.pickup;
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
    context.strokeStyle = COLORS.pickup;
    context.lineWidth = Math.max(1, cellSize * 0.14);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = COLORS.pickup;
    context.fillRect(cx - r * 0.55, cy - r * 0.18, r * 1.1, r * 0.36);
  }

  if (features.phoenixEgg && isExplored(features.phoenixEgg.x, features.phoenixEgg.y)) {
    const [cx, cy] = cellCenter(features.phoenixEgg);
    const r = Math.max(2, cellSize * 0.55);
    context.fillStyle = COLORS.pickup;
    context.beginPath();
    context.moveTo(cx, cy - r);
    context.lineTo(cx + r * 0.72, cy);
    context.lineTo(cx, cy + r);
    context.lineTo(cx - r * 0.72, cy);
    context.closePath();
    context.fill();
  }

  for (const kind of minorPickups) {
    const cell = features[kind];
    if (!cell || !isExplored(cell.x, cell.y)) continue;
    const [cx, cy] = cellCenter(cell);
    const radius = Math.max(1.8, cellSize * 0.5);
    context.fillStyle = COLORS.pickup;
    context.beginPath();
    if (kind !== "map") context.arc(cx, cy, radius, 0, Math.PI * 2);
    else context.rect(cx - radius, cy - radius * 0.72, radius * 2, radius * 1.44);
    context.fill();
  }

  // Enemies: silver dots, size scales with tier.
  for (const enemy of features.enemies) {
    if (!isExplored(enemy.cell.x, enemy.cell.y)) continue;
    drawEnemy(context, enemy, cellCenter, cellSize);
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
  plan?: PlanFrame,
): void {
  const [cx, cy] = cellCenter(key.cell);
  sign(
    context,
    key.id,
    cx,
    cy,
    objectiveSize(cellSize),
    key.collected ? COLORS.keyCollected : COLORS.key,
    plan,
  );
}
