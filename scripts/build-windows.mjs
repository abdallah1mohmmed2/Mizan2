import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const isWin = process.platform === "win32";
const ELECTRON_VERSION = "36.4.0";
const BUILDER_VERSION = "26.0.12";

function run(cmd, args, extraEnv = {}) {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: "inherit",
    shell: isWin,
    env: { ...process.env, ...extraEnv },
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

// 1. Build offline static bundle in out/
run("node", ["scripts/build-static.mjs", "windows"]);

// 2. Ensure Electron + electron-builder are installed locally (kept --no-save so web install stays lightweight)
const hasElectron = fs.existsSync(path.join(root, "node_modules", "electron"));
const hasBuilder = fs.existsSync(path.join(root, "node_modules", "electron-builder"));
if (!hasElectron || !hasBuilder) {
  console.log("Installing Electron & electron-builder temporarily (--no-save)...");
  run("npm", [
    "install",
    "--no-save",
    "--no-audit",
    "--no-fund",
    `electron@${ELECTRON_VERSION}`,
    `electron-builder@${BUILDER_VERSION}`,
  ]);
}

// 3. Package Windows NSIS installer + Portable executable
run("npx", ["electron-builder", "--win", "--x64", "--config", "electron-builder.yml", "--publish", "never"]);
console.log("Windows executables generated in release/.");
