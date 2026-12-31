import { describe, expect, test } from "bun:test";

describe("persistent leaderboard UI", () => {
  test("welcome loads and reveals the ranking on the main screen", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();
    expect(host).toContain('id="welcome-leaderboard"');
    expect(host).toMatch(/id="welcome-leaderboard"[\s\S]*?hidden/);
    expect(host).toContain('id="leaderboard-list"');
    expect(host).toContain('id="leaderboard-status"');
    expect(host).toContain('aria-labelledby="leaderboard-title"');
    expect(host).toContain('id="welcome-new"');
    expect(host).toContain('id="welcome-continue"');
    expect(host).not.toContain('id="welcome-custom"');
    expect(source).toMatch(
      /function syncWelcomeLeaderboardVisibility[\s\S]*const visible = welcomeOpen/,
    );
    expect(source).toContain("syncWelcomeLeaderboardVisibility()");
    expect(shell).toContain("await loadLeaderboard()");
    expect(shell).toContain("welcomeLeaderboard.hidden = false");
    expect(shell).toContain('welcomeContent.classList.add("is-ranked")');
    expect(shell).toContain("void refreshLeaderboard()");
    expect(source).not.toContain("void refreshLeaderboard();\nconst localContinue");
  });

  test("victory presents the trusted score without prompting for a name", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/ui/RunEndScreen.ts", import.meta.url)).text();
    const controller = await Bun.file(
      new URL("../src/ui/RoundResultsController.ts", import.meta.url),
    ).text();
    expect(host).toContain('id="end-score"');
    expect(host).toContain('id="end-leaderboard-comparison"');
    expect(host).toContain('id="end-leaderboard-rank"');
    expect(host).toContain('id="end-leaderboard-form"');
    expect(host).not.toContain('id="leaderboard-name"');
    expect(host).toContain('id="leaderboard-score"');
    expect(host).toMatch(/id="welcome-profile-name"[^>]*maxlength="20"/);
    expect(host).toContain('id="leaderboard-submit"');
    expect(controller).toContain("compareLeaderboardScore(");
    expect(source).toContain("new RoundResultsController((limit) => loadLeaderboard(limit))");
    expect(source).toContain("roundResults.save(entry.rank");
  });

  test("client submits the completed run and refreshes the welcome ranking", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const endScreen = await Bun.file(new URL("../src/ui/RunEndScreen.ts", import.meta.url)).text();
    expect(endScreen).toContain("prepareLeaderboardSubmission(");
    const score = await Bun.file(new URL("../src/ui/EscapeScore.ts", import.meta.url)).text();
    expect(endScreen).toContain("showMapScore");
    expect(score).toContain("await saveEscape(submission)");
    expect(score).toContain("if (autoSubmitScores) send()");
    expect(endScreen).toContain("if (autoSubmitScores) queueEscape(");
    expect(score).toContain("playerName: name || guest");
    expect(score).not.toContain("updatePlayerIdentity");
    expect(score.slice(score.indexOf("return function leaveResults"))).not.toContain("send()");
    expect(source).toContain("void refreshLeaderboard()");
    expect(endScreen).toContain('runSource: "campaign"');
    expect(endScreen).toContain("isLeaderboardEligible(run.source)");
    expect(source).toContain('setRunSource("custom"');
    expect(endScreen).toMatch(/mode === "dead"[\s\S]*elements\.retry\.focus\(\)/);
    expect(endScreen).not.toContain("elements.leaderboardSubmit.focus()");
  });

  test("after Hall save, victory offers the next campaign biome", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const endScreen = await Bun.file(new URL("../src/ui/RunEndScreen.ts", import.meta.url)).text();
    expect(host).toContain('id="end-next-biome"');
    expect(host).toContain('id="end-next-biome" type="button" disabled');
    expect(endScreen).toContain("isBiomeUnlocked(profile.current, next)");
    expect(endScreen).toContain("nextBiomeId(");
    expect(source).toContain("startNewGameWithBiome(biomeId)");
  });

  test("ranking rows expose escape time and a clickable seed replay", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const renderer = await Bun.file(
      new URL("../src/leaderboard/render.ts", import.meta.url),
    ).text();
    expect(renderer).toContain("leaderboard-name");
    expect(renderer).toContain("leaderboard-rank");
    expect(renderer).toContain("leaderboard-seed");
    expect(renderer).not.toContain("portrait");
    expect(renderer).toContain("formatTime(entry.durationMs / 1000)");
    expect(source).toContain('startPlayWithSeed(entry.seed, { runSource: "campaign" })');
    expect(source).toContain("startNewGameWithBiome(biomeId)");
  });

  test("first-time home still shows and loads the empty leaderboard", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();
    expect(shell).toMatch(
      /function showHome[\s\S]*welcomeLeaderboard\.hidden = false[\s\S]*classList\.add\("is-ranked"\)/,
    );
    expect(shell).toMatch(
      /hydrateWelcome\(\);[\s\S]*?void refreshLeaderboard\(\);\s*shell\?\.classList\.add\("is-welcome"\)/,
    );
    expect(source).toMatch(
      /setWelcomeOpen[\s\S]*showWelcomeHome\(\);[\s\S]*void refreshLeaderboard\(\);/,
    );
  });

  test("responsive styles stack the ranking and score form", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(css).toContain(".welcome-leaderboard");
    expect(css).toContain(
      ".welcome-content:has(.welcome-biome-picker:not([hidden])) .welcome-leaderboard",
    );
    expect(css).toContain(".leaderboard-list");
    const hall = await Bun.file(new URL("../src/styles/hall.css", import.meta.url)).text();
    expect(hall).toContain(".leaderboard-rank");
    expect(hall).toContain(".leaderboard-name");
    expect(hall).toContain(".leaderboard-seed");
    expect(hall).not.toContain(".leaderboard-face");
    expect(css).toContain("min-height: 0");
    expect(css).toContain(".end-leaderboard-form");
    expect(css).toContain(".end-leaderboard-form__row");
    expect(css).toMatch(/@media \(max-width: 720px\)[\s\S]*\.welcome-content[\s\S]*zoom: max/);
    expect(css).toMatch(/@media \(max-width: 560px\)[\s\S]*\.end-leaderboard-form__row/);
  });

  test("home presents a saved descent and keeps the full hall behind an explicit reveal", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(host).toContain('id="welcome-hall-toggle"');
    expect(host).toContain('data-es="Clasificación"');
    expect(host).not.toContain("THE GATE");
    expect(host).not.toContain("THE LEDGER · TOP THREE");
    expect(host).not.toContain("LAST DESCENT");
    expect(host).not.toContain("ASH REMEMBERS EVERY FAILURE");
    expect(host).not.toContain("CONTINUE READY");
    expect(source).toContain("continueDomainState");
    expect(source).toContain("elements.welcomeContinue");
    expect(source).toContain("elements.welcomeNew");
    expect(source).toContain("closeHall(elements.welcomeLeaderboard, elements.welcomeHallToggle)");
    const menu = await Bun.file(new URL("../src/styles/menu.css", import.meta.url)).text();
    expect(menu).toMatch(/&:not\(\.is-expanded\) \{\s*display: none/);
    expect(css).toMatch(
      /\.is-expanded \.leaderboard-list\s*\{[^}]*display: grid;[^}]*overflow: auto;/,
    );
    expect(css).toMatch(/\[hidden\]\s*\{\s*display: none !important/);
  });
});
