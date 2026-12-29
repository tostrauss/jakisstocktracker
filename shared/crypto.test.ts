import { describe, expect, it } from "vitest";
import { decryptJson, encryptJson, isEnvelope, WrongCodeError } from "./crypto.ts";

describe("crypto", () => {
  it("entschlüsselt mit dem richtigen Code und ignoriert Leerzeichen am Rand", async () => {
    const env = await encryptJson({ text: "Grüße €", n: 1 }, "berg-tennis-kaffee");
    expect(isEnvelope(env)).toBe(true);
    expect(await decryptJson(env, " berg-tennis-kaffee ")).toEqual({ text: "Grüße €", n: 1 });
  });

  it("meldet einen falschen Code eindeutig", async () => {
    const env = await encryptJson({ a: 1 }, "berg-tennis-kaffee");
    await expect(decryptJson(env, "falscher-code-hier")).rejects.toBeInstanceOf(WrongCodeError);
  });

  it("lehnt zu kurze Codes ab", async () => {
    await expect(encryptJson({}, "kurz")).rejects.toThrow(/mindestens/);
  });
});
