import { directionOf } from "../lib/labels.ts";
import { Icon } from "./Icon.tsx";

interface Props {
  value: number;
  /** Fertig formatierter Text samt Vorzeichen. */
  text: string;
}

/** Gewinn oder Verlust: Farbe, Pfeil und Vorzeichen sagen dasselbe. */
export function Delta({ value, text }: Props) {
  const direction = directionOf(value);
  return (
    <span className={`delta delta--${direction}`}>
      <Icon name={direction} size={16} />
      {text}
    </span>
  );
}
