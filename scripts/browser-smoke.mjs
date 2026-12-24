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

  // Quick actions moved into their own dashboard tab in the redesigned dashboard.
  await page.getByRole("tab", { name: "الأزرار السريعة" }).click();
  // Verify invoice modal opens and closes without a client-side runtime error.
  await page.getByRole("button", { name: /فاتورة بيع/ }).click();
  await page.getByRole("heading", { name: "فاتورة بيع جديدة" }).waitFor();
  await page.getByRole("button", { name: "إلغاء", exact: true }).click();

  // Post a balanced journal entry, then reload and verify IndexedDB persistence.
  const description = "اختبار متصفح آلي – قيد يومية";
  await page.getByRole("button", { name: /قيد مركب/ }).click();
  await page.getByRole("heading", { name: "قيد يومية جديد" }).waitFor();
  await page.locator('input[placeholder*="مثال: تسوية"]').fill(description);
  const accountInputs = page.locator('input[aria-label="الحساب"]');
  for (const [index, code] of [[0, "1101"], [1, "4101"]]) {
    const accountInput = accountInputs.nth(index);
    await accountInput.fill(code);
    await page.getByRole("button").filter({ hasText: code }).last().click();
  }
  await page.locator('input[aria-label="مدين"]').nth(0).fill("5000");
  await page.locator('input[aria-label="دائن"]').nth(1).fill("5000");
  const postButton = page.getByRole("button", { name: "ترحيل القيد", exact: true });
  await postButton.waitFor();
  assert.equal(await postButton.isEnabled(), true, "Balanced journal entry should be postable.");
  await postButton.click();
  await page.getByRole("tab", { name: "الإحصائيات" }).click();
  await page.locator("span:visible").filter({ hasText: description }).first().waitFor();
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "لوحة التحكم المالية" }).waitFor();
  await page.locator("span:visible").filter({ hasText: description }).first().waitFor();

  // Create a customer in the isolated browser profile; a fresh local-first database may start without parties.
  const customerName = `عميل اختبار آلي ${Date.now()}`;
  await page.goto(`${baseUrl}/parties`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "العملاء" }).waitFor();
  await page.getByRole("button", { name: "إضافة عميل جديد" }).click();
  await page.getByLabel("اسم الحساب *").fill(customerName);
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  await page.getByText(/تم إضافة عميل جديد/).waitFor();

  // Seed a supplier too so purchase smoke coverage is independent of demo records.
  const supplierName = `مورد اختبار آلي ${Date.now()}`;
  await page.getByRole("button", { name: "الموردون", exact: true }).click();
  await page.getByRole("button", { name: "إضافة مورد جديد" }).click();
  await page.getByLabel("اسم الحساب *").fill(supplierName);
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  await page.getByText(/تم إضافة مورد جديد/).waitFor();
  await page.waitForFunction((name) => new Promise((resolve) => {
    const request = indexedDB.open("mizan-smart-erp", 2);
    request.onerror = () => resolve(false);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction("app-state", "readonly").objectStore("app-state").get("primary");
      read.onsuccess = () => {
        const saved = read.result?.parties?.some((party) => party.name === name && party.kind === "supplier") ?? false;
        db.close();
        resolve(saved);
      };
      read.onerror = () => { db.close(); resolve(false); };
    };
  }), supplierName, { timeout: 10000 });

  // Create an item with an opening balance so this test does not depend on demo inventory.
  let itemCode = `E2E-${Date.now()}`;
  const itemName = `صنف اختبار آلي ${Date.now()}`;
  await page.goto(`${baseUrl}/items`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("اسم الصنف *").fill(itemName);
  await page.getByLabel(/التكلفة/).fill("10");
  await page.getByLabel(/سعر البيع/).fill("15");
  await page.getByRole("button", { name: /الرمز والقسم والصورة/ }).click();
  await page.getByLabel("رمز الصنف (تلقائي إذا ترك فارغاً)").fill(itemCode);
  await page.getByRole("button", { name: /رصيد افتتاحي وحد الطلب/ }).click();
  await page.getByRole("spinbutton", { name: "الرصيد الافتتاحي" }).fill("840");
  await page.getByRole("button", { name: "حفظ الصنف" }).click();
  await page.getByText(/تمت إضافة الصنف/).waitFor();
  // Ensure the item and its opening-stock journal are durable before the full page navigation.
  await page.waitForFunction((code) => new Promise((resolve) => {
    const request = indexedDB.open("mizan-smart-erp", 2);
    request.onerror = () => resolve(false);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction("app-state", "readonly").objectStore("app-state").get("primary");
      read.onsuccess = () => {
        const snapshot = read.result;
        const savedItem = snapshot?.items?.some((item) => item.code === code) ?? false;
        const savedOpening = snapshot?.entries?.some((entry) =>
          entry.status === "posted" &&
          entry.type === "opening" &&
          entry.document?.kind === "stockIn" &&
          entry.document.lines?.some((line) => line.itemCode === code && line.quantity === 840)
        ) ?? false;
        db.close();
        resolve(savedItem && savedOpening);
      };
      read.onerror = () => { db.close(); resolve(false); };
    };
  }), itemCode, { timeout: 10000 });

  // Exercise a real sales invoice and verify that it reduces the stock ledger.
  await page.goto(`${baseUrl}/sales`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "فواتير المبيعات" }).waitFor();
  const customerSelect = page.getByLabel("العميل");
  const customerValue = await customerSelect.locator("option").evaluateAll((options, name) =>
    options.find((option) => option.textContent?.includes(name))?.value ?? "", customerName
  );
  assert.ok(customerValue, "The newly created customer should appear in the invoice selector.");
  await customerSelect.selectOption(customerValue);
  const warehouseSelect = page.getByLabel("المستودع");
  const warehouseValue = await warehouseSelect.locator("option").evaluateAll((options) =>
    options.find((option) => option.value && !option.disabled)?.value ?? ""
  );
  assert.ok(warehouseValue, "A default active warehouse should be available.");
  await warehouseSelect.selectOption(warehouseValue);
  const salesItemSelect = page.locator("tbody select").first();
  const salesItemOptions = await salesItemSelect.locator("option").evaluateAll((options) =>
    options.map((option) => ({ value: option.value, text: option.textContent ?? "" }))
  );
  console.log("Sales item options:", salesItemOptions);
  const matchingSalesItem = salesItemOptions.find((option) => option.text.includes(itemName));
  assert.ok(matchingSalesItem?.value, `Created item not present in sales selector: ${JSON.stringify(salesItemOptions)}`);
  itemCode = matchingSalesItem.value;
  await salesItemSelect.selectOption(itemCode);
  await page.locator('tbody input[type="number"]').first().fill("1");
  await page.getByRole("button").filter({ hasText: /ترحيل/ }).last().click();
  await page.getByText(/تم حفظ الفاتورة .* بنجاح/).waitFor();
  console.log("Sales invoice page after posting:", (await page.locator("body").innerText()).slice(-1600));

  await page.goto(`${baseUrl}/inventory`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "المخزون والمستودعات" }).waitFor();
  const stockRowAfterSale = page.getByRole("row").filter({ hasText: itemCode });
  await stockRowAfterSale.waitFor();
  assert.match(await stockRowAfterSale.innerText(), /839/, "Sales invoice should decrease the item stock from 840 to 839.");

  // Exercise a purchase invoice and verify that it restores one unit.
  await page.goto(`${baseUrl}/purchases`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "فواتير المشتريات" }).waitFor();
  const supplierSelect = page.getByLabel("المورد");
  const supplierValue = await supplierSelect.locator("option").evaluateAll((options, name) =>
    options.find((option) => option.textContent?.includes(name))?.value ?? "", supplierName
  );
  assert.ok(supplierValue, "The newly created supplier should appear in the purchase selector.");
  await supplierSelect.selectOption(supplierValue);
  await page.getByLabel("المستودع").selectOption(warehouseValue);
  await page.locator("tbody select").first().selectOption(itemCode);
  await page.locator('tbody input[type="number"]').first().fill("1");
  await page.getByRole("button").filter({ hasText: /ترحيل/ }).last().click();
  await page.getByText(/تم حفظ الفاتورة .* بنجاح/).waitFor();
  // Wait for the purchase to reach the durable IndexedDB snapshot before a full navigation.
  await page.waitForFunction(() => new Promise((resolve) => {
    const request = indexedDB.open("mizan-smart-erp", 2);
    request.onerror = () => resolve(false);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("app-state", "readonly");
      const read = transaction.objectStore("app-state").get("primary");
      read.onsuccess = () => {
        const snapshot = read.result;
        const saved = snapshot?.entries?.some((entry) =>
          entry.status === "posted" &&
          entry.document?.kind === "purchase" &&
          entry.document.lines?.some((line) => line.itemCode === itemCode && line.quantity === 1)
        ) ?? false;
        db.close();
        resolve(saved);
      };
      read.onerror = () => { db.close(); resolve(false); };
    };
  }), itemCode, { timeout: 10000 });

  await page.goto(`${baseUrl}/inventory`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "المخزون والمستودعات" }).waitFor();
  const stockRowAfterPurchase = page.getByRole("row").filter({ hasText: itemCode });
  await stockRowAfterPurchase.waitFor();
  console.log("Inventory row after purchase:", await stockRowAfterPurchase.innerText());
  assert.match(await stockRowAfterPurchase.innerText(), /840/, "Purchase invoice should restore item stock to 840.");

  // Exercise a protected currency migration in this isolated browser profile.
  await page.goto(`${baseUrl}/company`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "ملف الشركة" }).waitFor();
  await page.getByRole("button", { name: "إنشاء معاينة الترحيل" }).click();
  await page.getByRole("heading", { name: "مراجعة ما قبل الاعتماد" }).waitFor();
  const managerPassword = "TestManager2026!";
  await page.getByLabel("كلمة مرور المدير").fill(managerPassword);
  await page.getByLabel("تأكيد كلمة المرور").fill(managerPassword);
  await page.getByRole("button", { name: "إعداد كلمة مرور المدير" }).click();
  await page.getByText(/تم إعداد كلمة مرور المدير على هذا الجهاز/).waitFor();
  await page.getByLabel(/أؤكد أنني راجعت سعر التحويل/).check();
  await page.getByLabel("أعد إدخال كلمة مرور المدير").fill(managerPassword);
  await page.getByRole("button", { name: "اعتماد الترحيل وحفظ النسخة الاحتياطية" }).click();
  await page.getByLabel("العملة الأساسية").waitFor();
  await page.waitForFunction(() => {
    const field = [...document.querySelectorAll("label")].find((label) => label.textContent?.includes("العملة الأساسية"));
    return field?.querySelector("select")?.value === "SAR";
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "ملف الشركة" }).waitFor();
  assert.equal(await page.getByLabel("العملة الأساسية").inputValue(), "SAR", "Approved currency migration should persist after reload.");

  // Verify the small-screen quick-action sheet and journal modal.
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  mobile.setDefaultTimeout(15000);
  mobile.on("pageerror", (error) => pageErrors.push(error.message));
  await mobile.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await mobile.getByRole("heading", { name: "لوحة التحكم المالية" }).waitFor();
  await mobile.getByRole("button", { name: "عملية جديدة" }).click();
  await mobile.getByRole("heading", { name: "عملية جديدة" }).waitFor();
  await mobile.getByRole("button", { name: /قيد مركب/ }).last().click();
  await mobile.getByRole("heading", { name: "قيد يومية جديد" }).waitFor();

  assert.deepEqual(pageErrors, [], `Browser runtime errors detected: ${pageErrors.join(" | ")}`);
  await context.close();
  console.log("Browser smoke passed: RTL dashboard, sale/purchase invoice posting, stock decrement/increment, balanced journal posting, IndexedDB persistence, protected currency migration, and mobile quick actions.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
