import {
  creatureBank,
  resolveBiomeAudioKey,
  type CreatureTone,
  type CreatureVoice,
} from "./AudioAssetCatalog";
import cuts from "./CreatureCuts.generated.json";

export function creatureToneForMood(moodId: string | null | undefined): CreatureTone {
  const biome = resolveBiomeAudioKey(moodId);
  return biome === "ancient" ? "base" : biome;
}

export const ACTIONS = ["idle", "alert", "hunt", "attack", "hurt", "death", "move"] as const;
export type Action = (typeof ACTIONS)[number];
const starts: Readonly<Record<string, readonly number[]>> = cuts;
const ancientStarts = Array.from({ length: ACTIONS.length * 3 + 1 }, (_, i) => 1400 * i);

export class CreatureTakeSelector {
  private readonly previous = new Map<string, number>();

  select(voice: CreatureVoice, action: Action, tone: CreatureTone, randomUnit: number) {
    const bank = creatureBank(voice, tone);
    const key = bank + ":" + action;
    const last = this.previous.get(key);
    const unit = Math.max(0, Math.min(0.999999, randomUnit));
    const slot = last === undefined ? Math.floor(3 * unit) : (last + 1 + Math.floor(2 * unit)) % 3;
    this.previous.set(key, slot);
    const index = ACTIONS.indexOf(action) * 3 + slot;
    const times = bank.startsWith("ancient-") ? ancientStarts : starts[bank];
    return {
      bank,
      offset: times[index] / 1000,
      duration: (times[index + 1] - times[index]) / 1000,
    };
  }
}
