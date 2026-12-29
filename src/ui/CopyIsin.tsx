import { useEffect, useState } from "react";
import { Icon } from "./Icon.tsx";

interface Props {
  isin: string;
}

type CopyState = "idle" | "copied" | "failed";

export function CopyIsin({ isin }: Props) {
  const [state, setState] = useState<CopyState>("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(isin);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="isin">
      <p>
        <span className="isin__label">ISIN für Trade Republic</span>
        <span className="isin__value">{isin}</span>
      </p>
      <button type="button" className="button button--quiet" onClick={() => void copy()}>
        <Icon name={state === "copied" ? "check" : "copy"} />
        {state === "copied" ? "Kopiert" : "Kopieren"}
      </button>
      <p className="isin__status" role="status">
        {state === "failed" && "Kopieren geht hier nicht. Halte die ISIN gedrückt und markiere sie."}
        {state === "copied" && <span className="visually-hidden">ISIN kopiert</span>}
      </p>
    </div>
  );
}
