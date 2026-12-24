import { readManagerCredential, saveManagerCredential, type ManagerCredential } from "@/lib/local-store";

const ITERATIONS = 310_000;
const encoder = new TextEncoder();
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) throw new Error("التشفير الآمن غير مدعوم في هذا المتصفح.");
  const passwordBytes = encoder.encode(password);
  const passwordBuffer = passwordBytes.buffer.slice(passwordBytes.byteOffset, passwordBytes.byteOffset + passwordBytes.byteLength) as ArrayBuffer;
  const saltBytes = new Uint8Array(salt);
  const saltBuffer = saltBytes.buffer.slice(saltBytes.byteOffset, saltBytes.byteOffset + saltBytes.byteLength) as ArrayBuffer;
  const key = await crypto.subtle.importKey("raw", passwordBuffer, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBuffer, iterations }, key, 256));
}

export async function managerPasswordConfigured(): Promise<boolean> {
  return (await readManagerCredential()) !== null;
}

export async function configureManagerPassword(password: string, confirmation: string): Promise<void> {
  if (password.length < 10) throw new Error("كلمة مرور المدير يجب ألا تقل عن 10 أحرف.");
  if (password !== confirmation) throw new Error("كلمتا المرور غير متطابقتين.");
  const existing = await readManagerCredential();
  if (existing) throw new Error("تم إعداد كلمة مرور المدير مسبقاً. لا يمكن استبدالها من شاشة الإعداد الأولي.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  const credential: ManagerCredential = {
    algorithm: "PBKDF2-SHA256", iterations: ITERATIONS,
    salt: toBase64(salt), hash: toBase64(hash), createdAt: new Date().toISOString(),
  };
  await saveManagerCredential(credential);
}

export async function verifyManagerPassword(password: string): Promise<boolean> {
  const credential = await readManagerCredential();
  if (!credential || credential.algorithm !== "PBKDF2-SHA256" ||
      !Number.isInteger(credential.iterations) || credential.iterations < 100_000) return false;
  const actual = await derive(password, fromBase64(credential.salt), credential.iterations);
  const expected = fromBase64(credential.hash);
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
  return mismatch === 0;
}

export async function rotateManagerPassword(currentPassword: string, newPassword: string, confirmation: string): Promise<void> {
  if (!(await verifyManagerPassword(currentPassword))) throw new Error("كلمة مرور المدير الحالية غير صحيحة.");
  if (newPassword.length < 10) throw new Error("كلمة المرور الجديدة يجب ألا تقل عن 10 أحرف.");
  if (newPassword !== confirmation) throw new Error("كلمتا المرور الجديدتان غير متطابقتين.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(newPassword, salt, ITERATIONS);
  const credential: ManagerCredential = {
    algorithm: "PBKDF2-SHA256", iterations: ITERATIONS,
    salt: toBase64(salt), hash: toBase64(hash), createdAt: new Date().toISOString(),
  };
  await saveManagerCredential(credential);
}

function constantTimeEqual(actual: Uint8Array, expected: Uint8Array): boolean {
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
  return mismatch === 0;
}

export async function hashLocalPin(pin: string): Promise<string> {
  if (!/^\d{4,8}$/.test(pin)) throw new Error("رمز PIN يجب أن يتكون من 4 إلى 8 أرقام.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, ITERATIONS);
  return ["PBKDF2-SHA256", String(ITERATIONS), toBase64(salt), toBase64(hash)].join("$");
}

/** Verifies current PBKDF2 PIN hashes and safely migrates compatibility with legacy SHA-256 hashes. */
export async function verifyLocalPin(pin: string, storedHash: string): Promise<boolean> {
  if (!/^\d{4,8}$/.test(pin) || !storedHash) return false;
  try {
    if (storedHash.startsWith("PBKDF2-SHA256$")) {
      const [algorithm, iterationText, saltText, hashText] = storedHash.split("$");
      const iterations = Number(iterationText);
      if (algorithm !== "PBKDF2-SHA256" || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 || !saltText || !hashText) return false;
      const actual = await derive(pin, fromBase64(saltText), iterations);
      return constantTimeEqual(actual, fromBase64(hashText));
    }
    // Compatibility with the first rollout, which omitted separators between the PBKDF2 fields.
    if (storedHash.startsWith("PBKDF2-SHA256") && !storedHash.includes("$")) {
      const packed = storedHash.slice("PBKDF2-SHA256".length);
      const iterations = Number(packed.slice(0, 6));
      const saltText = packed.slice(6, 30);
      const hashText = packed.slice(30);
      if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 || !saltText || !hashText) return false;
      const actual = await derive(pin, fromBase64(saltText), iterations);
      return constantTimeEqual(actual, fromBase64(hashText));
    }
    // Legacy hashes used a fixed prefix and remain verifiable for a one-time migration.
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`mizan-pin:${pin}`));
    return constantTimeEqual(new Uint8Array(digest), fromBase64(storedHash));
  } catch {
    return false;
  }
}

