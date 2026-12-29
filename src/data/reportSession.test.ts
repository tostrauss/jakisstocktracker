import { describe, expect, it } from "vitest";
import type { DailyReport, EncryptedEnvelope } from "../../shared/types.ts";
import { sampleReport } from "../test/sampleReport.ts";
import { LoadError, type Loaded } from "./loadReport.ts";
import type { OpenResult } from "./openEnvelope.ts";
import { REFRESH_AFTER_MS, ReportSession, type SessionDeps } from "./reportSession.ts";

const CODE = "richtiger-code";

const envelope = (iv: string): EncryptedEnvelope => ({
  v: 1,
  kdf: "PBKDF2-SHA256",
  iterations: 1,
  salt: "",
  iv,
  ciphertext: "",
});

const report = (date: string): DailyReport => ({ ...sampleReport(), demo: false, date });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** Lässt alle schon erledigten Versprechen abarbeiten. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(options: { cached?: string; code?: string; seen?: boolean } = {}) {
  let storedCode = options.code ?? null;
  let clock = 0;
  const requests: ReturnType<typeof deferred<Loaded>>[] = [];
  const demoAllowed: Promise<boolean>[] = [];
  /** Berichte nach iv, damit sich Fehler gezielt einbauen lassen. */
  const contents = new Map<string, OpenResult>();
  const cached: string[] = [];

  const deps: SessionDeps = {
    loadCached: async () => (options.cached ? envelope(options.cached) : null),
    loadLatest: (allowDemo) => {
      const request = deferred<Loaded>();
      requests.push(request);
      demoAllowed.push(allowDemo());
      return request.promise;
    },
    cache: (value) => cached.push(value.iv),
    hasSeenReal: () => options.seen ?? false,
    open: async (value, code) =>
      code === CODE
        ? (contents.get(value.iv) ?? { status: "ok", report: report(value.iv) })
        : { status: "wrong-code" },
    loadCode: () => storedCode,
    saveCode: (code) => {
      storedCode = code;
      return true;
    },
    forgetCode: () => {
      storedCode = null;
    },
    now: () => clock,
  };
  const session = new ReportSession(deps);
  const states: string[] = [];
  session.subscribe(() => {
    const { status } = session.getSnapshot().state;
    if (states.at(-1) !== status) states.push(status);
  });
  return {
    session,
    states,
    contents,
    cached,
    demoAllowed,
    storedCode: () => storedCode,
    advance: (ms: number) => {
      clock += ms;
    },
    answer: async (iv: string, index = requests.length - 1) => {
      requests[index]?.resolve({ kind: "envelope", envelope: envelope(iv) });
      await settle();
    },
    fail: async (error: unknown, index = requests.length - 1) => {
      requests[index]?.reject(error);
      await settle();
    },
    demo: async () => {
      requests.at(-1)?.resolve({ kind: "demo", report: sampleReport() });
      await settle();
    },
    shownDate: () => {
      const { state } = session.getSnapshot();
      return state.status === "ready" ? state.report.date : state.status;
    },
  };
}

const OLD = "2026-12-28";
const NEW = "2026-12-29";

describe("ReportSession", () => {
  it("zeigt sofort den gespeicherten Bericht und tauscht ihn ohne Zwischenzustand aus", async () => {
    const t = setup({ cached: OLD, code: CODE });
    void t.session.start();
    await settle();
    expect(t.shownDate()).toBe(OLD);
    expect(t.session.getSnapshot().checking).toBe(true);

    t.states.length = 0;
    await t.answer(NEW);
    expect(t.shownDate()).toBe(NEW);
    expect(t.states).toEqual(["ready"]);
    expect(t.session.getSnapshot().checking).toBe(false);
    expect(t.cached).toEqual([NEW]);
  });

  it.each(["offline", "server", "missing", "broken"] as const)(
    "behält den gespeicherten Bericht bei: %s",
    async (reason) => {
      const t = setup({ cached: OLD, code: CODE });
      void t.session.start();
      await t.fail(new LoadError(reason));
      expect(t.shownDate()).toBe(OLD);
      expect(t.session.getSnapshot().checking).toBe(false);
    },
  );

  it("erlaubt Beispieldaten nur auf einem Handy ohne echte Daten", async () => {
    for (const [options, allowed] of [
      [{}, true],
      [{ seen: true }, false],
      [{ cached: OLD }, false],
    ] as const) {
      const t = setup(options);
      void t.session.start();
      expect(await t.demoAllowed[0]).toBe(allowed);
    }
  });

  it("wechselt von den Beispielen zur Code-Eingabe, sobald echte Daten da sind", async () => {
    const t = setup();
    void t.session.start();
    await t.demo();
    expect(t.session.getSnapshot().state).toMatchObject({ report: { demo: true } });
    t.advance(REFRESH_AFTER_MS + 1);
    void t.session.refresh();
    await t.answer(NEW);
    expect(t.shownDate()).toBe("locked");
  });

  it("meldet einen Fehler, wenn nichts gespeichert ist, und erholt sich", async () => {
    const t = setup({ code: CODE });
    void t.session.start();
    await t.fail(new LoadError("offline"));
    expect(t.session.getSnapshot().state).toEqual({ status: "failed", reason: "offline" });
    void t.session.retry();
    await t.answer(NEW);
    expect(t.shownDate()).toBe(NEW);
  });

  it("fragt beim Zurückkommen nur nach einer Weile neu und blendet nichts aus", async () => {
    const t = setup({ code: CODE });
    void t.session.start();
    await t.answer(OLD);
    await t.session.refresh();
    expect(t.demoAllowed).toHaveLength(1);

    t.advance(REFRESH_AFTER_MS + 1);
    t.states.length = 0;
    void t.session.refresh();
    await t.fail(new LoadError("missing"));
    expect(t.shownDate()).toBe(OLD);
    void t.session.refresh();
    await t.answer(NEW);
    expect(t.shownDate()).toBe(NEW);
    expect(t.states).toEqual(["ready"]);
  });

  it("nimmt beim Entsperren den neueren Bericht, wenn er währenddessen ankommt", async () => {
    const t = setup({ cached: OLD });
    void t.session.start();
    await settle();
    expect(t.shownDate()).toBe("locked");
    expect(await t.session.unlock("falsch", false)).toBe("wrong-code");

    const unlocking = t.session.unlock(CODE, true);
    await t.answer(NEW);
    expect(await unlocking).toBe("ok");
    await settle();
    expect(t.shownDate()).toBe(NEW);
    expect(t.storedCode()).toBe(CODE);
  });

  it("vergisst einen Code, der nicht mehr passt", async () => {
    const t = setup({ code: "alter-code" });
    void t.session.start();
    await t.answer(NEW);
    expect(t.session.getSnapshot()).toMatchObject({
      codeStored: false,
      state: { status: "locked", storedCodeRejected: true },
    });
    expect(t.storedCode()).toBeNull();
  });

  it("zeigt nach dem Sperren nichts mehr an, auch wenn noch etwas ankommt", async () => {
    const t = setup({ cached: OLD, code: CODE });
    void t.session.start();
    await settle();
    t.session.forgetCode();
    await t.answer(NEW);
    expect(t.shownDate()).toBe("locked");
    expect(t.storedCode()).toBeNull();
  });

  it("wartet bei einem unlesbaren gespeicherten Bericht auf den neuen", async () => {
    const t = setup({ cached: OLD, code: CODE });
    t.contents.set(OLD, { status: "version" });
    void t.session.start();
    await settle();
    expect(t.shownDate()).toBe("loading");
    await t.answer(NEW);
    expect(t.shownDate()).toBe(NEW);
    expect(t.states).not.toContain("failed");
  });

  it("meldet den unlesbaren Bericht, wenn auch der Server nichts Neues hat", async () => {
    for (const finish of ["same", "offline"] as const) {
      const t = setup({ cached: OLD, code: CODE });
      t.contents.set(OLD, { status: "version" });
      void t.session.start();
      if (finish === "same") await t.answer(OLD);
      else await t.fail(new LoadError("offline"));
      expect(t.session.getSnapshot().state).toEqual({ status: "failed", reason: "version" });
    }
  });

  it("behält einen offenen Bericht, wenn der neue unlesbar ist", async () => {
    const t = setup({ cached: OLD, code: CODE });
    t.contents.set(NEW, { status: "broken" });
    void t.session.start();
    await t.answer(NEW);
    expect(t.shownDate()).toBe(OLD);
  });
});
