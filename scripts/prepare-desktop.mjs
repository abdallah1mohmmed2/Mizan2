import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const standalone = ".next/standalone";
const staticDir = ".next/static";
const publicDir = "public";

if (!existsSync(`${standalone}/server.js`)) {
  throw new Error("Next.js standalone server was not generated. Check output: standalone in next.config.ts.");
}
if (!existsSync(staticDir)) {
  throw new Error("Next.js static assets directory is missing.");
}

mkdirSync(`${standalone}/.next`, { recursive: true });
cpSync(staticDir, `${standalone}/.next/static`, { recursive: true });
if (existsSync(publicDir)) {
  cpSync(publicDir, `${standalone}/public`, { recursive: true });
}
console.log("Desktop runtime prepared in .next/standalone.");
