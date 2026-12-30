export type EngineMode = "play" | "editor" | "debug";

export function isEngineMode(value: string | undefined): value is EngineMode {
  return value === "play" || value === "editor" || value === "debug";
}
