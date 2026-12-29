import type { Signal } from "../../shared/types.ts";
import { SIGNAL_LEVEL } from "../lib/labels.ts";

interface Props {
  signal: Signal;
}

/** Drei Balken wie beim Handyempfang. Das Wort dazu steht immer daneben. */
export function SignalBars({ signal }: Props) {
  const level = SIGNAL_LEVEL[signal];
  return (
    <svg className="signal" viewBox="0 0 20 16" width="20" height="16" aria-hidden="true">
      {[1, 2, 3].map((step) => (
        <rect
          key={step}
          className={step <= level ? "signal__on" : "signal__off"}
          x={(step - 1) * 7}
          y={16 - step * 5}
          width="5"
          height={step * 5}
        />
      ))}
    </svg>
  );
}
