import { GameAudio } from "./GameAudio";
import { readMusicMuted } from "../game/MusicMutePreference";
import { readUserSettings } from "../game/UserSettings";

// The deferred menu and the runtime must crossfade on the same audio graph.
const settings = readUserSettings();
export const audio = new GameAudio();
export function applyAudioSettings(settings: ReturnType<typeof readUserSettings>) {
  audio.setMix(settings, settings.muteAway && (document.hidden || !document.hasFocus()));
  audio.setMusicVolume(settings.musicVolume);
  audio.setEffectsVolume(settings.effectsVolume);
  audio.setMuted(settings.audioMuted);
}
applyAudioSettings(settings);
audio.setMusicMuted(readMusicMuted());
