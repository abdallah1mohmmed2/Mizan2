import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const host = "127.0.0.1";
const port = 4173;
const baseUrl = `http://${host}:${port}`;
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", String(port)],
  { cwd: process.cwd(), env: { ...process.env, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"] },
);
let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Production server exited early.\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) { ready = true; break; }
    } catch { /* server is still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.equal(ready, true, `Production server did not become ready.\n${serverOutput}`);

  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), {
    ok: true,
    mode: "local-first",
    storage: "browser-indexeddb",
  });

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, locale: "ar" });
  const page = await context.newPage();
  const pageErrors = [];
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.locator('html[lang="ar"][dir="rtl"]').waitFor();
  await page.getByRole("heading", { name: "لوحة التحكم المالية" }).waitFor();

  // Verify invoice modal opens and closes without a client-side runtime error.
  await page.getByRole("button", { name: /فاتورة بيع/ }).click();
  await page.getByRole("heading", { name: "فاتورة بيع جديدة" }).waitFor();
  await page.getByRole("button", { name: "إلغاء", exact: true }).click();

  // Post a balanced journal entry, then reload and verify IndexedDB persistence.
  const description = "اختبار متصفح آلي – قيد يومية";
  await page.getByRole("button", { name: /قيد يومية/ }).click();
  await page.getByRole("heading", { name: "قيد يومية جديد" }).waitFor();
  await page.locator('input[placeholder*="مثال: تسوية"]').fill(description);
  const accountSelects = page.locator('select[aria-label="الحساب"]');
  await accountSelects.nth(0).selectOption("1101");
  await accountSelects.nth(1).selectOption("4101");
  await page.locator('input[aria-label="مدين"]').nth(0).fill("5000");
  await page.locator('input[aria-label="دائن"]').nth(1).fill("5000");
  const postButton = page.getByRole("button", { name: "ترحيل القيد", exact: true });
  await postButton.waitFor();
  assert.equal(await postButton.isEnabled(), true, "Balanced journal entry should be postable.");
  await postButton.click();
  await page.getByText(description, { exact: true }).waitFor();
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "لوحة التحكم المالية" }).waitFor();
  await page.getByText(description, { exact: true }).waitFor();

  // Verify the small-screen quick-action sheet and journal modal.
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  mobile.setDefaultTimeout(15000);
  mobile.on("pageerror", (error) => pageErrors.push(error.message));
  await mobile.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await mobile.getByRole("heading", { name: "لوحة التحكم المالية" }).waitFor();
  await mobile.getByRole("button", { name: "عملية جديدة" }).click();
  await mobile.getByRole("heading", { name: "عملية جديدة" }).waitFor();
  await mobile.getByRole("button", { name: /قيد يومية/ }).last().click();
  await mobile.getByRole("heading", { name: "قيد يومية جديد" }).waitFor();

  assert.deepEqual(pageErrors, [], `Browser runtime errors detected: ${pageErrors.join(" | ")}`);
  await context.close();
  console.log("Browser smoke passed: RTL dashboard, invoice modal, balanced journal posting, IndexedDB persistence after reload, and mobile quick actions.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
