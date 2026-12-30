/**
 * Browser repro smoke for production/local.
 * Usage: bun run scripts/firefox-smoke.mjs [url] [firefox|chromium]
 */
import { openPage, verifySimulation } from "./require-private-browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const url = process.argv[2] ?? "https://dungeon.gvaste.ar/";
const engineName = (process.argv[3] ?? "firefox").toLowerCase();
const outDir = path.resolve(`.scratch/${engineName}-smoke`);
await mkdir(outDir, { recursive: true });

const logs = [];
const pageErrors = [];
const requestFails = [];

const headed = process.env.HEADED === "1";
if (process.platform === "win32" && headed && engineName === "chromium") {
  throw new Error("Use Playwright Headless Shell for Chromium on Windows.");
}
const launchOptions = {
  headless: !headed,
  timeout: 45_000,
};
if (engineName === "firefox") {
  // Prefer Playwright's Firefox build (juggler protocol). System Firefox
  // headless often dies on SWGL framebuffer mapping on this host.
  launchOptions.firefoxUserPrefs = {
    "webgl.force-enabled": true,
    "webgl.disabled": false,
    "webgl.msaa-force": true,
    "layers.acceleration.force-enabled": true,
    "gfx.webrender.all": true,
    "media.webspeech.synth.enabled": false,
    "dom.webnotifications.enabled": false,
  };
  console.log(`[smoke] Playwright Firefox prefs (webgl forced), headed=${headed}`);
}
console.log(`[smoke] launch ${engineName}`);
const { page, close } = await openPage({ width: 1280, height: 720 }, engineName, launchOptions);
try {
  console.log("[smoke] browser up");
  page.on("console", (msg) => {
    const entry = { type: msg.type(), text: msg.text() };
    logs.push(entry);
    if (entry.type === "error" || entry.type === "warning") {
      console.log(`[console:${entry.type}] ${entry.text.slice(0, 300)}`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push({ message: err.message, stack: err.stack });
    console.log(`[pageerror] ${err.message}`);
  });
  page.on("requestfailed", (req) => {
    requestFails.push({ url: req.url(), error: req.failure()?.errorText ?? "unknown" });
  });

  const started = Date.now();
  console.log(`[smoke] goto ${url}`);
  const gotoResult = await page
    .goto(url, { waitUntil: "commit", timeout: 90_000 })
    .then((r) => ({ ok: true, status: r?.status() }))
    .catch((error) => ({ ok: false, error: String(error) }));
  console.log(`[smoke] goto result`, gotoResult);

  // Poll for engine or boot end for up to 30s
  let snapshot = null;
  for (let i = 0; i < 60; i++) {
    try {
      snapshot = await page.evaluate(() => {
        const boot = document.getElementById("boot-screen");
        const welcome = document.getElementById("welcome-screen");
        const status = document.getElementById("status");
        const shell = document.querySelector(".app-shell");
        const canvas = document.getElementById("scene");
        const engine = window.__BLACK_FLAG_DUNGEON_ENGINE__;
        const diag = window.__THREE_GAME_DIAGNOSTICS__;
        let rendererInfo = null;
        try {
          rendererInfo = diag?.getRenderer?.() ?? null;
        } catch (e) {
          rendererInfo = { error: String(e) };
        }
        return {
          bodyClasses: [...document.body.classList],
          bootHidden: boot?.hidden ?? null,
          bootText: (boot?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 200),
          welcomeHidden: welcome?.hidden ?? null,
          status: status?.textContent?.trim() ?? null,
          rendererReady: shell?.dataset?.rendererReady ?? null,
          engineReady: engine?.ready ?? null,
          canvas: canvas
            ? {
                width: canvas.width,
                height: canvas.height,
                clientW: canvas.clientWidth,
                clientH: canvas.clientHeight,
              }
            : null,
          rendererInfo,
          scripts: [...document.scripts]
            .map((s) => s.src)
            .filter(Boolean)
            .slice(0, 12),
        };
      });
    } catch (error) {
      console.log(`[smoke] evaluate failed @${i}: ${error}`);
      await page.waitForTimeout(500);
      continue;
    }

    if (i % 4 === 0) {
      console.log(
        `[smoke] t=${Date.now() - started}ms ready=${snapshot?.rendererReady} engine=${snapshot?.engineReady} bootHidden=${snapshot?.bootHidden} status=${snapshot?.status}`,
      );
    }

    if (
      snapshot?.engineReady === true ||
      snapshot?.rendererReady === "true" ||
      snapshot?.rendererReady === "error"
    ) {
      break;
    }
    if (snapshot?.bootHidden === true && Date.now() - started > 5_000) break;
    await page.waitForTimeout(500);
  }

  // Measure frame cost while on welcome (rAF still runs)
  let frameStats = null;
  try {
    frameStats = await page.evaluate(async () => {
      const samples = [];
      let last = performance.now();
      await new Promise((resolve) => {
        let n = 0;
        function tick(now) {
          samples.push(now - last);
          last = now;
          n += 1;
          if (n >= 45) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      return {
        count: samples.length,
        avgMs: avg,
        maxMs: Math.max(...samples),
        p95Ms: samples.slice().sort((a, b) => a - b)[Math.floor(samples.length * 0.95)],
      };
    });
    console.log(`[smoke] frameStats`, frameStats);
  } catch (error) {
    frameStats = { error: String(error) };
    console.log(`[smoke] frameStats failed`, error);
  }

  let playStats;
  try {
    await verifySimulation(page);
    await page.locator("#welcome-new").click({ timeout: 2_000 });
    const dialog = page.locator("#player-name-dialog[open]");
    await verifySimulation(page);
    await dialog.locator("#welcome-profile-name").fill("FirefoxQA");
    await verifySimulation(page);
    await dialog.locator("#welcome-profile-submit").click();
    await dialog.waitFor({ state: "hidden" });
    const map = page.locator(
      '#welcome-biome-picker .biome-picker-option[data-biome-id="ancient"][aria-disabled="false"]',
    );
    await verifySimulation(page);
    await map.click({ timeout: 3_000 });
    await page.waitForFunction(
      () => {
        const shell = document.querySelector(".app-shell");
        return (
          document.body.dataset.biomeId === "ancient" &&
          document.getElementById("welcome-screen")?.hidden === true &&
          shell?.dataset.engineMode === "play" &&
          shell.dataset.rendererReady === "true" &&
          window.__BLACK_FLAG_DUNGEON_ENGINE__?.ready === true
        );
      },
      undefined,
      { timeout: 20_000 },
    );
    await verifySimulation(page);
    playStats = await page.evaluate(async () => {
      const samples = [];
      let last = performance.now();
      await new Promise((resolve) => {
        let n = 0;
        function tick(now) {
          samples.push(now - last);
          last = now;
          n += 1;
          if (n >= 60) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      const diag = window.__THREE_GAME_DIAGNOSTICS__;
      const engine = window.__BLACK_FLAG_DUNGEON_ENGINE__;
      return {
        avgMs: avg,
        maxMs: Math.max(...samples),
        p95Ms: samples.slice().sort((a, b) => a - b)[Math.floor(samples.length * 0.95)],
        rendererReady: document.querySelector(".app-shell")?.dataset?.rendererReady ?? null,
        engineReady: engine?.ready ?? null,
        status: document.getElementById("status")?.textContent?.trim() ?? null,
        renderer: diag?.getRenderer?.() ?? null,
      };
    });
    console.log(`[smoke] playStats`, playStats);
  } catch (error) {
    process.exitCode = 1;
    playStats = { error: String(error) };
    console.log(`[smoke] play path failed`, error);
  }

  const screenshotPath = path.join(outDir, "shot.png");
  await page
    .screenshot({ path: screenshotPath, fullPage: false })
    .catch((e) => console.log("shot fail", e));

  const report = {
    engineName,
    url,
    elapsedMs: Date.now() - started,
    gotoResult,
    snapshot,
    frameStats,
    playStats,
    pageErrors,
    requestFails: requestFails.slice(0, 30),
    consoleErrors: logs.filter((l) => l.type === "error"),
    consoleWarnings: logs.filter((l) => l.type === "warning").slice(0, 30),
    screenshotPath,
  };

  const reportPath = path.join(outDir, "report.json");
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log(`[smoke] wrote ${reportPath}`);
  console.log(JSON.stringify(report, null, 2));
} finally {
  await close();
}
