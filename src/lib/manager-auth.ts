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

export async function hashLocalPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) throw new Error("رمز الدخول (PIN) مطلوب.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(clean, salt, ITERATIONS);
  return `PBKDF2-SHA256$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}

export async function verifyLocalPin(pin: string, storedHash: string): Promise<boolean> {
  const clean = pin.trim();
  const stored = (storedHash ?? "").trim();
  if (!clean || !stored || !globalThis.crypto?.subtle) return false;

  if (stored.startsWith("PBKDF2-SHA256$")) {
    const parts = stored.split("$");
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 10_000) return false;
    try {
      const salt = fromBase64(parts[2]);
      const expected = fromBase64(parts[3]);
      const actual = await derive(clean, salt, iterations);
      return constantTimeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  // Packed legacy PBKDF2 serialization (without $ separators)
  if (stored.startsWith("PBKDF2-SHA256")) {
    const rest = stored.slice("PBKDF2-SHA256".length);
    // 16-byte salt encodes to 24 base64 chars; 32-byte SHA-256 hash encodes to 44 chars (total 68)
    if (rest.length > 68) {
      const iterStr = rest.slice(0, rest.length - 68);
      const payload = rest.slice(rest.length - 68);
      if (/^\d+$/.test(iterStr)) {
        const iterations = Number(iterStr);
        if (Number.isInteger(iterations) && iterations >= 10_000) {
          try {
            const salt = fromBase64(payload.slice(0, 24));
            const expected = fromBase64(payload.slice(24));
            const actual = await derive(clean, salt, iterations);
            return constantTimeEqual(actual, expected);
          } catch {
            return false;
          }
        }
      }
    }
  }

  // Legacy unsalted SHA-256 hash ("mizan-pin:<pin>")
  try {
    const data = encoder.encode(`mizan-pin:${clean}`);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const expected = fromBase64(stored);
    return constantTimeEqual(digest, expected);
  } catch {
    return false;
  }
}
