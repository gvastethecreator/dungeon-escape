/** QA and explicit runtime URLs bypass the deferred Welcome shell. */
export function shouldLoadDungeonRuntime(search: string): boolean {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return params.has("perfAudit") || params.get("runtime") === "1";
}

export function shellDescent(intent = window.__DUNGEON_SHELL_INTENT__): boolean {
  return (
    intent?.type === "descent" ||
    intent?.type === "leaderboard-seed" ||
    (intent?.type === "click" && intent.targetId === "welcome-continue")
  );
}
