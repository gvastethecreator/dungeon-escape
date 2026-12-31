import { mapLanguage } from "../systems/BiomeIdentity";
import type { PickupFeedbackKind } from "./PickupFeedback";
import { RELICS } from "../game/ItemRules";

/** The words of the game. A title or a button is enough. Nothing here explains. */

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
  "fire-shell": "Cartucho incendiario",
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

export const say = (en: string, es: string) => (mapLanguage === "es" ? es : en);

export const COPY = {
  objective: {
    findKeys: (found: number, total: number) => {
      const left = total - found;
      if (!found && total > 1) return say(`Find the ${total} keys`, `Buscá las ${total} llaves`);
      if (left > 1) return say(`${left} keys left`, `Faltan ${left} llaves`);
      return say("1 key left", "Falta 1 llave");
    },
    get openGate() {
      return say("Reach the gate", "Andá al portón");
    },
  },
  /** Loot names. */
  pickup: {
    timeFreeze: RELICS["time-freeze"][0],
    luminousWard: RELICS["luminous-ward"][0],
    annihilationPulse: RELICS["annihilation-pulse"][0],
    cullBrand: RELICS["cull-brand"][0],
    shotgun: "Shotgun",
    phoenixEgg: "Phoenix Egg",
    map: "Dungeon Map",
    mobility: RELICS["mobility"][0],
    clarity: RELICS["clarity"][0],
    handTorch: "Torch",
    swarmCurse: "Swarm Curse",
    slowCurse: "Heavy Limbs",
    frenzyCurse: "Blood Frenzy",
    gloomCurse: "Gathering Gloom",
    mirrorCurse: "Mirror Curse",
    spinCurse: "Spin Curse",
  },
  interaction: {
    get "open-chest"() {
      return say("OPEN", "ABRIR");
    },
    get "locked-gate"() {
      return say("KEYS MISSING", "FALTAN LLAVES");
    },
  },
  /** What a screen reader says for the same prompts. */
  interactionName: {
    get "open-chest"() {
      return say("Open chest", "Abrir cofre");
    },
    get "locked-gate"() {
      return say("Gate locked, keys missing", "Portón cerrado, faltan llaves");
    },
  },
  keys: {
    get bone() {
      return say("Bone key", "Llave de hueso");
    },
    get iron() {
      return say("Iron key", "Llave de hierro");
    },
    get eye() {
      return say("Eye key", "Llave del ojo");
    },
    get crown() {
      return say("Crown key", "Llave de la corona");
    },
  } as const,
  menu: {
    /** The only lines under the menu. Each one means that a run is gone or out of reach. */
    get runLost() {
      return say("Your saved run was lost", "Se perdió tu partida guardada");
    },
    get runFailed() {
      return say("Could not load your run", "No se pudo cargar tu partida");
    },
    get runUnsaved() {
      return say("Could not save your run", "No se pudo guardar tu partida");
    },
    get mapFailed() {
      return say("Could not load the map", "No se pudo cargar el mapa");
    },
  },
  load: {
    get failed() {
      return say("Could not load", "No se pudo cargar");
    },
    get stopped() {
      return say("The game stopped", "El juego se detuvo");
    },
    get slow() {
      return say("Slow load", "Carga lenta");
    },
    get retry() {
      return say("Retry", "Reintentar");
    },
  },
  end: {
    get winTitle() {
      return say("You escaped", "Escapaste");
    },
    get loseTitle() {
      return say("You died", "Moriste");
    },
    get retry() {
      return say("Try again", "Reintentar");
    },
    get replay() {
      return say("Play again", "Volver a jugar");
    },
    get editor() {
      return say("Back to editor", "Volver al editor");
    },
    get newDungeon() {
      return say("New dungeon", "Nueva mazmorra");
    },
    get newRun() {
      return say("New game", "Nueva partida");
    },
    get next() {
      return say("Next", "Siguiente");
    },
    get details() {
      return say("Details", "Detalles");
    },
  },
  profile: {
    get invalid() {
      return say("Invalid name", "Nombre no válido");
    },
    get blocked() {
      return say("Could not save", "No se pudo guardar");
    },
  },
  leaderboard: {
    get empty() {
      return say("No scores", "Sin puntajes");
    },
    get unavailable() {
      return say("Offline", "Sin conexión");
    },
    get submit() {
      return say("Publish", "Publicar");
    },
    get pending() {
      return say("Publish score", "Publicar puntaje");
    },
    get saving() {
      return say("Saving…", "Guardando…");
    },
    get failed() {
      return say("Not saved", "No se guardó");
    },
    get profileFailed() {
      return say("Profile not saved", "No se guardó el perfil");
    },
    /** A rank with a mark before it is a guess. The score is not published yet. */
    projected: (rank: number) => `~${rank}`,
    outside: (limit: number) => `>${limit}`,
    rank: (rank: number) => `${rank}`,
    get practice() {
      return say("Practice", "Práctica");
    },
  },
  pause: {
    get title() {
      return say("Paused", "Pausa");
    },
    get settings() {
      return say("Settings", "Ajustes");
    },
  },
  /** Local development only. */
  status: {
    hydrate: (seed: string) => `Loaded from server · seed ${seed}`,
    generation: (profile: string, mood: string) => `Profile ${profile} · mood ${mood}.`,
    pushOk: "Map params sent to the server (best effort).",
    pushOffline: "Server offline · local only.",
    serverOnline: (active: string, count: number) =>
      `Server: online · active ${active} · ${count} runs`,
    serverError: (message: string) => `Server: error · ${message}`,
    serverOffline: "Server: offline · local only",
    serverProbe: (detail: string) => `Server: online · ${detail}`,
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
