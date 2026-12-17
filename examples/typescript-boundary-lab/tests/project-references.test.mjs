import assert from "node:assert/strict";
import { rm, readFile, access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const labRoot = fileURLToPath(new URL("../project-references/", import.meta.url));
const compiler = fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url));

function runTsc(args) {
  return spawnSync(process.execPath, [compiler, ...args], {
    cwd: labRoot,
    encoding: "utf8",
    windowsHide: true,
  });
}

test("project references require build mode, emit declarations, and run in dependency order", async () => {
  await rm(new URL("../project-references/.build", import.meta.url), { recursive: true, force: true });
  await rm(new URL("../project-references/.cache", import.meta.url), { recursive: true, force: true });

  const leafBeforeBuild = runTsc(["-p", "apps/worker/tsconfig.json", "--pretty", "false"]);
  const leafOutput = `${leafBeforeBuild.stdout}${leafBeforeBuild.stderr}`;
  assert.notEqual(leafBeforeBuild.status, 0, leafOutput);
  assert.match(leafOutput, /error TS6305:/);
  assert.match(leafOutput, /packages[\\/]contracts/);

  const build = runTsc(["-b", "tsconfig.json", "--pretty", "false", "--verbose"]);
  assert.equal(build.status, 0, `${build.stdout}${build.stderr}`);
  assert.match(build.stdout, /packages[\\/]contracts[\\/]tsconfig\.json/);
  assert.match(build.stdout, /apps[\\/]worker[\\/]tsconfig\.json/);

  const contractDeclaration = new URL("../project-references/.build/packages/contracts/src/index.d.ts", import.meta.url);
  const workerDeclaration = new URL("../project-references/.build/apps/worker/src/main.d.ts", import.meta.url);
  const contractMap = new URL("../project-references/.build/packages/contracts/src/index.d.ts.map", import.meta.url);
  await Promise.all([access(contractDeclaration), access(workerDeclaration), access(contractMap)]);
  const workerTypes = await readFile(workerDeclaration, "utf8");
  assert.match(workerTypes, /packages\/contracts\/src\/index\.js/);

  const runtime = spawnSync(process.execPath, [".build/apps/worker/src/main.js"], {
    cwd: labRoot,
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(runtime.status, 0, `${runtime.stdout}${runtime.stderr}`);
  assert.equal(runtime.stdout, "W-42:queued\n");

  const noOpBuild = runTsc(["-b", "tsconfig.json", "--pretty", "false", "--verbose"]);
  assert.equal(noOpBuild.status, 0, `${noOpBuild.stdout}${noOpBuild.stderr}`);
  assert.match(noOpBuild.stdout, /up to date/i);
});
