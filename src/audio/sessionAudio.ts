import { GameAudio } from "./GameAudio";
import { readMusicMuted } from "../game/MusicMutePreference";
import { readUserSettings } from "../game/UserSettings";

// The deferred menu and the runtime must crossfade on the same audio graph.
const settings = readUserSettings();
export const audio = new GameAudio();
audio.setMusicVolume(settings.musicVolume);
audio.setEffectsVolume(settings.effectsVolume);
audio.setMuted(settings.audioMuted);
audio.setMusicMuted(readMusicMuted());
