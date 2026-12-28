import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { resolveStaticFile, startLocalServer } = require("../electron/static-server.cjs");

const root = process.cwd();

test("Android and Windows packaging files and brand icon exist", () => {
  const required = [
    "capacitor.config.ts",
    "scripts/build-static.mjs",
    "scripts/prepare-android.mjs",
    "scripts/build-windows.mjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/static-server.cjs",
    "electron-builder.yml",
    "public/pwa-512x512.png",
    ".github/workflows/android-apk.yml",
    ".github/workflows/windows-exe.yml",
    "docs/build-android-windows.md",
  ];
  for (const rel of required) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `Missing packaging file: ${rel}`);
  }
  const iconStat = fs.statSync(path.join(root, "public", "pwa-512x512.png"));
  assert.ok(iconStat.size > 1024, "Expected real PNG brand icon in public/pwa-512x512.png");
});

test("Electron static server serves exported routes, WASM MIME type, health check, and blocks path traversal", async () => {
  const outDir = path.join(root, "out");
  assert.equal(fs.existsSync(path.join(outDir, "index.html")), true, "Expected static export out/index.html");

  assert.equal(resolveStaticFile(outDir, "/../package.json"), null);
  assert.equal(resolveStaticFile(outDir, "/%2e%2e/package.json"), null);
  assert.equal(resolveStaticFile(outDir, "/index.html\0.png"), null);

  const { server, url } = await startLocalServer(outDir, 0);
  try {
    const home = await fetch(`${url}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-type") || "", /text\/html/);

    const agri = await fetch(`${url}/agri-ops`);
    assert.equal(agri.status, 200);
    assert.match(agri.headers.get("content-type") || "", /text\/html/);

    const stmt = await fetch(`${url}/parties/statement?id=C01`);
    assert.equal(stmt.status, 200);

    const wasm = await fetch(`${url}/sql-wasm.wasm`);
    assert.equal(wasm.status, 200);
    assert.equal(wasm.headers.get("content-type"), "application/wasm");

    const health = await fetch(`${url}/api/health`);
    assert.equal(health.status, 200);
    const body = await health.json();
    assert.equal(body.ok, true);
    assert.equal(body.mode, "local-first");

    const traversal = await fetch(`${url}/..%2fpackage.json`);
    assert.notEqual(traversal.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
