/** The black veil between scenes and the "Please wait" cover of a map build. */
import { elements } from "./AppElements";
import { COPY } from "./copy";
import { SceneLoaderEnemy } from "./SceneLoaderEnemy";

export interface SceneFadePorts {
  /** Biome of the loading teaser. */
  moodId: () => string;
  reducedMotion: Pick<MediaQueryList, "matches">;
}

/** Covered rebuilds and exits — keep short so black never feels stuck. */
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

  /** Map-build spinner only. Black fades used for exits stay clean. */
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

  let revision = 0;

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
    const current = ++revision;
    const fade = elements.sceneFade;
    const instant = options.instant;
    const durationMs = ports.reducedMotion.matches
      ? 140
      : (options.durationMs ?? (opaque ? SCENE_FADE_OUT_MS : SCENE_FADE_IN_MS));
    if (opaque) {
      fade.hidden = false;
      // Build swaps may ride the spinner; exits use a clean veil.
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
      if (instant) {
        setSceneLoaderVisible(false);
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
    if (current !== revision || options.signal?.aborted) return;
    if (!opaque) {
      // Let the loader fade with its background, including the last painted frame.
      setSceneLoaderVisible(false);
      fade.hidden = true;
      fade.setAttribute("aria-hidden", "true");
      fade.style.transitionDuration = "";
    }
  }

  return {
    isSceneFadeCovering,
    setSceneLoaderVisible,
    setSceneFadeOpaque,
  };
}
