import { formatStamp } from "../lib/dates.ts";

interface Props {
  generatedAt: string;
  /** Es wird gerade nach einem neueren Bericht gesehen. */
  checking: boolean;
}

export function StandLine({ generatedAt, checking }: Props) {
  return (
    <p className="meta">
      Stand {formatStamp(generatedAt)}
      {checking && <span className="stand__busy">, lädt neu</span>}
    </p>
  );
}
