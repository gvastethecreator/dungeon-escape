/** The black veil between scenes and the "Please wait" cover of a map build. */
import { elements } from "./AppElements";
import { COPY } from "./copy";
import { SceneLoaderEnemy } from "./SceneLoaderEnemy";

export interface SceneFadePorts {
  /** Biome of the loading teaser. */
  moodId: () => string;
  /** The map theater of the run intro is on screen. */
  introActive: () => boolean;
  reducedMotion: MediaQueryList;
}

/** Soft crossfade between map theater and Play — keep short so black never feels stuck. */
const SCENE_FADE_OUT_MS = 260;
const SCENE_FADE_IN_MS = 300;

export function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = (): void => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", done);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, Math.max(0, ms));
    signal?.addEventListener("abort", done, { once: true });
  });
}

export function createSceneFade(ports: SceneFadePorts) {
  const enemy = new SceneLoaderEnemy({
    stage: elements.sceneLoaderEnemy,
    sprite: elements.sceneLoaderEnemySprite,
    reducedMotion: ports.reducedMotion.matches,
  });

  function isSceneFadeCovering(): boolean {
    return !elements.sceneFade.hidden && elements.sceneFade.classList.contains("is-opaque");
  }

  /** Map-build spinner only. Black fades used for theater bookends stay clean. */
  function setSceneLoaderVisible(visible: boolean): void {
    elements.sceneLoader.hidden = !visible;
    elements.sceneLoader.setAttribute("aria-hidden", visible ? "false" : "true");
    // Keep the same teaser while a cover re-asserts the spinner mid-build.
    if (visible) {
      elements.sceneLoader.setAttribute(
        "aria-label",
        `${COPY.status.pleaseWait}. ${COPY.status.preparingDungeon}`,
      );
      if (!enemy.isVisible) enemy.show(ports.moodId());
    } else {
      enemy.hide();
    }
  }

  /**
   * While the isometric Forge theater is ready to be seen, raise it above the
   * global scene-fade (z-index 55). Otherwise a stuck or mid-transition fade
   * permanently hides the map animation and looks like a failed texture load.
   */
  function setIntroTheaterRevealed(revealed: boolean): void {
    if (revealed) elements.shell.dataset.introReveal = "true";
    else delete elements.shell.dataset.introReveal;
  }

  async function setSceneFadeOpaque(
    opaque: boolean,
    options: {
      instant?: boolean;
      durationMs?: number;
      signal?: AbortSignal;
      /** When covering, show the "Please wait" spinner. Default true. */
      showLoader?: boolean;
    } = {},
  ): Promise<void> {
    if (options.signal?.aborted) return;
    const fade = elements.sceneFade;
    const instant = Boolean(options.instant) || ports.reducedMotion.matches;
    const durationMs = options.durationMs ?? (opaque ? SCENE_FADE_OUT_MS : SCENE_FADE_IN_MS);
    if (opaque) {
      // Play bookends must cover Forge again; build covers keep theater hidden.
      if (options.showLoader === false) setIntroTheaterRevealed(false);
      fade.hidden = false;
      // Build swaps may ride the spinner; isometric/FPS bookends use a clean veil.
      setSceneLoaderVisible(options.showLoader !== false);
      fade.setAttribute("aria-hidden", "false");
      if (instant) {
        fade.classList.add("is-instant");
        fade.classList.add("is-opaque");
        void fade.offsetWidth;
        fade.classList.remove("is-instant");
        return;
      }
      fade.style.transitionDuration = `${durationMs}ms`;
      // Force reflow so the opacity transition always runs from 0.
      void fade.offsetWidth;
      fade.classList.add("is-opaque");
    } else {
      // Always drop the spinner before revealing the world or isometric theater.
      setSceneLoaderVisible(false);
      // Only raise Forge above residual fade once we intentionally reveal the
      // theater — never while a previous Creation layout might still be on screen.
      if (ports.introActive()) setIntroTheaterRevealed(true);
      if (instant) {
        fade.classList.add("is-instant");
        fade.classList.remove("is-opaque");
        void fade.offsetWidth;
        fade.classList.remove("is-instant");
        fade.style.transitionDuration = "";
        fade.hidden = true;
        fade.setAttribute("aria-hidden", "true");
        return;
      }
      fade.style.transitionDuration = `${durationMs}ms`;
      fade.classList.remove("is-opaque");
    }
    await waitMs(durationMs, options.signal);
    if (options.signal?.aborted) return;
    if (!opaque) {
      fade.hidden = true;
      fade.setAttribute("aria-hidden", "true");
      fade.style.transitionDuration = "";
    }
  }

  return {
    isSceneFadeCovering,
    setSceneLoaderVisible,
    setIntroTheaterRevealed,
    setSceneFadeOpaque,
  };
}
