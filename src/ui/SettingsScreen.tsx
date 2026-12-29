import type { DailyReport } from "../../shared/types.ts";
import type { Theme } from "../lib/theme.ts";
import { formatStamp } from "../lib/dates.ts";
import { CodeSettings } from "./CodeSettings.tsx";
import { Icon } from "./Icon.tsx";
import { ScoreExplainer } from "./ScoreExplainer.tsx";
import { SourceStatusList } from "./SourceStatusList.tsx";
import { ThemePicker } from "./ThemePicker.tsx";

interface Props {
  report: DailyReport | null;
  codeStored: boolean;
  onForgetCode: () => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}

export function SettingsScreen({ report, codeStored, onForgetCode, theme, onThemeChange }: Props) {
  return (
    <>
      <a className="back" href="#heute">
        <Icon name="back" />
        Zurück zu Heute
      </a>
      <h1>Einstellungen</h1>
      <div className="columns">
        <div className="columns__main">
          <section className="section" aria-labelledby="theme-title">
            <h2 id="theme-title">Darstellung</h2>
            <ThemePicker theme={theme} onChange={onThemeChange} />
          </section>
          {report !== null && !report.demo && (
            <CodeSettings stored={codeStored} onForget={onForgetCode} />
          )}
          <ScoreExplainer />
        </div>
        <div className="columns__side">
          {report !== null && <SourceStatusList sources={report.sources} />}
          <section className="section" aria-labelledby="notice-title">
            <h2 id="notice-title">Hinweis</h2>
            <p>
              Die Aktie des Tages ist für alle gleich. Sie entsteht nach festen Regeln aus
              öffentlichen Daten, ohne etwas über dich zu wissen. Das ist keine persönliche
              Anlageberatung. Mit Aktien kannst du Geld verlieren, auch alles.
            </p>
          </section>
          <section className="section" aria-labelledby="about-title">
            <h2 id="about-title">Über die App</h2>
            {report !== null && <p>Daten vom {formatStamp(report.generatedAt)}.</p>}
            <p>Schriften: Fira Sans und TeX Gyre Heros.</p>
            <a className="textlink" href={`${import.meta.env.BASE_URL}lizenzen.txt`}>
              Lizenzen ansehen
            </a>
          </section>
        </div>
      </div>
    </>
  );
}
