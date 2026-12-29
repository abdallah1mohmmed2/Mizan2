import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const target = process.argv[2] === "windows" ? "windows" : "android";
const agentRoute = path.join(root, "src", "app", "api", "ai", "agent");
const temporaryRoot = path.join(root, ".mizan-static-build");
const excludedAgentRoute = path.join(temporaryRoot, "ai-agent-route");
let agentRouteMoved = false;

console.log(`Building static offline bundle for target=${target}...`);

try {
  // Next.js static export cannot include a request-time POST route. The AI
  // endpoint is deployed separately as the Cloudflare Worker, so omit only
  // the Next.js server route while packaging Android/Windows offline clients.
  if ((target === "android" || target === "windows") && fs.existsSync(agentRoute)) {
    fs.mkdirSync(temporaryRoot, { recursive: true });
    if (fs.existsSync(excludedAgentRoute)) {
      fs.rmSync(excludedAgentRoute, { recursive: true, force: true });
    }
    fs.renameSync(agentRoute, excludedAgentRoute);
    agentRouteMoved = true;
  }

  const result = spawnSync("npx", ["next", "build"], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      BUILD_TARGET: target,
      NODE_ENV: "production",
    },
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  } else {
    console.log(`Static export ready in out/ for ${target}.`);
  }
} finally {
  // Always restore the source route, including when Next.js exits with an error.
  if (agentRouteMoved && fs.existsSync(excludedAgentRoute)) {
    fs.mkdirSync(path.dirname(agentRoute), { recursive: true });
    fs.renameSync(excludedAgentRoute, agentRoute);
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
    console.log("Restored the server-only AI route after static packaging.");
  }
}
