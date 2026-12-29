import { afterEach, describe, expect, it, vi } from "vitest";
import { encryptJson } from "../../shared/crypto.ts";
import { sampleReport } from "../test/sampleReport.ts";
import { LoadError, loadReport } from "./loadReport.ts";
import { openEnvelope } from "./openEnvelope.ts";

const CODE = "test-code-nur-hier";

function serve(files: Record<string, () => Response>) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const file = files[url];
    return file ? file() : new Response("", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const allowDemo = async () => true;
const json = (value: unknown) => () => Response.json(value);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadReport", () => {
  it("nimmt den verschlüsselten Bericht und fragt am Cache vorbei", async () => {
    const envelope = await encryptJson(sampleReport(), CODE);
    const fetchMock = serve({ "./data/latest.enc.json": json(envelope) });
    expect(await loadReport("./", allowDemo)).toEqual({ kind: "envelope", envelope });
    expect(fetchMock.mock.calls).toHaveLength(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ cache: "no-cache" });
  });

  it("zeigt Beispieldaten nur, wenn die echte Datei fehlt, und kennzeichnet sie immer", async () => {
    serve({ "./data/demo.json": json({ ...sampleReport(), demo: false }) });
    const loaded = await loadReport("./", allowDemo);
    expect(loaded.kind === "demo" && loaded.report.demo).toBe(true);
  });

  it("zeigt nach echten Daten nie wieder Beispiele", async () => {
    const fetchMock = serve({ "./data/demo.json": json(sampleReport()) });
    await expect(loadReport("./", async () => false)).rejects.toMatchObject({ reason: "missing" });
    expect(fetchMock.mock.calls).toHaveLength(1);
  });

  it("behandelt eine HTML-Antwort wie eine fehlende Datei", async () => {
    const html = () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    serve({ "./data/latest.enc.json": html, "./data/demo.json": json(sampleReport()) });
    expect((await loadReport("./", allowDemo)).kind).toBe("demo");
  });

  it.each([
    ["server", () => new Response("", { status: 500 })],
    ["broken", () => new Response("{", { headers: { "content-type": "application/json" } })],
    ["broken", json({ v: 9 })],
  ])("meldet %s, statt Beispieldaten zu zeigen", async (reason, answer) => {
    serve({ "./data/latest.enc.json": answer, "./data/demo.json": json(sampleReport()) });
    await expect(loadReport("./", allowDemo)).rejects.toMatchObject({ reason });
  });

  it("meldet fehlende Verbindung und fehlende Daten", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    await expect(loadReport("./", allowDemo)).rejects.toMatchObject({ reason: "offline" });
    serve({});
    await expect(loadReport("./", allowDemo)).rejects.toBeInstanceOf(LoadError);
  });
});

describe("openEnvelope", () => {
  it("öffnet mit dem richtigen Code und unterscheidet die Fehler", async () => {
    const report = { ...sampleReport(), demo: false };
    const envelope = await encryptJson(report, CODE);
    expect(await openEnvelope(envelope, CODE)).toEqual({ status: "ok", report });
    expect(await openEnvelope(envelope, "falscher-code-123")).toEqual({ status: "wrong-code" });

    const old = await encryptJson({ ...report, schemaVersion: 0 }, CODE);
    expect(await openEnvelope(old, CODE)).toEqual({ status: "version" });
    const broken = await encryptJson({ schemaVersion: 1 }, CODE);
    expect(await openEnvelope(broken, CODE)).toEqual({ status: "broken" });
  });
});
