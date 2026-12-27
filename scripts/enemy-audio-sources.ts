/**
 * Personal-library sources for enemy presence/attack takes.
 * F = F:\# AUDIO\# SAMPLES\#SFX
 * G = G:\#SAMPLES\# SFX
 *
 * Only the two generic cues still use October library recordings.
 */
export interface EnemyAudioSource {
  readonly name: string;
  readonly root: "F" | "G";
  readonly source: string;
  readonly duration: number;
  readonly targetLufs: number;
  readonly bitrate: string;
  readonly start: number;
  readonly channels: 1;
}

export function enemyAudioEncodeKey(asset: EnemyAudioSource): string {
  return `${asset.root}|${asset.source}|${asset.start}|${asset.duration}|${asset.targetLufs}|${asset.bitrate}`;
}

const ES = "Horror\\EpicStockMediaHumanoidCreatures4\\OneShot\\Designed";
function clip(
  name: string,
  root: "F" | "G",
  source: string,
  duration: number,
  targetLufs: number,
  bitrate = "48k",
): EnemyAudioSource {
  return {
    name,
    root,
    source,
    duration,
    targetLufs,
    bitrate,
    start: 0,
    channels: 1,
  };
}

function f(name: string, source: string, duration: number, targetLufs: number, bitrate = "48k") {
  return clip(name, "F", source, duration, targetLufs, bitrate);
}

function es(folder: string, file: string) {
  return `${ES}\\${folder}\\${file}`;
}

export const ENEMY_AUDIO_SOURCES: readonly EnemyAudioSource[] = [
  f(
    "enemy-growl",
    es("Zombie", "ESM_HC4_Cinematic_FX_zombie_undead_alert_noticed_energy_groan_01.wav"),
    1.65,
    -20,
  ),
  f(
    "enemy-attack",
    es("Specter", "ESM_HC4_Cinematic_FX_specter_ghost_attack_quick_hit_01.wav"),
    1.7,
    -18,
  ),
];
