import type { EncryptedEnvelope } from "./types.ts";

/** AES-256-GCM mit PBKDF2, läuft unverändert in Node 22+ und im Browser. */

const ITERATIONS = 600_000;
const MAX_ITERATIONS = 5_000_000;
export const MIN_CODE_LENGTH = 12;

export class WrongCodeError extends Error {
  constructor() {
    super("Der Code passt nicht zu den Daten.");
    this.name = "WrongCodeError";
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(
  code: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(code.normalize("NFKC").trim()),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

export async function encryptJson(value: unknown, code: string): Promise<EncryptedEnvelope> {
  if (code.trim().length < MIN_CODE_LENGTH) {
    throw new Error(`Der Zugangscode braucht mindestens ${MIN_CODE_LENGTH} Zeichen.`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(code, salt, ITERATIONS, "encrypt");
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return {
    v: 1,
    kdf: "PBKDF2-SHA256",
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipher)),
  };
}

export function isEnvelope(value: unknown): value is EncryptedEnvelope {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    e.v === 1 &&
    e.kdf === "PBKDF2-SHA256" &&
    typeof e.iterations === "number" &&
    e.iterations > 0 &&
    e.iterations <= MAX_ITERATIONS &&
    typeof e.salt === "string" &&
    typeof e.iv === "string" &&
    typeof e.ciphertext === "string"
  );
}

export async function decryptJson<T>(envelope: EncryptedEnvelope, code: string): Promise<T> {
  const key = await deriveKey(code, fromBase64(envelope.salt), envelope.iterations, "decrypt");
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(envelope.iv) },
      key,
      fromBase64(envelope.ciphertext),
    );
  } catch {
    throw new WrongCodeError();
  }
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
