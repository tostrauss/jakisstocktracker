import { readText, removeKey, writeText } from "./storage.ts";

const KEY = "familiencode";

export function loadCode(): string | null {
  const code = readText(KEY);
  return code && code.trim() !== "" ? code : null;
}

export function saveCode(code: string): boolean {
  return writeText(KEY, code);
}

export function forgetStoredCode(): void {
  removeKey(KEY);
}
