import { openPage, navigate, send, verifySimulation } from "./require-private-browser.mjs";
import { CAMPAIGN_ORDER } from "../src/systems/BiomeIdentity.ts";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:24211";
const outputDirectory = resolve(".scratch/proof/mobile-ui-smoke");
const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
];
await mkdir(outputDirectory, { recursive: true });

function sleep(milliseconds) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds));
}

async function evaluate(socket, expression) {
  const response = await send(socket, "Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response.exceptionDetails)
    throw new Error(response.exceptionDetails.text ?? "Evaluation failed");
  return response.result?.value;
}

async function waitFor(socket, expression, timeoutMilliseconds = 90_000) {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    if (await evaluate(socket, expression)) return;
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${expression}`);
}

async function setViewport(socket, viewport) {
  await send(socket, "Emulation.setDeviceMetricsOverride", {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.name === "mobile",
  });
}

async function screenshot(socket, name) {
  const shot = await send(socket, "Page.captureScreenshot", { format: "png" });
  await writeFile(resolve(outputDirectory, name), Buffer.from(shot.data, "base64"));
}

const inspectWelcomeExpression = `(() => {
  const visible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
  };
  const unlabeled = [...document.querySelectorAll('button, a[href], input, select')]
    .filter(visible)
    .filter((element) => !(
      element.getAttribute('aria-label') ||
      element.getAttribute('title') ||
      element.textContent?.trim() ||
      (element instanceof HTMLInputElement ? element.placeholder : '')
    ))
    .map((element) => element.id || element.className || element.tagName);
  const actions = ['welcome-new', 'welcome-profile-edit'].map((id) => {
    const element = document.getElementById(id);
    const rect = element?.getBoundingClientRect();
    return { id, visible: Boolean(element && visible(element)), width: rect?.width ?? 0, height: rect?.height ?? 0 };
  });
  return { overflowX: document.documentElement.scrollWidth - innerWidth, unlabeled, actions };
})()`;

const inspectPickerExpression = `(() => {
  const maps = new Set();
  for (let i = 0; i < ${CAMPAIGN_ORDER.length}; i++) {
    const id = document.querySelector('.biome-picker-option')?.dataset.biomeId;
    if (id) maps.add(id);
    document.querySelector('.map-arrow[data-step="1"]')?.click();
  }
  return {
    maps: maps.size,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    arrows: document.querySelectorAll('.map-arrow:enabled').length,
    options: [...document.querySelectorAll('.biome-picker-option[data-biome-id]')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }).length,
  };
})()`;

const report = { baseUrl, startedAt: new Date().toISOString(), viewports: [], errors: [] };
const { page, context, close } = await openPage();
try {
  const socket = await context.newCDPSession(page);
  await send(socket, "Page.enable");
  await send(socket, "Runtime.enable");
  await send(socket, "Page.addScriptToEvaluateOnNewDocument", {
    source: `localStorage.setItem('blackflag.dungeon.player.v1', ${JSON.stringify(
      JSON.stringify({
        version: 1,
        name: "mobile-smoke",
        avatarIndex: 0,
        hasCompletedRun: true,
        highestUnlockedRank: CAMPAIGN_ORDER.length - 1,
        unlockedBiomes: CAMPAIGN_ORDER,
        clears: { ancient: 1 },
        updatedAt: Date.now(),
      }),
    )});`,
  });
  await setViewport(socket, viewports[0]);
  console.log(`[mobile-smoke] navigate ${baseUrl}`);
  await navigate(page, `${baseUrl}/?_mobileSmoke=${Date.now()}`);
  await waitFor(
    socket,
    `document.querySelector('#boot-screen')?.hidden && Boolean(document.querySelector('#welcome-screen:not([hidden])'))`,
  );

  for (const viewport of viewports) {
    await setViewport(socket, viewport);
    await sleep(200);
    const welcome = await evaluate(socket, inspectWelcomeExpression);
    await screenshot(socket, `${viewport.name}-welcome.png`);
    report.viewports.push({ viewport, welcome, picker: null });
  }

  await verifySimulation(page);
  await evaluate(socket, `document.getElementById('welcome-new')?.click()`);
  await waitFor(
    socket,
    `Boolean(document.querySelector('#welcome-biome-picker:not([hidden])'))`,
    10_000,
  );
  for (const entry of report.viewports) {
    await setViewport(socket, entry.viewport);
    await sleep(200);
    await verifySimulation(page);
    entry.picker = await evaluate(socket, inspectPickerExpression);
    await sleep(850);
    await screenshot(socket, `${entry.viewport.name}-biomes.png`);
  }
} catch (error) {
  report.errors.push(error instanceof Error ? error.message : String(error));
} finally {
  await close();
}

report.finishedAt = new Date().toISOString();
report.pass =
  report.errors.length === 0 &&
  report.viewports.length === viewports.length &&
  report.viewports.every(
    ({ welcome, picker }) =>
      welcome.overflowX <= 1 &&
      welcome.unlabeled.length === 0 &&
      welcome.actions.every((action) => action.visible && action.height >= 40) &&
      picker.overflowX <= 1 &&
      picker.arrows === 2 &&
      picker.maps === CAMPAIGN_ORDER.length &&
      picker.options === 1,
  );

await writeFile(resolve(outputDirectory, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.pass) process.exitCode = 1;
