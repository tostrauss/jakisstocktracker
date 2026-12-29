import type { DailyReport, EncryptedEnvelope } from "../../shared/types.ts";
import { SchemaVersionError } from "../lib/validateReport.ts";
import { LoadError, type FailureReason, type Loaded } from "./loadReport.ts";
import type { OpenResult } from "./openEnvelope.ts";

export type ReportState =
  | { status: "loading"; step: "download" | "decrypt" }
  | { status: "locked"; storedCodeRejected: boolean }
  | { status: "ready"; report: DailyReport }
  | { status: "failed"; reason: FailureReason };

export type UnlockResult = "ok" | "wrong-code" | "failed";

export interface SessionSnapshot {
  state: ReportState;
  /** true, wenn der Code auf diesem Handy gespeichert ist. */
  codeStored: boolean;
  /** Es wird gerade nachgesehen, ob es einen neueren Bericht gibt. */
  checking: boolean;
}

/** Alles, was die Sitzung von außen braucht. So lässt sie sich ohne Browser testen. */
export interface SessionDeps {
  /** Der letzte Bericht, der auf diesem Handy liegt. */
  loadCached: () => Promise<EncryptedEnvelope | null>;
  /** Fragt den Server. `allowDemo` ist false, sobald es je echte Daten gab. */
  loadLatest: (allowDemo: () => Promise<boolean>) => Promise<Loaded>;
  cache: (envelope: EncryptedEnvelope) => void;
  hasSeenReal: () => boolean;
  open: (envelope: EncryptedEnvelope, code: string) => Promise<OpenResult>;
  loadCode: () => string | null;
  saveCode: (code: string) => boolean;
  forgetCode: () => void;
  now: () => number;
}

/** So lange gilt ein Bericht als frisch, wenn die App wieder in den Vordergrund kommt. */
export const REFRESH_AFTER_MS = 30 * 60 * 1000;

function reasonOf(error: unknown): FailureReason {
  if (error instanceof LoadError) return error.reason;
  if (error instanceof SchemaVersionError) return "version";
  return "broken";
}

/**
 * Hält den Tagesbericht: erst den gespeicherten zeigen, dann im Hintergrund nach einem neueren
 * sehen und ihn an Ort und Stelle austauschen. Was schon zu sehen ist, verschwindet dabei nie
 * wegen eines Fehlers beim Nachladen.
 */
export class ReportSession {
  private snapshot: SessionSnapshot;
  private readonly listeners = new Set<() => void>();
  /** Nur im Arbeitsspeicher, damit die App beim Austauschen nicht noch einmal fragt. */
  private code: string | null = null;
  /** Der neueste bekannte Bericht, ob schon geöffnet oder nicht. */
  private envelope: EncryptedEnvelope | null = null;
  /** Zählt Sperren und Entsperren, damit überholtes Entschlüsseln nichts mehr anzeigt. */
  private lock = 0;
  private started = false;
  private checkedAt = 0;
  /** Fehler beim Öffnen, während noch ein neuerer Bericht unterwegs ist. */
  private pendingFailure: FailureReason | null = null;
  private readonly deps: SessionDeps;

  constructor(deps: SessionDeps) {
    this.deps = deps;
    this.snapshot = {
      state: { status: "loading", step: "download" },
      codeStored: deps.loadCode() !== null,
      checking: false,
    };
  }

  readonly getSnapshot = (): SessionSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly start = async (): Promise<void> => {
    if (this.started) return;
    this.started = true;
    await this.load();
  };

  readonly retry = async (): Promise<void> => {
    if (this.snapshot.checking) return;
    this.envelope = null;
    this.pendingFailure = null;
    this.update({ state: { status: "loading", step: "download" } });
    await this.load();
  };

  /** Beim Zurückkommen in die App: nachsehen, ohne etwas auszublenden. */
  readonly refresh = async (): Promise<void> => {
    if (this.snapshot.state.status !== "ready" || this.snapshot.checking) return;
    if (this.deps.now() - this.checkedAt <= REFRESH_AFTER_MS) return;
    await this.check(this.latest(Promise.resolve(null)));
  };

  readonly unlock = async (input: string, remember: boolean): Promise<UnlockResult> => {
    const lock = ++this.lock;
    let envelope: EncryptedEnvelope | null;
    let result: OpenResult;
    do {
      envelope = this.envelope;
      if (envelope === null) return "failed";
      result = await this.deps.open(envelope, input);
      if (lock !== this.lock) return "failed";
      // Kam inzwischen ein neuerer Bericht, zählt der.
    } while (result.status !== "ok" && envelope !== this.envelope);

    if (result.status === "wrong-code") return "wrong-code";
    if (result.status !== "ok") {
      this.fail(result.status);
      return "failed";
    }
    this.code = input;
    this.update({
      state: { status: "ready", report: result.report },
      codeStored: remember && this.deps.saveCode(input),
    });
    if (envelope !== this.envelope) void this.openNewest();
    return "ok";
  };

  readonly forgetCode = (): void => {
    this.lock += 1;
    this.code = null;
    this.deps.forgetCode();
    this.update({
      codeStored: false,
      ...(this.envelope !== null && { state: { status: "locked", storedCodeRejected: false } }),
    });
  };

  private latest(cached: Promise<EncryptedEnvelope | null>): Promise<Loaded> {
    return this.deps.loadLatest(
      async () => (await cached) === null && this.envelope === null && !this.deps.hasSeenReal(),
    );
  }

  private async load(): Promise<void> {
    // Beides gleichzeitig: Der gespeicherte Bericht ist fast immer zuerst da.
    this.update({ checking: true });
    const cached = this.deps.loadCached();
    const request = this.latest(cached);
    request.catch(() => {
      // Ausgewertet wird der Fehler in check().
    });
    const envelope = await cached;
    if (envelope !== null) void this.adopt(envelope);
    await this.check(request);
  }

  private async check(request: Promise<Loaded>): Promise<void> {
    this.update({ checking: true });
    let reason: FailureReason | null = null;
    try {
      const loaded = await request;
      this.checkedAt = this.deps.now();
      if (loaded.kind === "envelope") {
        this.deps.cache(loaded.envelope);
        await this.adopt(loaded.envelope);
      } else if (this.envelope === null) {
        this.update({ state: { status: "ready", report: loaded.report } });
      }
    } catch (error) {
      reason = reasonOf(error);
    }
    this.update({ checking: false });
    if (this.snapshot.state.status !== "loading") return;
    // Läuft noch ein Entschlüsseln, entscheidet dessen Ergebnis.
    const failure = this.pendingFailure ?? (this.envelope === null ? reason : null);
    if (failure !== null) this.fail(failure);
  }

  private async adopt(envelope: EncryptedEnvelope): Promise<void> {
    if (this.envelope?.iv === envelope.iv) return;
    this.envelope = envelope;
    this.pendingFailure = null;
    await this.openNewest();
  }

  private async openNewest(): Promise<void> {
    const envelope = this.envelope;
    if (envelope === null) return;
    const lock = this.lock;
    const code = this.code ?? this.deps.loadCode();
    if (code === null) {
      // Wer gerade den Code eintippt, merkt vom Austausch nichts.
      if (this.snapshot.state.status !== "locked") {
        this.update({ state: { status: "locked", storedCodeRejected: false } });
      }
      return;
    }
    if (this.snapshot.state.status !== "ready") {
      this.update({ state: { status: "loading", step: "decrypt" } });
    }
    const result = await this.deps.open(envelope, code);
    if (envelope !== this.envelope || lock !== this.lock) return;
    if (result.status === "ok") {
      this.code = code;
      this.update({ state: { status: "ready", report: result.report } });
    } else if (result.status === "wrong-code") {
      this.code = null;
      this.deps.forgetCode();
      this.update({ codeStored: false, state: { status: "locked", storedCodeRejected: true } });
    } else {
      this.fail(result.status);
    }
  }

  private fail(reason: FailureReason): void {
    const { state, checking } = this.snapshot;
    if (state.status === "ready" && !state.report.demo) return;
    if (checking) {
      this.pendingFailure = reason;
      this.update({ state: { status: "loading", step: "download" } });
      return;
    }
    this.update({ state: { status: "failed", reason } });
  }

  private update(change: Partial<SessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
