import { realpath, rm } from "node:fs/promises";
import { resolve } from "node:path";

const projectRoot = await realpath(resolve(import.meta.dirname, ".."));
const generatedPaths = [
  "dist",
  "coverage",
  "playwright-report",
  "test-results",
  ".scratch/build/code",
  ".scratch/build/play",
  ".code-review-graph",
  ".wrangler/tmp",
];

function projectPath(relativePath) {
  const target = resolve(projectRoot, relativePath);
  if (!target.startsWith(`${projectRoot}\\`) && !target.startsWith(`${projectRoot}/`)) {
    throw new Error(`Refusing to clean outside the project: ${target}`);
  }
  return target;
}

for (const relativePath of generatedPaths) {
  const target = projectPath(relativePath);
  const canonical = await realpath(target).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (canonical === null) continue;
  if (canonical !== target) {
    throw new Error(`Refusing to clean redirected path: ${target} -> ${canonical}`);
  }
  await rm(target, { force: true, recursive: true });
  console.log(`removed ${relativePath}`);
}
