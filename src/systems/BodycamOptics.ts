/**
 * Pure optical projection math for the optional bodycam wide lens.
 *
 * Shared by the WebGL2 GLSL pass, the WebGPU TSL pass, HeartMount vertex
 * pre-compensation, and InteractionPrompt screen projection so HUD elements
 * stay straight and accurately aligned before/after wide-lens remapping.
 */

export const BODYCAM_LENS_DEFAULT = 0.45;
export const BODYCAM_PANINI_MAX = 0.28;
export const BODYCAM_PANINI_REDUCED_MAX = 0.14;
export const BODYCAM_BARREL_MAX = 0.11;
export const BODYCAM_MAX_RENDER_FOV = 108;

export interface BodycamLensParams {
  /** Panini cylinder projection strength (vertical lines remain straight). */
  readonly panini: number;
  /** Subtle normalized barrel distortion (0 under reduced motion). */
  readonly barrel: number;
  /** Compensated vertical FOV (degrees) preserving 1:1 central target scale. */
  readonly renderFov: number;
  /** Multiplier applied to standard outward pincushion curvature (retires opposite warp). */
  readonly curvatureScale: number;
}

export interface NdcPoint {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolve Panini + subtle barrel parameters and central-scale-matched FOV.
 * When disabled, returns exact neutral identity so default mode is untouched.
 */
export function computeBodycamLens(
  enabled: boolean,
  lensStrength: number,
  baseFov: number,
  reducedMotion: boolean,
): BodycamLensParams {
  const safeBaseFov = Number.isFinite(baseFov) ? clamp(baseFov, 45, 110) : 70;
  if (!enabled) {
    return {
      panini: 0,
      barrel: 0,
      renderFov: safeBaseFov,
      curvatureScale: 1,
    };
  }
  const s = Number.isFinite(lensStrength) ? clamp(lensStrength, 0, 1) : BODYCAM_LENS_DEFAULT;
  if (s <= 0.0001) {
    return {
      panini: 0,
      barrel: 0,
      renderFov: safeBaseFov,
      curvatureScale: 1,
    };
  }
  const panini = (reducedMotion ? BODYCAM_PANINI_REDUCED_MAX : BODYCAM_PANINI_MAX) * s;
  const barrel = reducedMotion ? 0 : BODYCAM_BARREL_MAX * s;
  const centerScale = Math.max(0.55, (1 - panini) * (1 - barrel));
  const halfTan = Math.tan((safeBaseFov * Math.PI) / 360) / centerScale;
  const renderFov = clamp(
    (Math.atan(halfTan) * 360) / Math.PI,
    safeBaseFov,
    BODYCAM_MAX_RENDER_FOV,
  );
  // Smoothly retire standard outward pincushion so opposite warps never fight.
  const curvatureScale = Math.max(0, 1 - s * 1.4);
  return { panini, barrel, renderFov, curvatureScale };
}

/**
 * Forward screen-NDC -> scene-NDC lens remap. Matches the exact GLSL & TSL
 * shader math in PovPostFx and guarantees `|out.x| <= 1, |out.y| <= 1` for
 * every screen point `[-1, 1]^2` (clean frame, zero black corner cutouts).
 */
export function applyPovLensNdc(
  screenX: number,
  screenY: number,
  curvature: number,
  panini: number,
  barrel: number,
  aspect: number,
  out: NdcPoint = { x: 0, y: 0 },
): NdcPoint {
  const a = Math.min(16 / 9, Math.max(0.5, aspect));
  let qx = screenX;
  let qy = screenY;
  if (panini > 0 || barrel > 0) {
    const x2 = qx * qx;
    qx = qx * (1 + panini * (x2 - 1));
    qy = qy * (1 + panini * (0.55 * x2 - 1));
    if (barrel > 0) {
      const a2 = a * a;
      const rn2 = (qx * qx * a2 + qy * qy) / (a2 + 1);
      const scale = 1 + barrel * (rn2 - 1);
      qx *= scale;
      qy *= scale;
    }
  }
  if (curvature !== 0) {
    const cx = qx * a;
    const lens = 1 - curvature * (cx * cx + qy * qy);
    qx *= lens;
    qy *= lens;
  }
  out.x = qx;
  out.y = qy;
  return out;
}

const invertScratch: NdcPoint = { x: 0, y: 0 };

/**
 * Invert `applyPovLensNdc`: map a 3D-projected scene NDC point to where it
 * appears on the warped screen so undistorted HTML prompts track world anchors.
 */
export function invertPovLensNdc(
  sceneX: number,
  sceneY: number,
  curvature: number,
  panini: number,
  barrel: number,
  aspect: number,
  out: NdcPoint = { x: 0, y: 0 },
): NdcPoint {
  if (panini <= 0 && barrel <= 0) {
    out.x = sceneX;
    out.y = sceneY;
    return out;
  }
  let px = sceneX;
  let py = sceneY;
  // Smooth, monotonic map near [-1, 1]^2: damped fixed-point converges to <1e-5 across the full frame.
  for (let i = 0; i < 10; i += 1) {
    applyPovLensNdc(px, py, curvature, panini, barrel, aspect, invertScratch);
    const ex = sceneX - invertScratch.x;
    const ey = sceneY - invertScratch.y;
    if (Math.abs(ex) < 1e-5 && Math.abs(ey) < 1e-5) break;
    px += ex * 0.85;
    py += ey * 0.85;
  }
  out.x = px;
  out.y = py;
  return out;
}
