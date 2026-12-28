import { spawnSync } from "node:child_process";

const target = process.argv[2] === "windows" ? "windows" : "android";
console.log(`Building static offline bundle for target=${target}...`);

const result = spawnSync("npx", ["next", "build"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    BUILD_TARGET: target,
    NODE_ENV: "production",
  },
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
console.log(`Static export ready in out/ for ${target}.`);
