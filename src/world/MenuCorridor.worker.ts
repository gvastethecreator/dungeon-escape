import type { BiomeId } from "../systems/BiomeIdentity";
import type { CorridorFrame, CorridorReport } from "./MenuCorridor";
import type { createCorridorScene } from "./MenuCorridorScene";

type Command =
  | { surface: OffscreenCanvas; frame: CorridorFrame; webgpu: boolean }
  | { width: number; height: number; reduced: boolean }
  | { id: BiomeId; revision: number; hidden: boolean }
  | { speed: number; arrival: boolean; motion: number }
  | { parked: boolean }
  | { dt: number };

let scene: Awaited<ReturnType<typeof createCorridorScene>> | undefined;
let report: CorridorReport;
let width = 1,
  height = 1,
  reduced = false,
  arrival = false,
  motion = 0,
  speed = 0;
let target: BiomeId;
let revision = 0;
let last = 0;
let sent = -1;

function draw(dt: number) {
  if (!scene) return;
  const { frame } = report;
  const oldSpeed = frame.speed;
  const oldArch = frame.archZ;
  scene.advance(dt, speed, arrival, reduced, motion);
  // Only the travelled distance changes on a steady run.
  if (
    sent === revision &&
    report.passed &&
    report.clear === scene.centreClear &&
    oldSpeed === frame.speed &&
    Object.is(oldArch, frame.archZ)
  ) {
    self.postMessage(frame.position.z);
    return;
  }
  sent = revision;
  report.revision = revision;
  report.clear = scene.centreClear;
  report.failed = scene.failed === target;
  report.passed = report.failed || scene.settled(target);
  self.postMessage(report);
}

let parked = false;
let scheduled = false;

function schedule() {
  if (scheduled || !scene || parked) return;
  scheduled = true;
  requestAnimationFrame(tick);
}

function tick(time: number) {
  scheduled = false;
  if (parked) return;
  draw(Math.max(0, Math.min(0.08, (time - last) * 0.001)));
  last = time;
  schedule();
}

// Own the presentation clock here. The host can be busy parsing the level or
// uploading its textures for several frames without stopping the passage.
self.onmessage = ({ data }: MessageEvent<Command>) => {
  if ("surface" in data) {
    const { frame, surface, webgpu } = data;
    target = frame.biome;
    report = { frame, clear: true, revision, passed: false, failed: false };
    void import("./MenuCorridorScene")
      .then(({ createCorridorScene }) => createCorridorScene(surface, frame, webgpu))
      .then((ready) => {
        scene = ready;
        scene.resize(width, height);
        scene.select(target);
        last = performance.now();
        schedule();
      })
      .catch((error) => {
        setTimeout(() => {
          throw error;
        }, 0);
      });
  } else if ("parked" in data) {
    parked = data.parked;
    if (!parked) {
      last = performance.now();
      schedule();
    }
  } else if ("id" in data) {
    target = data.id;
    revision = data.revision;
    scene?.select(target, data.hidden);
  } else if ("width" in data) {
    width = data.width;
    height = data.height;
    reduced = data.reduced;
    scene?.resize(width, height);
  } else if ("speed" in data) {
    speed = data.speed;
    arrival = data.arrival;
    motion = data.motion;
  } else draw(data.dt);
};
