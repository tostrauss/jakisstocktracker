import { useEffect, useRef } from "react";
import { useDepot } from "./data/useDepot.ts";
import { useReport } from "./data/useReport.ts";
import { useRoute } from "./data/useRoute.ts";
import { useTheme } from "./data/useTheme.ts";
import { focusHeading } from "./lib/focusHeading.ts";
import { DepotScreen } from "./ui/DepotScreen.tsx";
import { ErrorBoundary } from "./ui/ErrorBoundary.tsx";
import { FailureState } from "./ui/FailureState.tsx";
import { LockScreen } from "./ui/LockScreen.tsx";
import { Masthead } from "./ui/Masthead.tsx";
import { NewsScreen } from "./ui/NewsScreen.tsx";
import { SettingsScreen } from "./ui/SettingsScreen.tsx";
import { StatusNotices } from "./ui/StatusNotices.tsx";
import { TodayScreen } from "./ui/TodayScreen.tsx";
import { WorkingState } from "./ui/WorkingState.tsx";
import type { Quote } from "../shared/types.ts";

/** Erfundene Beispielkurse dürfen nie ein echtes Depot bewerten. */
const NO_QUOTES: Record<string, Quote> = {};

const TITLES = { heute: "Heute", news: "News", depot: "Depot", einstellungen: "Einstellungen" };

export function App() {
  const route = useRoute();
  const { state, codeStored, checking, unlock, retry, forgetCode } = useReport(
    import.meta.env.BASE_URL,
  );
  const [theme, setTheme] = useTheme();
  const report = state.status === "ready" ? state.report : null;
  const hasQuotes = report !== null && !report.demo;
  const depot = useDepot(hasQuotes ? report.quotes : NO_QUOTES);
  const shownRoute = useRef(route);
  const shownStatus = useRef(state.status);

  useEffect(() => {
    document.title = `${TITLES[route]} | Jakis Stock Tracker`;
    if (shownRoute.current === route) return;
    shownRoute.current = route;
    window.scrollTo(0, 0);
    focusHeading();
  }, [route]);

  useEffect(() => {
    const before = shownStatus.current;
    shownStatus.current = state.status;
    const unlocked = before === "locked" && state.status === "ready";
    const lockedAgain = before === "ready" && state.status === "locked";
    if (!unlocked && !lockedAgain) return;
    window.scrollTo(0, 0);
    focusHeading();
  }, [state.status]);

  function screen() {
    if (state.status === "loading") {
      return (
        <WorkingState
          text={
            state.step === "decrypt"
              ? "Daten werden entschlüsselt, das dauert kurz."
              : "Tagesdaten werden geladen."
          }
        />
      );
    }
    if (route === "einstellungen") {
      return (
        <SettingsScreen
          report={report}
          codeStored={codeStored}
          onForgetCode={forgetCode}
          theme={theme}
          onThemeChange={setTheme}
        />
      );
    }
    if (route === "depot") return <DepotScreen controller={depot} hasQuotes={hasQuotes} />;
    if (state.status === "failed") return <FailureState reason={state.reason} onRetry={retry} />;
    if (report === null) return null;
    return route === "news" ? (
      <NewsScreen report={report} checking={checking} />
    ) : (
      <TodayScreen report={report} checking={checking} />
    );
  }

  if (state.status === "locked") {
    return (
      <div className="app app--locked">
        <Masthead route={null} />
        <main tabIndex={-1}>
          <LockScreen storedCodeRejected={state.storedCodeRejected} onUnlock={unlock} />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <Masthead route={route} />
      <main tabIndex={-1}>
        {report !== null && <StatusNotices report={report} route={route} checking={checking} />}
        <ErrorBoundary key={route}>{screen()}</ErrorBoundary>
      </main>
    </div>
  );
}
