import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox } from "playwright";

const desktopCheck = fileURLToPath(new URL("./private_browser.py", import.meta.url));
const simulation = fileURLToPath(new URL("./no-cursor-lock.mjs", import.meta.url));

function verifyDesktop(...args) {
  if (process.platform !== "win32") return;
  if (process.env.BROWSER_USE_IN_TURN !== "1") {
    throw new Error(
      "Private desktop required. Run through browser-use/scripts/private-desktop.py.",
    );
  }
  execFileSync("python.exe", ["-I", "-B", desktopCheck, ...args], {
    stdio: "inherit",
    windowsHide: true,
    timeout: 10000,
  });
}

verifyDesktop();

// Playwright evaluates with userGesture enabled. On Chromium that would
// unlock autoplay before the smoke test dispatches its first input.
export class SimulationError extends Error {}

const guardSessions = new WeakMap();
export async function verifySimulation(page) {
  const context = page.context();
  if (context.browser()?.browserType().name() === "firefox") {
    if (await page.evaluate(() => window.__cursorLockIsFake === true)) return;
  } else {
    let session = guardSessions.get(page);
    if (!session) {
      session = await context.newCDPSession(page);
      guardSessions.set(page, session);
    }
    const check = await send(session, "Runtime.evaluate", {
      expression: "window.__cursorLockIsFake === true",
      returnByValue: true,
      userGesture: false,
    });
    if (!check.exceptionDetails && check.result?.value === true) return;
  }
  throw new SimulationError("Missing pointer lock simulation. Stop before input.");
}

export async function navigate(page, url, timeout = 30_000) {
  await page.goto(url, { waitUntil: "commit", timeout });
  await verifySimulation(page);
  console.error("Verified pointer lock simulation", new URL(url).pathname);
}

// launchServer exposes the child PID and exit status for both engines. Only
// connect to this process's own Playwright endpoint, never a Chrome debug port.
async function launch(engine, { headless = true, timeout, firefoxUserPrefs }) {
  const isFirefox = engine === "firefox";
  const launcher = isFirefox ? firefox : chromium;
  if (!isFirefox && !headless) throw new Error("Chromium requires Playwright Headless Shell.");
  const server = await launcher.launchServer({
    host: "127.0.0.1",
    headless,
    timeout,
    ...(isFirefox
      ? {
          firefoxUserPrefs: {
            ...firefoxUserPrefs,
            "media.volume_scale": "0.0",
            "full-screen-api.pointer-lock.enabled": false,
            "full-screen-api.enabled": false,
          },
        }
      : { args: ["--enable-gpu", "--mute-audio"] }),
  });
  try {
    const child = server.process();
    if (process.platform === "win32") {
      const expected = isFirefox ? "firefox.exe" : "chrome-headless-shell.exe";
      if (!child.pid || basename(child.spawnfile).toLowerCase() !== expected)
        throw new Error("Unexpected Playwright browser process.");
      verifyDesktop(String(child.pid), child.spawnfile);
    }
    const browser = await launcher.connect(server.wsEndpoint(), { timeout: 10_000 });
    return { browser, server, child };
  } catch (error) {
    await server.close();
    throw error;
  }
}

// A batch can hold the shell open across multiple captures. Each page has
// its own storage and preload, and the outer owner always closes the process.
let shell;
export async function openBrowser(engine = "chromium", options = {}) {
  if (engine === "chromium" && shell) return { ...shell, close: async () => {} };
  const run = await launch(engine, options);
  if (engine === "chromium") shell = run;
  return {
    ...run,
    async close() {
      if (shell === run) shell = undefined;
      try {
        await run.browser.close();
      } finally {
        await run.server.close();
      }
    },
  };
}

// Each G0 worker connects only to the Playwright server owned by its parent.
// Verify the actual browser before opening a context, just as on direct launch.
async function connectToProfileShell({ endpoint, pid, executable }) {
  const url = new URL(endpoint);
  if (url.protocol !== "ws:" || url.hostname !== "127.0.0.1" || !Number.isSafeInteger(pid))
    throw new Error("Invalid G0 browser endpoint or PID.");
  const browser = await chromium.connect(endpoint, { timeout: 10_000 });
  try {
    const session = await browser.newBrowserCDPSession();
    const { processInfo } = await send(session, "SystemInfo.getProcessInfo");
    await session.detach();
    if (processInfo.find((entry) => entry.type === "browser")?.id !== pid)
      throw new Error("Unexpected G0 browser PID.");
    if (
      process.platform === "win32" &&
      basename(executable).toLowerCase() !== "chrome-headless-shell.exe"
    )
      throw new Error("G0 requires Playwright Headless Shell.");
    verifyDesktop(String(pid), executable);
    // On a connected browser, close disconnects only this worker.
    return { browser, child: null, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export async function openPage(
  viewport = { width: 1280, height: 720 },
  engine = "chromium",
  options = {},
) {
  const run = options.sharedShell
    ? await connectToProfileShell(options.sharedShell)
    : await openBrowser(engine, options);
  let context;
  async function close() {
    try {
      await context?.close();
    } finally {
      await run.close();
    }
  }
  try {
    context = await run.browser.newContext({ viewport, deviceScaleFactor: 1 });
    await context.addInitScript({ path: simulation });
    const page = await context.newPage();
    return { page, context, child: run.child, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function send(session, method, params = {}, timeout = 30_000, error) {
  let timer;
  try {
    return await Promise.race([
      session.send(method, params),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(error?.() ?? new Error(`CDP timeout: ${method}`)), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
