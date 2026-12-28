import { mapLanguage } from "../systems/BiomeIdentity";
import type { PickupFeedbackKind } from "./PickupFeedback";
import { RELICS } from "../game/ItemRules";
import { movementHint } from "../input/actionNames";
import type { PlayerAction } from "../input";
type Label = (action: PlayerAction) => string | null;
/** UI copy for dungeon runtime and editor shell. */

import { ANNIHILATION_PULSE_DURATION_SECONDS } from "../game/AnnihilationPulse";
import { CULL_BRAND_DURATION_SECONDS } from "../game/CullBrand";
import { FOG_CLEAR_DURATION_SECONDS } from "../game/FogClear";
import { FRENZY_CURSE_DURATION_SECONDS } from "../game/FrenzyCurse";
import { GLOOM_CURSE_DURATION_SECONDS } from "../game/GloomCurse";
import { HAND_TORCH_DURATION_SECONDS } from "../game/HandTorch";
import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import { HEART } from "../game/Hearts";
import { PHOENIX_REVIVE_RESOLVE } from "../game/PhoenixEgg";
import { SLOW_CURSE_DURATION_SECONDS } from "../game/SlowCurse";
import { SPIN_CURSE_DURATION_SECONDS } from "../game/SpinCurse";
import { TIME_FREEZE_DURATION_SECONDS } from "../game/TimeFreeze";

const spanishLoot = {
  flask: "Frasco de sangre",
  "abandoned-heart": "Corazón abandonado",
  "time-freeze": "Reloj de hielo",
  "luminous-ward": "Bendición del sol",
  "cull-brand": "Espejo agrietado",
  clarity: "Vela de calavera",
  mobility: "Sandalia gastada",
  "annihilation-pulse": "Campana rota",
  map: "Mapa de la mazmorra",
  "phoenix-egg": "Huevo de fénix",
  shotgun: "Escopeta",
  "hand-torch": "Antorcha",
  shell: "Cartucho",
  "shell-box": "Caja de cartuchos",
  oil: "Aceite",
  "swarm-curse": "Enjambre",
  "slow-curse": "Miembros pesados",
  "frenzy-curse": "Frenesí de sangre",
  "gloom-curse": "Tinieblas",
  "mirror-curse": "Maldición del espejo",
  "spin-curse": "Vértigo",
} satisfies Record<Exclude<PickupFeedbackKind, "notice" | "key">, string>;

export function lootName(kind: PickupFeedbackKind, label: string) {
  if (kind === "abandoned-heart")
    return mapLanguage === "es" ? spanishLoot[kind] : "Abandoned Heart";
  return mapLanguage === "es" && kind !== "notice" && kind !== "key" ? spanishLoot[kind] : label;
}

export const COPY = {
  objective: {
    label: "OBJECTIVE",
    findKeys: (found: number, total: number) => {
      const left = total - found;
      if (mapLanguage === "es") {
        if (!found) return total === 1 ? "Buscá la llave" : `Buscá las ${total} llaves`;
        return left === 1 ? "Falta 1 llave" : `Faltan ${left} llaves`;
      }
      if (!found) return total === 1 ? "Find the key" : `Find the ${total} keys`;
      return left === 1 ? "1 key left" : `${left} keys left`;
    },
    get openGate() {
      return mapLanguage === "es" ? "Escapá por el portón abierto" : "Escape through the open gate";
    },
    get nextGate() {
      return mapLanguage === "es" ? "Cruzá el portón abierto" : "Walk through the open gate";
    },
    get escape() {
      return mapLanguage === "es"
        ? "Escapá por el portón de hierro"
        : "Escape through the iron gate";
    },
  },
  threat: {
    clear: "NO PRESENCE NEARBY",
    near: (distance: number) => `PRESENCE ${distance.toFixed(0)} m`,
  },
  pickup: {
    /** Small action kicker above the item/curse name. */
    get itemFound() {
      return mapLanguage === "es" ? "OBJETO ENCONTRADO" : "ITEM FOUND";
    },
    get curseFound() {
      return mapLanguage === "es" ? "MALDICIÓN" : "CURSE FOUND";
    },
    get notice() {
      return mapLanguage === "es" ? "AVISO" : "UPDATE";
    },
    /** Large gothic body label — Title Case (not full caps). */
    key: (name: string) => name,
    flask: "Health Restored",
    get permanentHeart() {
      return mapLanguage === "es"
        ? "+1 corazón permanente · Te cura"
        : "+1 permanent heart · Heals you";
    },
    timeFreeze: RELICS["time-freeze"][0],
    luminousWard: RELICS["luminous-ward"][0],
    annihilationPulse: RELICS["annihilation-pulse"][0],
    cullBrand: RELICS["cull-brand"][0],
    shotgun: "Shotgun",
    phoenixEgg: "Phoenix Egg",
    map: "Dungeon Map",
    mobility: RELICS["mobility"][0],
    clarity: RELICS["clarity"][0],
    handTorch: "Wall Torch",
    swarmCurse: "Swarm Curse",
    slowCurse: "Heavy Limbs",
    frenzyCurse: "Blood Frenzy",
    gloomCurse: "Gathering Gloom",
    mirrorCurse: "Mirror Curse",
    spinCurse: "Spin Curse",
  },
  interaction: {
    get "open-chest"() {
      return mapLanguage === "es" ? "ABRIR COFRE" : "OPEN CHEST";
    },
    get "locked-gate"() {
      return mapLanguage === "es"
        ? "PORTÓN CERRADO · NECESITÁS 4 LLAVES"
        : "GATE LOCKED · 4 KEYS REQUIRED";
    },
    get "take-torch"() {
      return mapLanguage === "es" ? "TOMAR ANTORCHA" : "TAKE TORCH";
    },
    tap: "TAP",
  },
  keys: {
    get bone() {
      return mapLanguage === "es" ? "Llave de hueso" : "Bone key";
    },
    get iron() {
      return mapLanguage === "es" ? "Llave de hierro" : "Iron key";
    },
    get eye() {
      return mapLanguage === "es" ? "Llave del ojo" : "Eye key";
    },
    get crown() {
      return mapLanguage === "es" ? "Llave de la corona" : "Crown key";
    },
  } as const,
  status: {
    enter: "Click the scene to lock the pointer.",
    enterPlay: (label: Label) =>
      (label("look") === "Arrow keys" || label("look") === "Right stick"
        ? ""
        : "Click the scene to lock the pointer. ") +
      movementHint(label) +
      " · " +
      label("jump") +
      " jump · " +
      label("pause") +
      " options.",
    pleaseWait: "Please wait",
    preparingDungeon: "Preparing the dungeon…",
    restoringDungeon: "Restoring saved dungeon…",
    openingUndercroft: "Opening the Undercroft…",
    enteringDungeon: "Entering the depths…",
    exploring: (label: Label) =>
      [
        label("move") + " move",
        label("fire") + " fire",
        label("jump") + " jump",
        movementHint(label),
        label("interact") + " interact",
        label("pause") + " options",
      ].join(" · "),
    pointerFailed: "Could not capture the pointer. Click the scene to retry.",
    pointerBlocked: "The browser blocked the pointer. Click the scene to retry.",
    gateSealed: "The gate is sealed. Four keys are required.",
    gateOpen: "The gate is open. Walk through.",
    keyFound: (name: string, found: number, total: number) => `${name} bound · ${found}/${total}`,
    timeFreeze: `Time frozen for ${TIME_FREEZE_DURATION_SECONDS} seconds.`,
    luminousWard: `Sunlight strikes one nearby enemy every 2.5 seconds for ${LUMINOUS_WARD_DURATION_SECONDS} seconds.`,
    annihilationPulse: `Annihilation pulse active for ${ANNIHILATION_PULSE_DURATION_SECONDS} seconds.`,
    cullBrand: `Next enemy contact kills for ${CULL_BRAND_DURATION_SECONDS} seconds.`,
    shotgun: "Shotgun equipped.",
    phoenixEgg: "Phoenix egg equipped. Survives one death.",
    get phoenixRevive() {
      const hearts = PHOENIX_REVIVE_RESOLVE / HEART;
      return mapLanguage === "es"
        ? `Renacés con ${String(hearts).replace(".", ",")} corazones. Pulso de aniquilación activado.`
        : `Reborn with ${hearts} hearts. Annihilation pulse ignited.`;
    },
    map: "Dungeon map found. Every room and route is now visible.",
    mobility: "Speed boosted. Floor traps cannot harm you for 14 seconds.",
    clarity: `Fog thins for ${FOG_CLEAR_DURATION_SECONDS} seconds.`,
    handTorch: `Torch lit for ${HAND_TORCH_DURATION_SECONDS} seconds. Nearby enemies flee or slow.`,
    swarmCurse: "The dungeon swarms. Monster pressure doubles on this floor.",
    slowCurse: `Your limbs are heavy for ${SLOW_CURSE_DURATION_SECONDS} seconds.`,
    frenzyCurse: `Enemies hunt harder for ${FRENZY_CURSE_DURATION_SECONDS} seconds.`,
    gloomCurse: `Darkness thickens for ${GLOOM_CURSE_DURATION_SECONDS} seconds.`,
    mirrorCurse: `Left and right reversed for ${MIRROR_CURSE_DURATION_SECONDS} seconds.`,
    spinCurse: `The world spins for ${SPIN_CURSE_DURATION_SECONDS} seconds.`,
    won: "You escaped the dungeon",
    dead: "Keep distance. Shadows strike on contact.",
    hydrate: (seed: string) => `Loaded from server · seed ${seed}`,
    generation: (profile: string, mood: string) =>
      `Profile ${profile} · mood ${mood}. Collect four keys. Avoid the presence.`,
    /** Player-facing line after a map loads (no tech profile / renderer timing). */
    generationPlayer: (mood: string) => `${mood}. Find the 4 keys. Avoid the presence.`,
    pushOk: "Map params sent to the server (best effort).",
    pushOffline: "Server offline · local only.",
    serverOnline: (active: string, count: number) =>
      `Server: online · active ${active} · ${count} runs`,
    serverError: (message: string) => `Server: error · ${message}`,
    serverOffline: "Server: offline · local only",
    serverProbe: (detail: string) => `Server: online · ${detail}`,
  },
  end: {
    get winKicker() {
      return mapLanguage === "es" ? "Partida completa" : "Round complete";
    },
    get winTitle() {
      return mapLanguage === "es" ? "Escapaste de la mazmorra" : "You escaped the dungeon";
    },
    get winLead() {
      return mapLanguage === "es"
        ? "Ya tenés las cuatro llaves. El portón está abierto."
        : "All four keys are bound. The exit is open.";
    },
    winCopy: (totalSec: number, keys: string) => `Escape in ${formatTime(totalSec)}. Keys: ${keys}`,
    get loseKicker() {
      return mapLanguage === "es"
        ? "La mazmorra se queda con sus muertos"
        : "The dungeon keeps its dead";
    },
    get loseTitle() {
      return mapLanguage === "es" ? "Moriste" : "You Died";
    },
    loseProgress: (keys: number, total: number, totalSec: number) =>
      `${keys}/${total} ${mapLanguage === "es" ? "llaves" : "keys"} · ${formatTime(totalSec)}`,
    get retry() {
      return mapLanguage === "es" ? "Reintentar" : "Try again";
    },
    get replay() {
      return mapLanguage === "es" ? "Volver a jugar" : "Play again";
    },
    get editor() {
      return mapLanguage === "es" ? "Volver al editor" : "Back to editor";
    },
    get newDungeon() {
      return mapLanguage === "es" ? "Nueva mazmorra" : "New dungeon";
    },
    get next() {
      return mapLanguage === "es" ? "Otra partida" : "Another run";
    },
    /** Disabled Next run CTA (final biome, death, or not yet unlocked). */
    get nextRun() {
      return mapLanguage === "es" ? "Siguiente partida" : "Next run";
    },
    /** Victory CTA after Hall save when a harder biome remains. */
    nextBiome: (label: string) => `${mapLanguage === "es" ? "Siguiente" : "Next"} · ${label}`,
    /** Victory note after Hall save on the final campaign biome. */
    get finalBiomeSaved() {
      return mapLanguage === "es" ? "Completaste el último mapa." : "Final biome cleared.";
    },
  },
  profile: {
    get invalid() {
      return mapLanguage === "es"
        ? "Usá de 1 a 20 letras, números, espacios o . _ ' -"
        : "Use 1–20 letters, numbers, spaces, or . _ ' -";
    },
    get blocked() {
      return mapLanguage === "es"
        ? "El navegador impidió guardar. Revisá el acceso al almacenamiento."
        : "This browser blocked saving. Check storage access and try again.";
    },
  },
  leaderboard: {
    records: (count: number) =>
      mapLanguage === "es"
        ? `${count} ${count === 1 ? "fuga registrada" : "fugas registradas"}.`
        : `${count} record${count === 1 ? "" : "s"} in the hall.`,
    title: "Hall of Escapes",
    get loading() {
      return mapLanguage === "es" ? "Leyendo la clasificación…" : "Reading local records…";
    },
    get empty() {
      return mapLanguage === "es" ? "Todavía no hay fugas." : "No escapes recorded yet.";
    },
    get unavailable() {
      return mapLanguage === "es"
        ? "La clasificación no está disponible."
        : "Local records are unavailable.";
    },
    submit: "Save score",
    saving: "Saving…",
    get comparisonLoadingTitle() {
      return mapLanguage === "es" ? "CONSULTANDO" : "CHECKING THE HALL";
    },
    get comparisonLoading() {
      return mapLanguage === "es"
        ? "Comparando con la clasificación."
        : "Comparing this run with the leaderboard.";
    },
    get comparisonEmptyTitle() {
      return mapLanguage === "es" ? "PRIMERA FUGA" : "FIRST ESCAPE";
    },
    get comparisonEmpty() {
      return mapLanguage === "es"
        ? "Guardá tu puntaje para abrir la clasificación."
        : "No Hall scores yet. Save this run to set the pace.";
    },
    get comparisonUnavailableTitle() {
      return mapLanguage === "es" ? "SIN CONEXIÓN" : "HALL UNAVAILABLE";
    },
    get comparisonUnavailable() {
      return mapLanguage === "es"
        ? "Podés volver a intentar guardar el resultado."
        : "The run result stays visible. You can still retry the save.";
    },
    comparisonProjected: (rank: number) =>
      mapLanguage === "es" ? `PUESTO EST. ${rank}` : `#${rank} PROJECTED`,
    comparisonSavedRank: (rank: number) =>
      mapLanguage === "es" ? `PUESTO ${rank}` : `#${rank} IN THE HALL`,
    comparisonOutside: (limit: number) =>
      mapLanguage === "es" ? `FUERA DEL TOP ${limit}` : `OUTSIDE TOP ${limit}`,
    comparisonAhead: (points: number) =>
      mapLanguage === "es"
        ? `${points.toLocaleString("es-AR")} pts por encima del primer puesto.`
        : `${points.toLocaleString("en-US")} pts above the current #1.`,
    comparisonBehind: (points: number, leaderScore: number) =>
      mapLanguage === "es"
        ? `A ${points.toLocaleString("es-AR")} pts del primer puesto · ${leaderScore.toLocaleString("es-AR")} pts`
        : `${points.toLocaleString("en-US")} pts behind #1 · ${leaderScore.toLocaleString("en-US")} pts`,
    get comparisonTied() {
      return mapLanguage === "es"
        ? "Empate con el primer puesto."
        : "Tied with the current #1 score.";
    },
    get comparisonLeader() {
      return mapLanguage === "es" ? "Nuevo primer puesto." : "New Hall leader.";
    },
    get comparisonSavedDetail() {
      return mapLanguage === "es" ? "Puntaje guardado." : "The Hall accepted this run.";
    },
    get comparisonCustomTitle() {
      return mapLanguage === "es" ? "PRÁCTICA" : "PRACTICE RUN";
    },
    playSeed: (seed: string) => `Play seed ${seed}`,
    rankLabel: (rank: number) => `Rank ${rank}`,
    /** End-screen note when the escape used Custom Run / Undercroft / Map Tools. */
    get customExcluded() {
      return mapLanguage === "es"
        ? "Partida de práctica. Solo se puntúan los descensos de campaña."
        : "Custom run · practice only. New Game scores enter the Hall.";
    },
  },
  hud: {
    map: "MAP",
    mapExpand: "EXPAND",
    mapShrink: "SHRINK",
    enter: "ENTER",
    escapeKey: "ESC",
    mute: "OFF",
    audioOn: "ON",
    musicOff: "OFF",
    musicOn: "ON",
    crtOn: "ON",
    crtOff: "OFF",
    mapTools: "MAP TOOLS",
    seedDefault: "CAMPAIGN-17",
    resume: "RESUME",
    restartMap: "RESTART MAP",
    backToMain: "MAIN MENU",
  },
  pause: {
    get title() {
      return mapLanguage === "es" ? "Pausa" : "Paused";
    },
    get settings() {
      return mapLanguage === "es" ? "Ajustes" : "Settings";
    },
    settingsAction: "SETTINGS",
    back: "BACK",
    get kicker() {
      return mapLanguage === "es" ? "La mazmorra espera" : "The dungeon waits";
    },
    resumeHint: "Return to the dungeon",
    settingsHint: "Audio, display, and controls",
    ledger: (clock: string, found: number, total: number) =>
      `${clock} · ${found}/${total} ${mapLanguage === "es" ? "llaves" : "keys"}`,
    restarted: "Map restarted. Click the scene to explore.",
    returnedHome: "Returned to the main screen.",
  },
  timer: {
    run: "RUN",
    keys: "KEYS",
  },
} as const;

export type KeyId = keyof typeof COPY.keys;

export const KEY_ORDER: readonly KeyId[] = ["bone", "iron", "eye", "crown"];

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export function keyLabel(id: KeyId): string {
  return COPY.keys[id];
}
