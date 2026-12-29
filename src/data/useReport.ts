import { useEffect, useState, useSyncExternalStore } from "react";
import { forgetStoredCode, loadCode, saveCode } from "../lib/codeStorage.ts";
import { cacheEnvelope, hasSeenRealReport, loadCachedEnvelope } from "./envelopeCache.ts";
import { envelopeUrl, loadReport } from "./loadReport.ts";
import { openEnvelope } from "./openEnvelope.ts";
import { ReportSession, type SessionSnapshot, type UnlockResult } from "./reportSession.ts";

export interface ReportController extends SessionSnapshot {
  unlock: (code: string, remember: boolean) => Promise<UnlockResult>;
  retry: () => void;
  forgetCode: () => void;
}

function createSession(baseUrl: string): ReportSession {
  const url = envelopeUrl(baseUrl);
  return new ReportSession({
    loadCached: () => loadCachedEnvelope(url),
    loadLatest: (allowDemo) => loadReport(baseUrl, allowDemo),
    cache: (envelope) => void cacheEnvelope(url, envelope),
    hasSeenReal: hasSeenRealReport,
    open: openEnvelope,
    loadCode,
    saveCode,
    forgetCode: forgetStoredCode,
    now: Date.now,
  });
}

export function useReport(baseUrl: string): ReportController {
  const [session] = useState(() => createSession(baseUrl));
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => {
    void session.start();
    const onVisible = () => {
      if (document.visibilityState === "visible") void session.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [session]);

  return {
    ...snapshot,
    unlock: session.unlock,
    retry: () => void session.retry(),
    forgetCode: session.forgetCode,
  };
}
