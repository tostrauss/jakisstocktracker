import { useId, useRef, useState, type FormEvent } from "react";
import type { UnlockResult } from "../data/reportSession.ts";
import { Icon } from "./Icon.tsx";
import { WorkingState } from "./WorkingState.tsx";

interface Props {
  storedCodeRejected: boolean;
  onUnlock: (code: string, remember: boolean) => Promise<UnlockResult>;
}

export function LockScreen({ storedCodeRejected, onUnlock }: Props) {
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(false);
  const [visible, setVisible] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(
    storedCodeRejected
      ? "Der gespeicherte Code passt nicht mehr. Gib den neuen Familiencode ein."
      : null,
  );
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (working) return;
    if (code.trim() === "") {
      setError("Gib zuerst den Familiencode ein.");
      input.current?.focus();
      return;
    }
    setError(null);
    setWorking(true);
    const result = await onUnlock(code, remember);
    if (result === "ok") return;
    setWorking(false);
    if (result === "wrong-code") {
      setError("Dieser Code passt nicht. Achte auf Groß- und Kleinschreibung.");
      input.current?.focus();
    }
  }

  return (
    <form className="lock" onSubmit={submit} noValidate>
      <h1>Gib den Familiencode ein</h1>
      <p>Die Tagesdaten sind verschlüsselt. Den Code hast du von deinem Bruder bekommen.</p>

      <label className="field__label" htmlFor={`${id}-code`}>
        Familiencode
      </label>
      <div className="field">
        <input
          ref={input}
          id={`${id}-code`}
          type={visible ? "text" : "password"}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          readOnly={working}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? `${id}-error` : undefined}
        />
        <button
          type="button"
          className="icon-button"
          onClick={() => setVisible((shown) => !shown)}
          aria-pressed={visible}
        >
          <Icon name={visible ? "eye-off" : "eye"} size={24} label="Code anzeigen" />
        </button>
      </div>
      {error !== null && (
        <p className="field__error" id={`${id}-error`} role="alert">
          <Icon name="warning" size={18} />
          {error}
        </p>
      )}

      <label className="check">
        <input
          type="checkbox"
          checked={remember}
          disabled={working}
          onChange={(event) => setRemember(event.target.checked)}
        />
        <span>
          Auf diesem Handy merken
          <small>Dann musst du ihn hier nicht mehr eintippen.</small>
        </span>
      </label>

      <button type="submit" className="button button--wide" aria-disabled={working}>
        Daten öffnen
      </button>
      {working && <WorkingState text="Daten werden entschlüsselt, das dauert kurz." />}
    </form>
  );
}
